import { RECIPES } from '../bath/ground.js';
import { newProject, validateProject, compileScore, clamp, beatAt, timeAt, sceneStart } from './project.js';
import { EditorBath } from './preview.js';
import { drawWave } from './wave.js';
import { exportClip } from './export.js';

const DEMO_TRACK = 'Ebru demo';
const $ = id => document.getElementById(id);
const status = message => $('status').textContent = message;
const wave = $('wave'), strip = $('scene-strip'), cache = document.createElement('canvas');
const fields = {'scene-name':'name',movement:'movement',palette:'palette',intensity:'intensity',transition:'transition',drops:'drops'};
const view = {left:0,span:1};
let context, audio, analysis, project, score, bath, selected=0, time=0;
let playback, clickBus, clickUntil, ended=false, dirty=true, pending, loadId=0, worker, exportController;
let drag, previewEnabled=true, previewFailure=false;
const busy = active => {
  $('demo').disabled = $('audio-file').disabled = $('open-project').disabled = active;
  document.querySelector('main').inert = active;
};
const sceneEnd = i => i+1<project.scenes.length ? sceneStart(project,i+1) : project.duration;
const audioContext = () => context ??= new AudioContext();
const pointerTime = (event,element) => {
  const rect=element.getBoundingClientRect();
  return clamp(view.left+(event.clientX-rect.left)/rect.width*view.span,0,project.duration);
};

function stop() {
  if (playback) {
    const old = playback;
    playback = undefined;
    old.source.onended = null;
    old.source.stop();
    old.source.disconnect();
    clickBus.disconnect();
  }
  $('play').textContent = 'Play';
}
function now() {
  if (!playback) return time;
  const {source,start,when} = playback;
  const elapsed = Math.max(0,context.currentTime-when);
  if (source.loop && start+elapsed>=source.loopEnd) {
    return source.loopStart+(start+elapsed-source.loopEnd)%(source.loopEnd-source.loopStart);
  }
  return Math.min(project.duration,start+elapsed);
}
function pause() { time = now(); stop(); }
function seek(value) {
  pause();
  time = clamp(value,0,project.duration);
  ended=false;
}
async function play() {
  if (!audio) return;
  if (playback) {pause(); return;}
  const ctx=audioContext();
  await ctx.resume();
  if (playback || $('audio-file').disabled || exportController) return;
  if (ended || time>=project.duration) time=0;
  const source=ctx.createBufferSource();
  source.buffer=audio;
  const loop = $('loop').value;
  if (loop !== 'off') {
    const boundary = sceneStart(project,selected);
    const beat = 60/project.bpm;
    const a = loop==='transition' ? Math.max(0,boundary-2*beat) : boundary;
    const b = loop==='transition' ? Math.min(sceneEnd(selected),boundary+Math.max(2,project.scenes[selected].transition)*beat) : sceneEnd(selected);
    if (time<a || time>=b) time=a;
    source.loop=true; source.loopStart=a; source.loopEnd=b;
  }
  source.connect(ctx.destination);
  clickBus=ctx.createGain(); clickBus.connect(ctx.destination);
  const when=ctx.currentTime+.035;
  playback={source,start:time,when};
  clickUntil=when;
  source.onended=()=>{if(playback?.source===source){time=project.duration;ended=true;stop();}};
  source.start(when,time);
  $('play').textContent='Pause';
}
function tickMetronome() {
  if (!playback || !$('click').checked) return;
  const {source,start,when}=playback;
  const horizon=context.currentTime+.055;
  let cursor=Math.max(context.currentTime,clickUntil,when);
  while (cursor<horizon) {
    const unwrapped=start+cursor-when;
    const loopLength=source.loopEnd-source.loopStart;
    const wraps=source.loop && unwrapped>=source.loopEnd
      ? 1+Math.floor((unwrapped-source.loopEnd+1e-9)/loopLength) : 0;
    const position=unwrapped-wraps*loopLength;
    const end=Math.min(horizon,source.loop?when+source.loopEnd+wraps*loopLength-start:when+project.duration-start);
    if (end<=cursor+1e-9) break;
    for (let i=Math.ceil(beatAt(project,position)-1e-8); ; i++) {
      const at=cursor+timeAt(project,i)-position;
      if (at>=end-1e-9) break;
      const scheduleAt=Math.max(cursor,at);
      const osc=context.createOscillator(), gain=context.createGain();
      osc.frequency.value=i%4?720:1140;
      gain.gain.setValueAtTime(.13,scheduleAt);
      gain.gain.exponentialRampToValueAtTime(.001,scheduleAt+.035);
      osc.connect(gain).connect(clickBus);
      osc.start(scheduleAt); osc.stop(scheduleAt+.04);
      osc.onended=()=>{osc.disconnect();gain.disconnect();};
    }
    cursor=end;
  }
  clickUntil=horizon;
}

