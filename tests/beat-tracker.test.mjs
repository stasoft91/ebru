import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as runtime from 'onnxruntime-web';
import {trackBeats, fitGrid} from '../src/editor/beat-tracker.js';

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
