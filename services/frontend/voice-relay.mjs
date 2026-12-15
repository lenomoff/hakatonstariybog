// INTEGRATION: meeting-voice — same-origin audio fallback; no recording or AI.
export function createVoiceRelay(context,stream,onPacket,onSpeech){
 let stopped=false,source,node,silence;const playing=new Map(),next=new Map();
 const ready=(async()=>{
  await context.audioWorklet.addModule(new URL('./voice-pcm-worklet.js',import.meta.url));if(stopped)return;
  source=context.createMediaStreamSource(stream);node=new AudioWorkletNode(context,'voice-pcm');silence=context.createGain();silence.gain.value=0;
  node.port.onmessage=e=>{if(stopped)return;const bytes=new Uint8Array(e.data);let binary='';for(const b of bytes)binary+=String.fromCharCode(b);onPacket(btoa(binary));};
  source.connect(node);node.connect(silence);silence.connect(context.destination);
 })();
 return {
  ready,
  play(id,pcm){
   if(stopped)return;
   const binary=atob(pcm);if(binary.length>6400||binary.length%2)throw Error('Некорректный звук');
   const bytes=Uint8Array.from(binary,c=>c.charCodeAt(0)),view=new DataView(bytes.buffer),buffer=context.createBuffer(1,bytes.length/2,16000),samples=buffer.getChannelData(0);
   let power=0;for(let i=0;i<samples.length;i++){samples[i]=view.getInt16(i*2,true)/32768;power+=samples[i]**2;}
   let start=Math.max(context.currentTime+.06,next.get(id)||0);if(start>context.currentTime+.65)return;
   const sound=context.createBufferSource();sound.buffer=buffer;sound.connect(context.destination);playing.set(sound,id);sound.onended=()=>{playing.delete(sound);sound.disconnect();};sound.start(start);next.set(id,start+buffer.duration);
   if(Math.sqrt(power/samples.length)>.02)onSpeech(id);
  },
  stopPeer(id){for(const [sound,owner] of playing)if(owner===id){sound.onended=null;sound.stop();sound.disconnect();playing.delete(sound);}next.delete(id);},
  stop(){stopped=true;if(node){node.port.onmessage=null;node.disconnect();node.port.close();}source?.disconnect();silence?.disconnect();for(const sound of playing.keys()){sound.onended=null;sound.stop();sound.disconnect();}playing.clear();next.clear();}
 };
}