function refreshInspector() {
  const scene=project.scenes[selected];
  for (const [id,field] of Object.entries(fields)) $(id).value=field==='intensity'?scene[field]*100:scene[field];
  $('scene-heading').textContent='Scene '+(selected+1);
  $('merge').disabled=selected===0;
  $('swatches').replaceChildren(...RECIPES[scene.palette].colors.map(color=>{
    const swatch=document.createElement('span');swatch.style.background=color;return swatch;
  }));
}
function refreshStrip() {
  const end=view.left+view.span;
  strip.replaceChildren();
  project.scenes.forEach((scene,i)=>{
    const start=sceneStart(project,i), finish=sceneEnd(i);
    if (finish<=view.left || start>=end) return;
    const el=document.createElement('button');
    el.className='scene-block';el.textContent=scene.name;
    el.title=scene.name+' · '+start.toFixed(3)+' s';
    el.style.left=Math.max(0,(start-view.left)/view.span)*100+'%';
    el.style.right=Math.max(0,(end-finish)/view.span)*100+'%';
    el.setAttribute('aria-pressed',i===selected);
    el.onclick=()=>{pause();selected=i;refreshInspector();refreshStrip();};
    el.ondblclick=()=>seek(start);
    strip.append(el);
    if (!i || start<=view.left) return;
    const handle=document.createElement('button');
    handle.dataset.boundary=i;
    handle.className='handle';handle.style.left=(start-view.left)/view.span*100+'%';
    handle.setAttribute('aria-label','Move start of '+scene.name);
    handle.onpointerdown=event=>{
      pause();drag={index:i,pointer:event.pointerId};strip.setPointerCapture(event.pointerId);
      event.preventDefault();
    };
    handle.onkeydown=event=>{
      if (!['ArrowLeft','ArrowRight'].includes(event.key)) return;
      event.preventDefault();
      const sign=event.key==='ArrowLeft'?-1:1;
      const delta=Number($('snap').value)*60/project.bpm || .01;
      moveBoundary(i,start+sign*delta);
      strip.querySelector('[data-boundary="'+i+'"]')?.focus();
    };
    strip.append(handle);
  });
}
function changeView(left,span) {
  view.span=clamp(span,Math.min(.004,project.duration),project.duration);
  view.left=clamp(left,0,project.duration-view.span);
  $('pan').disabled=view.span>=project.duration;
  $('pan').value=10000*view.left/Math.max(.001,project.duration-view.span);
  dirty=true;refreshStrip();
}
function zoom(factor,anchor=time) {
  if (!project) return;
  const center=anchor>=view.left&&anchor<=view.left+view.span?anchor:view.left+view.span/2;
  const span=clamp(view.span*factor,Math.min(.004,project.duration),project.duration);
  changeView(center-(center-view.left)*span/view.span,span);
}
function rebuild() {
  pause();
  score=compileScore(project,analysis);
  if (bath) bath.reset(score,analysis);
  dirty=true;

  refreshInspector();refreshStrip();
}
function updateGrid(bpm,offset) {
  const candidate={...project,bpm,offset};
  try {validateProject(candidate);}
  catch (error) {status(error.message);syncGrid();return;}
  project=candidate;syncGrid();rebuild();status('Beat grid updated.');
}
function syncGrid() {$('bpm').value=project.bpm;$('offset').value=Number((project.offset*1000).toFixed(2));}
function snappedBeat(value) {
  const b=beatAt(project,value), snap=Number($('snap').value);
  return snap?Math.round(b/snap)*snap:b;
}
function moveBoundary(index,value,commit=true) {
  const beat=snappedBeat(value), boundary=timeAt(project,beat);
  if (boundary<=sceneStart(project,index-1)+.025 || boundary>=sceneEnd(index)-.025) return;
  project.scenes[index].beat=beat;
  if(commit) rebuild();else refreshStrip();
}
strip.onpointermove=event=>{if(drag?.pointer===event.pointerId) moveBoundary(drag.index,pointerTime(event,strip),false);};
strip.onlostpointercapture=()=>{if(drag){drag=null;rebuild();}};
function split() {
  const beat=snappedBeat(time), boundary=timeAt(project,beat);
  if(project.scenes.length>=1000){status('This project already has 1,000 scenes.');return;}
  const i=project.scenes.findLastIndex((_,index)=>sceneStart(project,index)<=boundary);
  if(i<0 || boundary-sceneStart(project,i)<.05 || sceneEnd(i)-boundary<.05) {
    status('Move the playhead away from the scene boundary to split.');return;
  }
  const original=project.scenes[i];
  project.scenes.splice(i+1,0,{...original,beat,name:(original.name+' II').slice(0,60)});
  selected=i+1;rebuild();
}
function closestTransient(value,radius) {
  let hit, gap=radius;
  for (const t of analysis.transients) {
    if (t>value+radius) break;
    if(Math.abs(t-value)<gap){gap=Math.abs(t-value);hit=t;}
  }
  return hit;
}

