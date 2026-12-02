export function drawWave(canvas, buffer, analysis, project, view, drops) {
  const width = canvas.width, height = canvas.height, mid = height * .51;
  const {left, span} = view;
  const x = time => (time-left)/span*width;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#11191c'; ctx.fillRect(0,0,width,height);
  const beat = 60/project.bpm;
  const skip = x(beat+left) < 9 ? 4 : 1;
  const first = Math.ceil((left-project.offset)/beat/skip)*skip;
  for (let i=first; project.offset+i*beat<=left+span; i+=skip) {
    const px = x(project.offset+i*beat);
    ctx.fillStyle = i%4 ? '#443e66' : '#8c81cc';
    ctx.fillRect(px,0,1,height);
    if (i%4===0 && i>=0 && x(left+beat*4)>42) {
      ctx.font = '12px system-ui'; ctx.fillText(String(i/4+1),px+4,14);
    }
  }
  const samplesPerPixel = span*buffer.sampleRate/width;
  const level = analysis.levels.findLast(l => l.block <= samplesPerPixel);
  const channels = Array.from({length:buffer.numberOfChannels},(_,i)=>buffer.getChannelData(i));
  ctx.strokeStyle = '#b4cdd8'; ctx.lineWidth = 1;
  ctx.beginPath();
  for (let px=0; px<width; px++) {
    const a = (left + px/width*span)*buffer.sampleRate;
    let lo=0,hi=0;
    if (level) {
      const end = Math.min(level.min.length,Math.ceil((a+samplesPerPixel)/level.block));
      for (let i=Math.floor(a/level.block);i<end;i++) {
        lo=Math.min(lo,level.min[i]); hi=Math.max(hi,level.max[i]);
      }
    } else if (samplesPerPixel >= 1) {
      for (let i=Math.floor(a);i<Math.min(buffer.length,Math.ceil(a+samplesPerPixel));i++) {
        for (const channel of channels) {lo=Math.min(lo,channel[i]);hi=Math.max(hi,channel[i]);}
      }
    } else {
      const i=Math.floor(a), p=a-i;
      for (const channel of channels) {
        const v=(channel[i]||0)*(1-p)+(channel[i+1]||0)*p;
        lo=Math.min(lo,v);hi=Math.max(hi,v);
      }
    }
    ctx.moveTo(px,mid-hi*height*.37); ctx.lineTo(px,mid-lo*height*.37+.8);
  }
  ctx.stroke();

  ctx.strokeStyle='#64b8a1'; ctx.beginPath();
  for (let px=0;px<width;px++) {
    const i=Math.floor((left+px/width*span)/analysis.step);
    const y=height-5-(analysis.bass[i]||0)*height*.22;
    if (px===0) ctx.moveTo(px,y); else ctx.lineTo(px,y);
  }
  ctx.stroke();
  ctx.fillStyle='#f6c476';
  for (const time of analysis.transients) if(time>=left && time<=left+span) ctx.fillRect(x(time),18,1,13);
  // Keep a seconds ruler visible even when the view contains no beat line.
  const rawSpacing=span*96/width;
  const unit=10**Math.floor(Math.log10(rawSpacing));
  const spacing=[1,2,5,10].map(x=>x*unit).find(x=>x>=rawSpacing);
  const digits=Math.max(0,-Math.floor(Math.log10(spacing)));
  ctx.font='12px system-ui';
  ctx.fillStyle='#a4b7b5';
  for(let tick=Math.ceil(left/spacing);tick*spacing<left+span;tick++){
    const t=tick*spacing, px=x(t);
    ctx.fillRect(px,height-4,1,4);
    ctx.fillText(t.toFixed(digits)+' s',px+4,height-14);
  }
  ctx.fillStyle='#73cdf7';
  for(const time of analysis.beats??[]) if(time>=left&&time<=left+span)ctx.fillRect(x(time)-1,3,2,10);
  for(const time of analysis.downbeats??[]) if(time>=left&&time<=left+span)ctx.fillRect(x(time)-2,3,4,16);
  ctx.fillStyle='#f98eac';
  for (const {contact} of drops) {
    const time=contact/60;
    if(time>=left && time<=left+span) ctx.fillRect(x(time)-1,height-12,3,11);
  }
}
