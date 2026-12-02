import {refineGrid,trackBeats} from './beat-tracker.js';

self.onmessage = async ({data:{channels,rate,useModel}}) => {
  const length = channels[0].length, stride = Math.round(rate * .005), step = stride / rate;
  const bass = new Float32Array(Math.ceil(length / stride));
  const flux = new Float32Array(bass.length);
  const min = new Float32Array(Math.ceil(length / 64));
  const max = new Float32Array(min.length);
  let low = 0, dc = 0, lo = 0, hi = 0, previousLo = 0, previousHi = 0;
  const lowRate = 1 - Math.exp(-2 * Math.PI * 145 / rate);
  const dcRate = 1 - Math.exp(-2 * Math.PI * 33 / rate);
  for (let i = 0; i < length; i++) {
    let sample = 0;
    const pixel = i >> 6;
    for (const channel of channels) {
      const value = channel[i];
      sample += value;
      min[pixel] = Math.min(min[pixel], value);
      max[pixel] = Math.max(max[pixel], value);
    }
    sample /= channels.length;
    low += lowRate * (sample - low);
    dc += dcRate * (sample - dc);
    lo += (low - dc) ** 2;
    hi += (sample - low) ** 2;
    if ((i + 1) % stride === 0 || i === length - 1) {
      const frame = Math.floor(i / stride);
      lo = Math.sqrt(lo / stride);
      hi = Math.sqrt(hi / stride);
      bass[frame] = lo;
      flux[frame] = 2 * Math.max(0, lo - previousLo) + Math.max(0, hi - previousHi);
      previousLo = lo; previousHi = hi; lo = 0; hi = 0;
    }
  }

  // Autocorrelate onset strength, then find which phase best explains the hits.
  const mean = flux.reduce((a,b) => a+b, 0) / flux.length;
  const peaks = [];
  for (let i = 1, last = -Infinity; i < flux.length - 1; i++) {
    if (flux[i] > mean * 2.5 && flux[i] > flux[i-1] && flux[i] >= flux[i+1]) {
      if ((i - last) * step < .055) {
        if (flux[i] <= flux[last]) continue;
        peaks.pop();
      }
      peaks.push(i); last = i;
    }
  }
  const signal = flux.map(v => Math.max(0, v - mean));
  let best = 0, period = 0;
  const correlations = [], scores = [];
  const minLag = Math.floor(.25 / step), maxLag = Math.ceil(1.5 / step);
  for (let lag = minLag; lag <= maxLag && lag < signal.length / 2; lag++) {
    let score = 0;
    for (let i = lag; i < signal.length; i++) score += signal[i] * signal[i-lag];
    correlations[lag] = score / (signal.length - lag);
  }
  // Smooth over frame quantization before comparing a pulse and its multiples.
  for (let lag = minLag; lag < correlations.length; lag++) {
    const smoothed = (correlations[lag-1] || 0) + 2*correlations[lag] + (correlations[lag+1] || 0);
    scores[lag] = smoothed * Math.exp(-.45 * Math.abs(Math.log2(lag * step / .5)));
    if (scores[lag] > best) { best = scores[lag]; period = lag; }
  }
  if (period && scores[period-1] && scores[period+1]) {
    const a = scores[period-1], b = scores[period], c = scores[period+1];
    if (a + c !== 2*b) period += .5 * (a-c) / (a+c-2*b);
  }
  let bpm = 120, offset = 0;
  const estimated = peaks.length >= 4 && period > 0;
  if (estimated) {
    bpm = Math.max(40, Math.min(240, Math.round(6000 / (period * step)) / 100));
    const beat = 60 / bpm, bins = new Float32Array(100);
    for (const i of peaks) {
      const bin = Math.round((i*step % beat) / beat * bins.length) % bins.length;
      for (let d = -2; d <= 2; d++) bins[(bin+d+bins.length)%bins.length] += flux[i] * (3-Math.abs(d));
    }
    offset = bins.indexOf(Math.max(...bins)) * beat / bins.length;
    // Fit consistent hits across the track, so small lag errors do not
    // accumulate into a visibly drifting grid.
    let n = 0, sx = 0, sy = 0, sxx = 0, sxy = 0;
    for (const i of peaks) {
      const t = i*step, index = Math.round((t-offset)/beat);
      if (Math.abs(t-offset-index*beat) > .025) continue;
      n++; sx+=index; sy+=t; sxx+=index*index; sxy+=index*t;
    }
    const denominator=n*sxx-sx*sx;
    if (n>=4 && denominator>0) {
      const fitted=(n*sxy-sx*sy)/denominator;
      if (fitted>=.25 && fitted<=1.5 && Math.abs(fitted/beat-1)<.02) {
        bpm=Math.round(600000/ fitted)/10000;
        offset=((sy-fitted*sx)/n%fitted+fitted)%fitted;
      }
    }
  }

  const transients = Float64Array.from(peaks, i => i * step);
  const levels = [{block:64,min,max}];
  while (levels.at(-1).min.length > 1) {
    const prev = levels.at(-1), size = Math.ceil(prev.min.length / 2);
    const a = new Float32Array(size), b = new Float32Array(size);
    for (let i = 0; i < size; i++) {
      a[i] = Math.min(prev.min[2*i], prev.min[2*i+1] ?? 0);
      b[i] = Math.max(prev.max[2*i], prev.max[2*i+1] ?? 0);
    }
    levels.push({block:prev.block*2,min:a,max:b});
  }
  const scale = Math.max(.001, bass.reduce((peak,n) => Math.max(peak,n),0));
  for (let i = 0; i < bass.length; i++) bass[i] /= scale;
  let tracker='basic', beats=[], downbeats=[], drift, barAligned=false, transientRefined=false;
  if(useModel && channels[0].length>=3*rate && scale>.001){
    try {
      self.postMessage({progress:'Loading Beat This! model…'});
      const tracked=await trackBeats(channels,rate,fraction=>{
        self.postMessage({progress:'Tracking beats · '+Math.round(fraction*100)+'%'});
      });
      ({beats,downbeats}=tracked);
      const grid=refineGrid(tracked,transients);
      tracker=grid?'beat-this':'uncertain';
      if(grid)({bpm,offset,drift,barAligned,transientRefined=false}=grid);
    } catch(error) {
      console.warn('Beat This! unavailable:',error);
      tracker='fallback';
    }
  }
  self.postMessage({bpm,offset,estimated,transients,bass,step,levels,tracker,beats,downbeats,drift,barAligned,transientRefined},
    [bass.buffer,transients.buffer,...levels.flatMap(l => [l.min.buffer,l.max.buffer])]);
};