function redraw() {
  if (!project) {requestAnimationFrame(redraw);return;}
  const t=now();
  if (playback) tickMetronome();
  $('clock').textContent=t.toFixed(3)+' s';
  const b=Math.round(beatAt(project,t)), beatTime=timeAt(project,b);
  const hit=closestTransient(beatTime,.12);
  $('alignment').textContent=hit===undefined?'No transient within 120 ms of beat '+(b+1):
    'Beat '+(b+1)+' · transient '+((hit-beatTime)*1000>=0?'+':'−')+Math.abs((hit-beatTime)*1000).toFixed(1)+' ms';
  const width=Math.max(1,Math.round(wave.clientWidth*Math.min(devicePixelRatio,2)));
  const height=Math.max(1,Math.round(wave.clientHeight*Math.min(devicePixelRatio,2)));
  if(wave.width!==width||wave.height!==height) {wave.width=cache.width=width;wave.height=cache.height=height;dirty=true;}
  if(dirty){drawWave(cache,audio,analysis,project,view,score.drops);dirty=false;}
  const ctx=wave.getContext('2d'), x=(t-view.left)/view.span*width;
  ctx.drawImage(cache,0,0);ctx.fillStyle='#eafff4';ctx.fillRect(x,0,2,height);
  if(bath && previewEnabled && !exportController && !drag) {
    try {
      const target=Math.round(t*60);
      if(target<bath.frame) bath.reset(score,analysis);
      if(target!==bath.frame) {bath.advance(target,playback?5:12);bath.draw();}
      $('catchup').hidden=bath.frame>=target-3;
      if (!$('catchup').hidden) $('catchup').textContent='Seeking paint · '+(bath.frame/60).toFixed(1)+' s';
    } catch(error) {
      previewEnabled=false;
      status('Paint preview stopped: '+error.message);
    }
  }
  requestAnimationFrame(redraw);
}
function analyze(buffer,useModel) {
  const controller=new Worker(new URL('./analysis-worker.js',import.meta.url),{type:'module'});
  worker?.terminate();worker=controller;
  const channels=Array.from({length:buffer.numberOfChannels},(_,i)=>buffer.getChannelData(i).slice());
  return new Promise((resolve,reject)=>{
    controller.onmessage=event=>{
      if(event.data.progress) status(event.data.progress);
      else resolve(event.data);
    };
    controller.onerror=()=>reject(Error('Audio analysis failed.'));
    controller.postMessage({channels,rate:buffer.sampleRate,useModel},channels.map(c=>c.buffer));
  }).finally(()=>{controller.terminate();if(worker===controller)worker=undefined;});
}
function matches(p,buffer,name) {return p.track===name && Math.abs(p.duration-buffer.duration)<.02;}
async function load(bufferPromise,name,isDemo=false) {
  const id=++loadId;pause();busy(true);status('Decoding and analyzing '+name+'…');
  try {
    const next=await bufferPromise;
    if(next.duration<.03)throw Error('This audio is too short to analyze.');
    const metrics=await analyze(next,!isDemo);
    if(id!==loadId)return;
    const reuse=pending&&matches(pending,next,name), nextProject=reuse?pending:newProject(metrics,next.duration,name);
    if (reuse) pending=undefined;
    if(isDemo&&!reuse){
      nextProject.bpm=120;nextProject.offset=.1;
      nextProject.scenes=[nextProject.scenes[0],{...nextProject.scenes[0],beat:16,movement:'feather',palette:'ember',name:'Feather comb'},
        {...nextProject.scenes[0],beat:32,movement:'spiral',palette:'vivid',name:'Spiral bloom'}];
    }
    if(!reuse && !isDemo && next.duration<.05) nextProject.scenes[0].drops=0;
    audio=next;analysis=metrics;project=nextProject;selected=0;time=0;ended=false;
    $('track').textContent=name;
    $('tracked-legend').hidden=!metrics.beats.length;
    score=compileScore(project,analysis);
    if(!previewFailure) {
      try {
        if(bath) bath.reset(score,analysis);
        else {bath=new EditorBath(score,analysis);$('surface').replaceChildren(bath.canvas);}
      } catch(error) {
        previewFailure=true;
        $('surface').textContent='WebGL 2 with floating-point textures is required to preview paint.';
        console.error(error);
      }
    }

    syncGrid();refreshInspector();changeView(0,project.duration);
    status(reuse?'Project restored.':pending?'To restore the queued project, open '+pending.track+'.':
      (isDemo?'Demo rhythm · open your own audio to start.':
        metrics.tracker==='beat-this' ? 'Beat This! · '+metrics.beats.length+' detected beats · '+
          (metrics.drift>.045?'Detected beats vary from the fixed grid.':
            metrics.transientRefined?'Grid refined against waveform transients.':'Zoom in to check alignment.') :
        metrics.tracker==='fallback' ? 'Beat This! unavailable. Showing a basic estimate.' :
        metrics.tracker==='uncertain' ? 'Beat This! found too few reliable beats. Check the basic grid or enter BPM.' :
        metrics.estimated?'Basic estimate · zoom in to check alignment.':'No clear pulse detected. Set BPM and offset manually.'));
  } catch (error) {if(id===loadId)status(error.message);}
  finally {if(id===loadId)busy(false);}
}
function demo() {
  const buffer=new AudioBuffer({length:24*24000,numberOfChannels:1,sampleRate:24000});
  const data=buffer.getChannelData(0);
  for(let n=0;n<48;n++) {
    const start=Math.round((.1+n*.5)*buffer.sampleRate);
    for(let i=0;i<.23*buffer.sampleRate && start+i<data.length;i++) {
      const t=i/buffer.sampleRate;
      const amp=(n>=29&&n<=31)?.03:n%4===0?.72:.55;
      data[start+i]+=amp*Math.exp(-t*22)*Math.sin(2*Math.PI*(48*t+1.3*(1-Math.exp(-48*t))))+
        .07*Math.exp(-t*85)*Math.sin(2*Math.PI*810*t);
    }
    const hat=start+6000;
    for(let i=0;i<960 && hat+i<data.length;i++)data[hat+i]+=.08*Math.exp(-i/180)*Math.sin(i*2.7)*Math.sin(i*.71);
  }
  return load(Promise.resolve(buffer),DEMO_TRACK,true);
}
function download(blob,name) {
  const url=URL.createObjectURL(blob), link=document.createElement('a');
  link.href=url;link.download=name;link.click();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
}

