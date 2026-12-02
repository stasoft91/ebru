import { RECIPES, random, dropDuration } from '../bath/ground.js';
import { performanceTool } from '../bath/performance.js';

export const clamp = (x, min, max) => Math.max(min, Math.min(max, x));
export const secondsPerBeat = project => 60 / project.bpm;
export const beatAt = (project, time) => (time - project.offset) / secondsPerBeat(project);
export const timeAt = (project, beat) => project.offset + beat * secondsPerBeat(project);
export const sceneStart = (project, index) => index ? timeAt(project, project.scenes[index].beat) : 0;
export const sceneDefaults = { name:'Concentric ink', movement:'rings', palette:'nocturne', intensity:.7, transition:4, drops:2, beat:0 };
export const movements = ['rings','cross','spiral','feather','settle'];

export function newProject(analysis, duration, track) {
  const project = {version:1, track, duration, bpm:analysis.bpm, offset:analysis.offset, seed:84, scenes:[{...sceneDefaults}]};
  for (let i = 1; timeAt(project,i*32) < duration - 4; i++) {
    const styles = ['rings','cross','spiral','settle','feather'];
    const movement = styles[i % styles.length];
    project.scenes.push({...sceneDefaults,beat:i*32,movement,
      name:['Concentric ink','Cross currents','Spiral','Still water','Feather'][i%5],
      palette:Object.keys(RECIPES)[i % Object.keys(RECIPES).length],drops:movement==='settle'?0:2});
  }
  return project;
}

export function validateProject(p) {
  const bounded = (v,a,b) => Number.isFinite(v) && v >= a && v <= b;
  if (p?.version !== 1 || typeof p.track !== 'string' || !bounded(p.duration,.001,86400) ||
      !bounded(p.bpm,40,240) || !bounded(p.offset,-60,60) || !Number.isSafeInteger(p.seed) ||
      !Array.isArray(p.scenes) || !p.scenes.length || p.scenes.length > 1000) throw Error('Invalid Ebru project.');
  p.scenes.forEach((s,i) => {
    const start = sceneStart(p,i);
    if (typeof s.name !== 'string' || s.name.length > 60 || !movements.includes(s.movement) ||
        !Object.hasOwn(RECIPES,s.palette) || !bounded(s.intensity,0,1) || !bounded(s.transition,0,16) ||
        ![0,1,2,4].includes(s.drops) || !Number.isFinite(s.beat) ||
        (i ? start <= sceneStart(p,i-1) + .01 || start >= p.duration - .01 : s.beat !== 0)) {
      throw Error('A scene has invalid settings or lies outside the track.');
    }
  });
  return p;
}

export function compileScore(project, analysis) {
  const beat = secondsPerBeat(project), rng = random(project.seed + 121);
  const scenes = project.scenes.map((scene,index) => {
    const start = sceneStart(project,index);
    const end = index+1 < project.scenes.length ? sceneStart(project,index+1) : project.duration;
    return {...scene,index,start,end};
  });
  const drops = [];
  for (const scene of scenes) {
    if (!scene.drops || !scene.intensity) continue;
    const first = scene.index ? scene.beat : Math.ceil(beatAt(project,0)-1e-7);
    for (let n = 0; ; n++) {
      const time = timeAt(project,first+n*scene.drops);
      if (time >= scene.end) break;
      if (time < -.00001) continue;
      const group = Math.floor(n/6), layer = n%6;
      const bass = analysis.bass[Math.round(time/analysis.step)] || 0;
      const radius = (.055 + .045*scene.intensity + .022*bass) * (scene.movement==='rings' ? .90**layer : .82+.18*rng());
      const pigment = [1,4,2,0,5,3][layer], contact = Math.round(time*60);
      const settle = Math.min(dropDuration(radius,pigment,scene.palette,.55),scene.drops*beat-1/30);
      drops.push({time,contact,pigment,radius,palette:scene.palette,steps:Math.round(settle*60),
        x:scene.movement==='rings' ? (group%2?.57:1.16) : .22+rng()*1.32,
        y:scene.movement==='rings' ? (group%2?.42:.58) : .24+rng()*.52});
    }
  }
  for (let i=0; i<drops.length-1; i++) drops[i].steps=Math.max(2,Math.min(drops[i].steps,drops[i+1].contact-drops[i].contact-1));
  return {project,beat,scenes,drops};
}

export function sceneTools(score, index, time, bass) {
  const scene = score.scenes[index], previous = score.scenes[index-1];
  const fade = scene.transition * score.beat;
  const p = previous && fade ? clamp((time-scene.start)/fade,0,1) : 1;
  const blend = p*p*(3-2*p);
  const tool = (s, weight) => {
    if (weight <= 0 || s.movement === 'settle' || s.movement === 'rings') return null;
    const origin = s.index ? s.start : score.project.offset;
    const phase = time-origin+score.beat*(2+(s.index ? 0 : 8*Math.max(0,Math.ceil(origin/(score.beat*8)))));
    const action = performanceTool({index:s.index,style:s.movement,startBeat:0,endBeat:1e9,energy:bass},phase,score.beat,60);
    return action && {...action,strength:action.strength*s.intensity*weight*(.18+.42*bass)};
  };
  return [previous && tool(previous,1-blend),tool(scene,blend)].filter(Boolean);
}
