import {random,dropDuration} from './ground.js';
const TAU=Math.PI*2,clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const chapters=[
 ['First light','bloom','blue','clouds'],['Cross currents','cross','vivid','stone'],
 ['Feather garden','feather','mineral','veins'],['Nightingale','spiral','nocturne','rings'],
 ['Chromatic eyes','rings','ember','stone'],['Diagonal rain','diagonal','mint','veins'],
 ['Electric lace','lace','nocturne','veins'],['Long folds','fold','vivid','stone'],
 ['Tidal ink','bloom','mineral','clouds'],['Peacock','feather','ember','rings'],
 ['Twin eddies','spiral','blue','veins'],['Double rake','cross','vivid','stone'],
 ['Inner worlds','rings','nocturne','rings'],['Copper river','fold','mint','clouds'],
 ['Fire curtain','diagonal','ember','veins'],['Porcelain lace','lace','blue','veins'],
 ['Orbit','spiral','vivid','rings'],['Golden feathers','feather','mineral','veins'],
 ['A breath','bloom','mint','clouds'],['Carmine currents','cross','nocturne','stone'],
 ['Prismatic rain','diagonal','vivid','veins'],['Last blooms','rings','ember','rings'],
 ['Confluence','finale','nocturne','veins'],['Afterglow','finale','mineral','rings']
];
function feature(analysis,band,time){if(analysis.reactivity)return envelope(analysis.reactivity,band,time);const a=band==='energy'?analysis.energy:analysis.bands?.[band];if(!a?.length)return .5;const f=clamp(time/(analysis.energyStep||.09288),0,a.length-1),i=Math.floor(f);return a[i]+((a[i+1]??a[i])-a[i])*(f-i);}
// Beat times are mapped to the nearest delivery frame; motion is scheduled
// to that contact frame. Spreading continues naturally after the audio beat.
export const impactFrame=(time,fps=24)=>Math.round(time*fps);
export function beatClock(time,beat,fps=24){
 let n=Math.floor(time/beat),a=impactFrame(n*beat,fps)/fps,b=impactFrame((n+1)*beat,fps)/fps;
 if(time<a){n--;a=impactFrame(n*beat,fps)/fps;b=impactFrame((n+1)*beat,fps)/fps;}
 else if(time>=b){n++;a=impactFrame(n*beat,fps)/fps;b=impactFrame((n+1)*beat,fps)/fps;}
 return {value:n+(time-a)/(b-a),rate:1/(b-a)};
}
const smooth=x=>{x=clamp(x);return x*x*(3-2*x);};
// Small follow-through, a hold, a backwards preparation, then a fast arrival.
// value and derivative are used together so the hand's force matches its path.
export function cartoonBeat(value){
 const n=Math.floor(value),p=value-n;
 if(p<.16)return {value:n+.035*Math.sin(Math.PI*p/.16)**2,speed:.035*Math.PI/.16*Math.sin(TAU*p/.16)};
 if(p<.58)return {value:n,speed:0};
 if(p<.72){const u=(p-.58)/.14;return {value:n-.025*smooth(u),speed:-.025*6*u*(1-u)/.14};}
 const u=(p-.72)/.28;return {value:n-.025+1.025*smooth(u),speed:1.025*6*u*(1-u)/.28};
}
export function makePerformance(analysis,{seed=84,bpm=140,fps=24}={}){
 const beat=60/bpm,scenes=[],rand=random(seed+911);let startBeat=0,index=0;
 while(startBeat*beat<analysis.duration-.001){
  let endBeat=Math.min(startBeat+32,analysis.duration/beat);if(analysis.duration-endBeat*beat<beat*16)endBeat=analysis.duration/beat;
  let [name,style,recipe,ground]=chapters[index%chapters.length];const start=startBeat*beat,end=Math.min(analysis.duration,endBeat*beat);
  if(index===3){name='First feathers';style='feather';recipe='vivid';}
  if(index===9||index===10){name=index===9?'Ribbon suspension':'Color gathers';style='fold';recipe='ember';}
  if(index===11){name='Peacock opening';style='feather';recipe='nocturne';}
  if(index===16){name='Eye of the storm';style='rings';recipe='ember';}
  if(index===17){name='Spiral flower';style='spiral';recipe='vivid';}
  const energy=feature(analysis,'energy',(start+end)/2),scene={index,name,style,recipe,ground,start,end,startBeat,endBeat,seed:seed+index*137,energy,drops:[]};
  const active=(startBeat>=96&&startBeat<288)||(startBeat>=352&&startBeat<512)||startBeat>=544;
  const family=Math.floor(index/4),anchor={x:family%2?1.12:.66,y:.5};
  const groups=active?3:2;
  for(let group=0;group<groups;group++){
   const pattern=style==='rings'?'nested':['nested','paired','chain'][(index+group)%3];
   const shots=active?(group===2?6:5):style==='rings'?6:4,spacing=active||style==='rings'?2:3;
   const stride=active?10:style==='rings'?13:16;
   const trainId=`${index}-${group}`;
   for(let shot=0;shot<shots;shot++){
    const b=group*stride+1+shot*spacing;if(b>=(end-start)/beat)continue;
    let center;
    if(pattern==='nested')center={x:group===2?.89:group?1.78-anchor.x:anchor.x,y:group===2?.36:.5};
    else if(pattern==='paired')center={x:shot%2?.89+.35:.89-.35,y:.44+group*.12};
    else center={x:.3+1.18*shot/(shots-1),y:.5+.15*Math.sin(shot*.8+group)};
    const bass=feature(analysis,'bass',start+b*beat),radius=(style==='rings'?.108:active?.105:.14)*(pattern==='nested'?.94**shot:.72+.26*bass);
    const time=start+b*beat,frame=impactFrame(time,fps),contactStep=Math.round(frame*60/fps),pigment=[1,0,3,2,4,5][(index+shot)%6],dropRecipe=index&&group===0&&shot===0?scenes[index-1].recipe:recipe;
    const viscosity=style==='bloom'?.8:style==='spiral'?.37:.48,duration=dropDuration(radius,pigment,dropRecipe,viscosity);
    const durationSteps=Math.round(Math.min(duration,spacing*beat-.08)*60);
    scene.drops.push({time,contactFrame:frame,contactStep,startStep:contactStep-1,durationSteps,...center,radius,pigment,recipe:dropRecipe,trainId,shot,shots,pattern});
   }
  }
  if(index){const type=[6,16].includes(index)?'scale journey':'motif evolution';
   scene.transition={type,from:index-1,to:index,start:impactFrame((startBeat-4)*beat,fps)/fps,impact:impactFrame(start,fps)/fps,end:impactFrame((startBeat+4)*beat,fps)/fps};}
  scenes.push(scene);startBeat=endBeat;index++;
 }
 return {version:6,seed,bpm,beat,fps,duration:analysis.duration,sourceSha256:analysis.sourceSha256,reactivity:analysis.reactivity,scenes};
}
export function sceneAt(plan,time){return plan.scenes.find(s=>time>=s.start&&time<s.end)||plan.scenes.at(-1);}
export function transitionAt(plan,time){return plan.scenes.find(s=>s.transition&&time>=s.transition.start&&time<s.transition.end)?.transition||null;}
export function performanceTool(scene,time,beat,fps=24){
 const clock=beatClock(time,beat,fps),localBeat=clock.value-scene.startBeat;
 if(localBeat<0||localBeat>scene.endBeat-scene.startBeat+2)return null;
 const animated=cartoonBeat(localBeat),cycle=Math.floor(localBeat/8),q=clamp((animated.value-cycle*8)/8),speed=animated.speed,rate=speed*clock.rate/8,sign=cycle%2?-1:1,energy=scene.energy;
 if(Math.abs(speed)<.00001)return null;
 const force=(42+energy*24)*(.5+Math.min(4,Math.abs(speed))*.75);
 let style=scene.style;if(style==='finale')style=['cross','feather','spiral','lace'][cycle%4];
 const base={radius:.018,strength:force,spacing:1.62/19,teeth:20,angle:0};
 let tool;
 if(style==='bloom'){const a=q*TAU,r=.17+.05*(cycle%4);tool={...base,x:.89+Math.cos(a)*r,y:.5+Math.sin(a)*r,vx:-Math.sin(a)*r*TAU*rate,vy:Math.cos(a)*r*TAU*rate,teeth:1,radius:.026};}
 else if(style==='spiral'){const a=q*TAU*1.3+scene.index,r=.24*(1-.65*q),cx=cycle%2?1.2:.58,da=TAU*1.3*rate,dr=-.24*.65*rate;tool={...base,x:cx+r*Math.cos(a),y:.5+r*Math.sin(a),vx:dr*Math.cos(a)-r*Math.sin(a)*da,vy:dr*Math.sin(a)+r*Math.cos(a)*da,teeth:1,radius:.028};}
 else if(style==='rings'){
  if(localBeat<33)return null;const arm=Math.floor((localBeat-33)/2)%6,anchor=Math.floor(scene.index/4)%2?1.12:.66,cx=localBeat<35?anchor:1.78-anchor,a=arm*TAU/6;
  const sub=clamp((animated.value-(33+Math.floor((localBeat-33)/2)*2))/2),r=.2*(1-sub),v=-.2*speed*clock.rate/2;
  tool={...base,x:cx+r*Math.cos(a),y:.49+r*Math.sin(a),vx:v*Math.cos(a),vy:v*Math.sin(a),teeth:1,radius:.025};
 }else if(style==='fold'){const a=q*TAU*1.4;tool={...base,x:.17+q*1.44,y:.5+.27*Math.sin(a),vx:1.44*rate,vy:.27*Math.cos(a)*TAU*1.4*rate,teeth:1,radius:.028};}
 else if(style==='diagonal'){const angle=cycle%2?.40:-.40,dx=-Math.sin(angle),dy=Math.cos(angle),r=-.42+q*.84;tool={...base,x:.89+dx*r,y:.5+dy*r,vx:dx*.84*rate,vy:dy*.84*rate,angle,teeth:18,spacing:.09};}
 else if(style==='lace'){tool={...base,x:.89+.075*Math.sin(q*TAU*2),y:.12+q*.76,vx:.075*Math.cos(q*TAU*2)*TAU*2*rate,vy:.76*rate,teeth:22,spacing:1.62/21,alternate:cycle%2===0,radius:.016};}
 else if(style==='feather'){const a=q*TAU*1.5;tool={...base,x:.89+.09*Math.sin(a),y:sign>0?.12+q*.76:.88-q*.76,vx:.09*Math.cos(a)*TAU*1.5*rate,vy:sign*.76*rate,teeth:18,spacing:1.62/17};}
 else{const horizontal=cycle%2===1;tool={...base,x:horizontal?.25+q*1.27:.89,y:horizontal?.5:.12+q*.76,vx:horizontal?1.27*rate:0,vy:horizontal?0:.76*rate,angle:horizontal?Math.PI/2:0,spacing:horizontal?.88/19:1.62/19,alternate:cycle%3===2};}
 // Bound extreme hand velocities while preserving their direction.
 const v=Math.hypot(tool.vx,tool.vy);if(v>1.1){tool.vx*=1.1/v;tool.vy*=1.1/v;}return tool;
}
// The handoffs overlap forces on one bath, not pixels from separate baths.
// Each tool keeps its own continuous path; weights only change engagement.
export function inheritedTools(plan,time){
 const scene=sceneAt(plan,time),tr=transitionAt(plan,time);
 const weighted=(s,weight)=>{const shifted={...s,startBeat:s.startBeat-4,endBeat:s.endBeat+4};const t=performanceTool(shifted,time,plan.beat,plan.fps);return t&&weight>.00001?{...t,strength:t.strength*weight}:null;};
 if(!tr)return [weighted(scene,1)].filter(Boolean);
 const p=smooth((time-tr.start)/(tr.end-tr.start));
 return [weighted(plan.scenes[tr.from],1-p),weighted(plan.scenes[tr.to],p)].filter(Boolean);
}
export function envelope(reactivity,band,time){
 const a=reactivity?.bands?.[band];if(!a?.length)return 0;const f=clamp((time-(reactivity.offset||0))/reactivity.step,0,a.length-1),i=Math.floor(f);return a[i]+((a[i+1]??a[i])-a[i])*(f-i);
}
export function musicalSection(plan,time){
 const cues=plan.reactivity?.cues||[];let index=-1;for(let i=0;i<cues.length;i++)if(time>=impactFrame(cues[i].time,plan.fps)/plan.fps)index=i;
 const cue=cues[index];return {index,kind:cue?.kind||'intro',cue,next:cues[index+1]};
}
export function audioResponse(plan,time){
 const clock=beatClock(time,plan.beat,plan.fps),n=Math.floor(clock.value),phase=clock.value-n;
 const accent=plan.reactivity?.beatAccents?.[n]??0;
 return {bass:envelope(plan.reactivity,'bass',time),mid:envelope(plan.reactivity,'mid',time),high:envelope(plan.reactivity,'high',time),accent,pulse:accent*Math.exp(-phase*plan.beat/.105),beat:n,phase};
}
export function reactiveTools(plan,time){
 const section=musicalSection(plan,time),audio=audioResponse(plan,time);if(section.kind!=='kick'||audio.accent<.18)return [];
 const elapsed=time-impactFrame(section.cue.time,plan.fps)/plan.fps,hero=elapsed<plan.beat*2;
 const impulse=hero?Math.max(audio.pulse,.65*Math.exp(-elapsed/.5)):audio.pulse;
 if(impulse<.025)return [];
 const progress=clamp(elapsed/(plan.beat*2)),sweep=.14+.72*(hero?progress:((audio.beat-section.cue.beat)%16)/15),strength=(hero?150:65)*impulse;
 const base={radius:hero?.035:.018,strength,teeth:18,spacing:1.62/17,x:.89,y:sweep,vx:0,vy:.85,angle:0};
 if(section.index===2){const y=.16+.68*(hero?progress:((audio.beat-section.cue.beat)%16)/15);return [-1,1].map(sign=>({...base,x:.89+sign*.38,y,teeth:9,spacing:.075,vx:sign*.35,vy:.7,angle:sign*.15}));}
 if(section.index===4){const a=elapsed*Math.PI*1.2,r=hero?.22:.16;return [-1,1].map(sign=>({...base,teeth:1,radius:hero?.055:.027,x:.89+sign*r*Math.cos(a),y:.5+sign*r*Math.sin(a),vx:-sign*.85*Math.sin(a),vy:sign*.85*Math.cos(a)}));}
 return [base];
}
export function advanceInheritedBath(bath,plan,frame){
 const time=(frame+.5)/60,scene=sceneAt(plan,time),section=musicalSection(plan,time),audio=audioResponse(plan,time),tr=transitionAt(plan,time);
 const viscosity=s=>s.style==='bloom'?.8:s.style==='spiral'?.37:.48,p=tr?smooth((time-tr.start)/(tr.end-tr.start)):0;
 bath.settings.viscosity=tr?viscosity(plan.scenes[tr.from])*(1-p)+viscosity(plan.scenes[tr.to])*p:viscosity(scene);
 const motion=cartoonBeat(beatClock(time,plan.beat,plan.fps).value);
 bath.settings.drag=3+9*(1-Math.min(1,Math.max(Math.abs(motion.speed),audio.pulse)));
 const engagement=section.kind==='kick'?.35+.4*audio.mid:section.kind==='break'?.06+.12*audio.mid:.12+.20*audio.mid;
 const tools=inheritedTools(plan,time).map(t=>({...t,strength:t.strength*engagement,radius:t.radius*(.9+.25*audio.high)}));
 tools.push(...reactiveTools(plan,time));bath.performanceScene=scene.index;bath.step(tools);return scene;
}
export function inheritedCamera(plan,time){
 const b=beatClock(time,plan.beat,plan.fps).value;
 // Slow continuous framing, with two musical macro excursions. Both return
 // to the very same surface; there is no concealed replacement underneath.
 let zoom=1.07+.035*(1-Math.cos(b*Math.PI/96));
 const section=musicalSection(plan,time);
 if(section.kind==='break'){
  const start=section.cue.time,end=section.next?.time||plan.duration,p=smooth((time-start)/(end-start));zoom+=(section.index===3?.62:.24)*p;
 }else if(section.cue?.kind==='kick'&&section.index>0){const dt=time-impactFrame(section.cue.time,plan.fps)/plan.fps;zoom+=(section.index===4?.62:.24)*(1-smooth(dt/(plan.beat*8)));}
 const margin=(1-1/zoom)*.30;
 return [Math.sin(b*Math.PI/128)*margin,Math.sin(b*Math.PI/176+.6)*margin*.65,zoom,.012*Math.sin(b*Math.PI/160)];
}
export function setInheritedCamera(bath,plan,time){bath.camera=inheritedCamera(plan,time);bath.exposure=clamp(time/(plan.beat*2))*clamp((plan.duration-time)/(plan.beat*3));}