for (const [key,{name}] of Object.entries(RECIPES)) $('palette').add(new Option(name,key));
for (const [id,field] of Object.entries(fields)) $(id).onchange=()=>{
  const input=$(id);
  if(!input.checkValidity()) {input.reportValidity();refreshInspector();return;}
  const value=input.value;
  project.scenes[selected][field]=field==='intensity'?Number(value)/100:
    field==='transition'||field==='drops'?Number(value):value;
  rebuild();
};
$('bpm').onchange=()=>updateGrid(Number($('bpm').value),project.offset);
$('offset').onchange=()=>updateGrid(project.bpm,Number($('offset').value)/1000);
function changeTempoOctave(factor) {
  const bpm=project.bpm*factor;
  if(bpm<40||bpm>240){status('The tempo grid supports 40–240 BPM.');return;}
  const candidate={...project,bpm,scenes:project.scenes.map(scene=>({...scene,beat:scene.beat*factor}))};
  try {validateProject(candidate);}
  catch(error) {status(error.message);return;}
  project=candidate;
  syncGrid(); rebuild();
  status('Tempo grid set to '+bpm.toFixed(2)+' BPM. Scene times preserved.');
}
$('half-tempo').onclick=()=>changeTempoOctave(.5);
$('double-tempo').onclick=()=>changeTempoOctave(2);
$('align').onclick=()=>{
  const beat=timeAt(project,Math.round(beatAt(project,now()))), transient=closestTransient(beat,.12);
  if(transient===undefined){status('Zoom or seek to a beat with a nearby transient.');return;}
  updateGrid(project.bpm,project.offset+transient-beat);
};
$('split').onclick=()=>{pause();split();};
$('merge').onclick=()=>{if(selected){project.scenes.splice(selected--,1);rebuild();}};
$('play').onclick=()=>play().catch(error=>status(error.message));
$('paint').onchange=()=>{previewEnabled=$('paint').checked;if(!previewEnabled)$('catchup').hidden=true;};
$('click').onchange=()=>{
  if(!playback)return;
  clickBus.gain.setValueAtTime($('click').checked?1:0,context.currentTime);
  clickUntil=context.currentTime;
};
$('loop').onchange=()=>pause();
$('zoom-in').onclick=()=>zoom(.5,now());
$('zoom-out').onclick=()=>zoom(2,now());
$('fit').onclick=()=>changeView(0,project.duration);
$('pan').oninput=()=>changeView((project.duration-view.span)*Number($('pan').value)/10000,view.span);
wave.onpointerdown=event=>{seek(pointerTime(event,wave));};
wave.onwheel=event=>{
  if (!(event.ctrlKey||event.metaKey||event.shiftKey) || !project) return;
  event.preventDefault();
  if(event.shiftKey)changeView(view.left+Math.sign(event.deltaY||event.deltaX)*view.span*.1,view.span);
  else zoom(event.deltaY>0?1.5:1/1.5,pointerTime(event,wave));
};
wave.onkeydown=event=>{
  if (!['ArrowLeft','ArrowRight'].includes(event.key)) return;
  event.preventDefault();
  const t=now(), sign=event.key==='ArrowLeft'?-1:1;
  seek(t+sign*(event.shiftKey?60/project.bpm:Math.min(.1,view.span/20)));
  if(time<view.left||time>view.left+view.span)changeView(time-view.span/2,view.span);
};
$('demo').onclick=()=>demo();
function loadFile(file) {
  if(file)load(file.arrayBuffer().then(data=>audioContext().decodeAudioData(data)),file.name);
}
$('audio-file').onchange=event=>{loadFile(event.target.files[0]);event.target.value='';};
$('surface').ondragover=event=>event.preventDefault();
$('surface').ondrop=event=>{event.preventDefault();if(!$('audio-file').disabled)loadFile(event.dataTransfer.files[0]);};
$('save').onclick=()=>{
  if(project)download(new Blob([JSON.stringify(project,null,2)],{type:'application/json'}),'ebru-project.json');
};
$('open-project').onclick=()=>$('project-file').click();
$('project-file').onchange=async event=>{
  const file=event.target.files[0];event.target.value='';
  if(!file)return;
  try {
    const candidate=validateProject(JSON.parse(await file.text()));
    if(candidate.track==='Chroma demo' && Math.abs(candidate.duration-24)<.02) candidate.track=DEMO_TRACK;
    if(audio&&matches(candidate,audio,project.track)) {
      project=candidate;pending=undefined;selected=0;syncGrid();rebuild();status('Project restored.');
    } else {pending=candidate;status('Open '+candidate.track+' to restore this project.');}
  } catch(error){status(error.message);}
};
const dialog=$('export-dialog');
$('export').onclick=()=>{pause();$('export-status').textContent='';dialog.showModal();};
$('cancel-export').onclick=()=>{if(exportController)exportController.abort();else dialog.close();};
dialog.oncancel=event=>{if(exportController){event.preventDefault();exportController.abort();}};
$('export-form').onsubmit=async event=>{
  event.preventDefault();
  if(exportController)return;
  const controller=new AbortController();
  exportController=controller;
  $('start-export').disabled=true;
  $('cancel-export').textContent='Cancel render';
  const progress=message=>$('export-status').textContent=message;
  progress('Checking available encoders…');
  try{
    const result=await exportClip(score,analysis,audio,{seconds:Number($('clip-length').value),
      width:Number($('clip-size').value),start:time,signal:controller.signal,progress});
    download(result.blob,'ebru-clip.'+result.extension);
    progress('Clip ready · '+result.extension.toUpperCase());
  } catch(error){progress(controller.signal.aborted?'Render cancelled.':error.message);}
  finally{exportController=undefined;$('start-export').disabled=false;$('cancel-export').textContent='Close';}
};
requestAnimationFrame(redraw);
demo();
