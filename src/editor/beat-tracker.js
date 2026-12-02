// Frontend parameters from CPJKU Beat This! (MIT), preprocessing.py.
const rate = 22050, fftSize = 1024, hop = 441, bands = 128, frameSeconds = hop / rate;
const chunkSize = 1500, margin = 50;
const hzToMel = hz => hz < 1000 ? hz * .015 : 15 + Math.log(hz / 1000) * 27 / Math.log(6.4);
const melToHz = mel => mel < 15 ? mel / .015 : 1000 * Math.exp((mel - 15) * Math.log(6.4) / 27);
const edges = Array.from({length:bands+2},(_,i)=>melToHz(hzToMel(30) + i*(hzToMel(11000)-hzToMel(30))/(bands+1)));
const bank = Array.from({length:bands},(_,i)=>{
  const [a,b,c] = edges.slice(i,i+3);
  const start = Math.ceil(a * fftSize / rate);
  const weights = Float32Array.from({length:Math.floor(c*fftSize/rate)-start+1},(_,j)=>{
    const hz = (start+j)*rate/fftSize;
    return Math.max(0,Math.min((hz-a)/(b-a),(c-hz)/(c-b)));
  });
  return {start,weights};
});
const window = Float32Array.from({length:fftSize},(_,i)=>(.5-.5*Math.cos(2*Math.PI*i/fftSize))/Math.sqrt(fftSize));
const reversed = Uint16Array.from({length:fftSize},(_,i)=>{
  let j=0;
  for(let bit=1;bit<fftSize;bit*=2){j=j*2+(i&1);i>>=1;}
  return j;
});
const cosines = Float32Array.from({length:fftSize/2},(_,i)=>Math.cos(-2*Math.PI*i/fftSize));
const sines = Float32Array.from({length:fftSize/2},(_,i)=>Math.sin(-2*Math.PI*i/fftSize));

function resampleMono(channels, sourceRate) {
  const ratio = sourceRate / rate;
  const cutoff = Math.min(1,1/ratio)*.96;
  const kernels = Array.from({length:128},(_,p)=>{
    const weights = Float32Array.from({length:32},(_,j)=>{
      const x=j-15-p/128, a=Math.PI*x*cutoff;
      return cutoff*(Math.abs(a)<1e-10?1:Math.sin(a)/a)*(.5+.5*Math.cos(Math.PI*x/17));
    });
    const sum=weights.reduce((a,b)=>a+b,0);
    return weights.map(v=>v/sum/channels.length);
  });
  const samples = new Float32Array(Math.floor(channels[0].length/ratio));
  for(let i=0;i<samples.length;i++){
    const pos=i*ratio, start=Math.floor(pos), weights=kernels[Math.floor((pos-start)*128)];
    let sum=0;
    for(let j=0;j<32;j++){
      const index=start+j-15;
      if(index<0||index>=channels[0].length) continue;
      for(const channel of channels) sum+=channel[index]*weights[j];
    }
    samples[i]=sum;
  }
  return samples;
}

export function logMel(channels, sourceRate) {
  const samples=resampleMono(channels,sourceRate);
  const frames=Math.floor(samples.length/hop)+1;
  const features=new Float32Array(frames*bands);
  const real=new Float32Array(fftSize), imag=new Float32Array(fftSize), magnitude=new Float32Array(fftSize/2+1);
  for(let frame=0;frame<frames;frame++){
    imag.fill(0);
    for(let i=0;i<fftSize;i++){
      let j=frame*hop+i-fftSize/2;
      if(j<0)j=-j;
      if(j>=samples.length)j=2*(samples.length-1)-j;
      real[reversed[i]]=(samples[j]??0)*window[i];
    }
    for(let length=2;length<=fftSize;length*=2){
      const half=length/2, stride=fftSize/length;
      for(let start=0;start<fftSize;start+=length) for(let i=0;i<half;i++){
        const a=start+i, b=a+half, k=i*stride;
        const r=real[b]*cosines[k]-imag[b]*sines[k], im=real[b]*sines[k]+imag[b]*cosines[k];
        real[b]=real[a]-r; imag[b]=imag[a]-im; real[a]+=r; imag[a]+=im;
      }
    }
    for(let i=0;i<magnitude.length;i++) magnitude[i]=Math.sqrt(real[i]**2+imag[i]**2);
    for(let i=0;i<bands;i++){
      const {start,weights}=bank[i];
      let sum=0;
      for(let j=0;j<weights.length;j++)sum+=magnitude[start+j]*weights[j];
      features[frame*bands+i]=Math.log1p(1000*sum);
    }
  }
  return features;
}

function peaks(logits) {
  const hits=[];
  for(let i=0;i<logits.length;i++){
    const v=logits[i];
    if(v<=0 || !Number.isFinite(v)) continue;
    let peak=true;
    for(let j=Math.max(0,i-3);j<=Math.min(logits.length-1,i+3);j++){
      if(logits[j]>v || (j<i && logits[j]===v)){peak=false;break;}
    }
    if(peak)hits.push(i*frameSeconds);
  }
  return hits;
}
const median = values => {
  if(!values.length) return NaN;
  const ordered=[...values].sort((a,b)=>a-b), n=ordered.length;
  return (ordered[(n-1)>>1]+ordered[n>>1])/2;
};
const mod = (n,d) => ((n%d)+d)%d;

