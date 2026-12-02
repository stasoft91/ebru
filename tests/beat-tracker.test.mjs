import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import * as runtime from 'onnxruntime-web';
import {trackBeats, fitGrid, refineGrid} from '../src/editor/beat-tracker.js';

// Exercise the real onset detector without creating a browser worker.
async function waveformMetrics(samples,rate) {
  let metrics;
  const self={postMessage(value){metrics=value;}};
  const worker=await readFile(new URL('../src/editor/analysis-worker.js',import.meta.url),'utf8');
  vm.runInNewContext(worker.replace(/^import .*?;\n/,''),{self});
  await self.onmessage({data:{channels:[samples],rate,useModel:false}});
  return metrics;
}

test('Beat This follows quiet kicks through much louder offbeat hats and across a model chunk boundary', async () => {
  const sampleRate=24000, bpm=140, start=.135, period=60/bpm;
  const samples=new Float32Array(36*sampleRate);
  function hit(time,amplitude,frequency,decay) {
    const index=Math.round(time*sampleRate);
    for(let j=0;j<.14*sampleRate&&index+j<samples.length;j++){
      const t=j/sampleRate;
      samples[index+j]+=amplitude*Math.sin(2*Math.PI*t*frequency)*Math.exp(-t*decay);
    }
  }
  for(let t=start;t<36;t+=period){
    hit(t,.09,70,40);
    hit(t+period/2,.85,3100,100);
  }
  const modelBytes=await readFile(new URL('../models/beat-this-small0.onnx',import.meta.url));
  const tracked=await trackBeats([samples],sampleRate,()=>{},{runtime,modelBytes});
  assert.ok(tracked.grid,'expected a fitted beat grid');
  assert.ok(Math.abs(tracked.grid.bpm-bpm)<.25,JSON.stringify(tracked.grid));
  for(const t of [start,start+70*period]){
    const delta=(t-tracked.grid.offset)/(60/tracked.grid.bpm);
    assert.ok(Math.abs(delta-Math.round(delta))*period<.025,'expected the grid on the kick');
  }
  assert.ok(tracked.beats.some(t=>t>32),'expected beats in the second chunk');
  const {transients}=await waveformMetrics(samples,sampleRate);
  const grid=refineGrid(tracked,transients), step=60/grid.bpm;
  for(const t of [start,start+70*period]){
    const index=(t-grid.offset)/step;
    assert.ok(Math.abs(index-Math.round(index))*step<.025,'refinement must keep the grid on the kick');
  }
});

test('Grid fit preserves consistent four-beat downbeats through missing hits', () => {
  const period=60/137, first=.135;
  const beats=Array.from({length:50},(_,i)=>Math.round((first+i*period)*50)/50).filter((_,i)=>i!==17);
  const downbeats=Array.from({length:12},(_,i)=>first+(2+4*i)*period);
  const grid=fitGrid(beats,downbeats);
  assert.ok(grid.barAligned);
  assert.ok(Math.abs(grid.bpm-137)<.15);
  assert.ok(Math.abs(grid.offset-downbeats[0])<.015);
});

test('Neural beats refined by actual waveform transients recover the 137 BPM fixture', async () => {
  const rate=24000, bpm=137, first=.135, period=60/bpm;
  const samples=new Float32Array(rate*18);
  for(let n=0;n<40;n++){
    const start=Math.round((first+n*period)*rate);
    for(let i=0;i<3000;i++){
      const t=i/rate;
      samples[start+i]=Math.round(19000*Math.exp(-t*34)*Math.sin(t*2*Math.PI*70))/32768;
    }
  }
  const modelBytes=await readFile(new URL('../models/beat-this-small0.onnx',import.meta.url));
  const tracked=await trackBeats([samples],rate,()=>{},{runtime,modelBytes});
  const metrics=await waveformMetrics(samples,rate);
  const grid=refineGrid(tracked,metrics.transients);
  assert.ok(grid.transientRefined,JSON.stringify(grid));
  assert.ok(Math.abs(grid.bpm-bpm)<=.01,JSON.stringify(grid));
  const phase=(first-grid.offset)/(60/grid.bpm);
  assert.ok(Math.abs(phase-Math.round(phase))*period<.006,JSON.stringify(grid));
  console.log('Fixture BPM before/after waveform refinement:',tracked.grid.bpm,grid.bpm);
  // The same fit should not follow a set of transients half a beat away.
  const offbeats=Float64Array.from(metrics.transients,t=>t+period/2);
  assert.equal(refineGrid(tracked,offbeats),tracked.grid);
});
