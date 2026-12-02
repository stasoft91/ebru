import { EditorBath } from './preview.js';

export async function exportClip(score, analysis, audio, {seconds, width, start, signal, progress}) {
  const {Output, BufferTarget, CanvasSource, AudioBufferSource, Mp4OutputFormat, WebMOutputFormat,
    getFirstEncodableVideoCodec, getFirstEncodableAudioCodec} = await import('./vendor/mediabunny.mjs');
  const fps = 30, frames = Math.floor(Math.min(seconds,audio.duration-start)*fps);
  if (frames < 1) throw Error('Move the playhead earlier to export a clip.');
  let options;
  for (const [format,video,audioCodecs,extension] of [
    [new Mp4OutputFormat(),['avc'],['aac'],'mp4'],
    [new WebMOutputFormat(),['vp9','vp8'],['opus'],'webm']
  ]) {
    const videoCodec = await getFirstEncodableVideoCodec(video,{width,height:width*9/16});
    const audioCodec = await getFirstEncodableAudioCodec(audioCodecs,{sampleRate:audio.sampleRate,numberOfChannels:audio.numberOfChannels});
    if (videoCodec && audioCodec) {options={format,videoCodec,audioCodec,extension};break;}
  }
  if (!options) throw Error('This browser does not provide a compatible video and audio encoder.');
  signal.throwIfAborted();
  const bath = new EditorBath(score,analysis,width);
  const target = new BufferTarget();
  const output = new Output({format:options.format,target});
  try {
    const video = new CanvasSource(bath.canvas,{codec:options.videoCodec,bitrate:width===1920?20_000_000:4_000_000});
    const sound = new AudioBufferSource({codec:options.audioCodec,bitrate:audio.numberOfChannels===1?128_000:256_000});
    output.addVideoTrack(video,{frameRate:fps});
    output.addAudioTrack(sound);
    const startStep = Math.round(start*60);
    for (;bath.frame<startStep;) {
      signal.throwIfAborted();
      bath.advance(startStep,8);
      progress('Preparing the bath at '+(bath.frame/60).toFixed(1)+' s');
      await new Promise(resolve=>setTimeout(resolve,0));
    }
    await output.start();
    const sample = Math.round(start*audio.sampleRate);
    const clip = new AudioBuffer({length:Math.round(frames/fps*audio.sampleRate),
      numberOfChannels:audio.numberOfChannels,sampleRate:audio.sampleRate});
    for (let i=0;i<audio.numberOfChannels;i++) clip.copyToChannel(audio.getChannelData(i).subarray(sample,sample+clip.length),i);
    // Feed both tracks concurrently so the muxer can interleave the packets.
    const audioDone = sound.add(clip).then(()=>sound.close());
    try {
      await Promise.all([audioDone,(async()=>{
        for (let i=0;i<frames;i++) {
          signal.throwIfAborted();
          bath.advance(Math.round((start+i/fps)*60));
          bath.draw();
          await video.add(i/fps,1/fps);
          if (i%6===0) {
            progress('Rendering '+(i+1)+' / '+frames+' frames');
            await new Promise(resolve=>setTimeout(resolve,0));
          }
        }
        video.close();
      })()]);
      signal.throwIfAborted();
      await output.finalize();
      return {blob:new Blob([target.buffer],{type:options.format.mimeType}),extension:options.extension};
    } catch (error) {
      await output.cancel();
      throw error;
    }
  } finally { bath.dispose(); }
}