export function fitGrid(beats, downbeats) {
  const intervals=beats.slice(1).map((time,i)=>time-beats[i]).filter(t=>t>=.25&&t<=1.5);
  const medianInterval=median(intervals);
  // An onset is rounded to a 20 ms frame. Estimate the period over
  // several beats to avoid accumulating that quantization error.
  const spans=[];
  for(let i=0;i+8<beats.length;i++){
    const span=beats[i+8]-beats[i];
    if(Math.abs(span/8-medianInterval)<.045)spans.push(span/8);
  }
  let period=spans.length>=4?median(spans):medianInterval;
  if(intervals.length<3 || !Number.isFinite(period)) return null;
  // Unwrap tracking gaps, then fit beat times near the dominant period.
  let index=0;
  const points=beats.map((t,i)=>{
    if(i)index+=Math.max(1,Math.round((t-beats[i-1])/period));
    return {t,index};
  });
  const center=median(points.map(p=>p.t-p.index*period));
  const aligned=points.filter(p=>Math.abs(p.t-p.index*period-center)<.095);
  let origin=center;
  if(aligned.length>=4){
    let x=0,y=0,xx=0,xy=0;
    for(const {index:i,t} of aligned){x+=i;y+=t;xx+=i*i;xy+=i*t;}
    const n=aligned.length, denominator=n*xx-x*x;
    const refined=(n*xy-x*y)/denominator;
    if(refined>=.25&&refined<=1.5&&Math.abs(refined/period-1)<.02){period=refined;origin=(y-period*x)/n;}
  }
  // Pick the most supported bar phase only when detected downbeats agree.
  const votes=[0,0,0,0];
  for(const time of downbeats){
    const i=Math.round((time-origin)/period);
    if(Math.abs(time-origin-i*period)<.09)votes[mod(i,4)]++;
  }
  const votesTotal=votes.reduce((a,b)=>a+b,0), winner=votes.indexOf(Math.max(...votes));
  const barAligned=votes[winner]>=2 && votes[winner]/votesTotal>=.65;
  const offset=barAligned?mod(origin+winner*period,4*period):mod(origin,period);
  const drift=median(beats.map(t=>Math.abs(t-offset-Math.round((t-offset)/period)*period)));
  return {bpm:Math.round(60/period*1000)/1000,offset,drift,barAligned};
}

export function refineGrid(tracked, transients) {
  const {beats,downbeats,grid}=tracked;
  if(!grid || beats.length<8) return grid;
  const matched=[];
  let i=0;
  for(const beat of beats){
    while(i+1<transients.length && Math.abs(transients[i+1]-beat)<Math.abs(transients[i]-beat))i++;
    const onset=transients[i];
    // A model peak can lag a soft attack by a couple of 20 ms frames.
    if(onset>=beat-.06 && onset<=beat+.04 && onset!==matched.at(-1))matched.push(onset);
  }
  // Use a fit only when nearby waveform attacks cover most tracked beats
  // and span most of the song. This limits drift without locking to offbeats.
  if(matched.length<Math.max(8,.7*beats.length) ||
      matched.at(-1)-matched[0]<.75*(beats.at(-1)-beats[0]))return grid;
  const refined=fitGrid(matched,downbeats);
  if(!refined || Math.abs(refined.bpm/grid.bpm-1)>.02 || refined.drift>.025)return grid;
  return {...refined,transientRefined:true};
}

export async function trackBeats(channels, sourceRate, progress, {runtime, modelBytes}={}) {
  const ort=runtime??await import('./vendor/ort.wasm.bundle.min.mjs');
  ort.env.wasm.numThreads=1;
  if(!runtime) ort.env.wasm.wasmPaths=new URL('./vendor/',import.meta.url).href;
  const model=new URL('../../models/beat-this-small0.onnx',import.meta.url);
  const session=await ort.InferenceSession.create(modelBytes ?? model.href,
    {executionProviders:['wasm']});
  try{
    const feature=logMel(channels,sourceRate), frames=feature.length/bands;
    const beat=new Float32Array(frames), downbeat=new Float32Array(frames);
    const stride=chunkSize-2*margin;
    for(let start=0;start<frames;start+=stride){
      const input=new Float32Array(chunkSize*bands), from=Math.max(0,start-margin), to=Math.min(frames,start+stride+margin);
      input.set(feature.subarray(from*bands,to*bands),(from-start+margin)*bands);
      const tensor=new ort.Tensor('float32',input,[1,chunkSize,bands]);
      const result=await session.run({[session.inputNames[0]]:tensor});
      const count=Math.min(stride,frames-start);
      beat.set(result.beat.data.subarray(margin,margin+count),start);
      downbeat.set(result.downbeat.data.subarray(margin,margin+count),start);
      for(const value of Object.values(result))value.dispose();
      tensor.dispose();
      progress(Math.min(1,(start+count)/frames));
    }
    const beats=peaks(beat), downbeats=peaks(downbeat).map(time=>{
      const nearby=beats.find(t=>Math.abs(t-time)<.07);
      return nearby??time;
    });
    return {beats,downbeats,grid:fitGrid(beats,downbeats)};
  } finally {await session.release();}
}
