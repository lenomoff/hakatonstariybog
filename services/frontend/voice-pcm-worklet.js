// INTEGRATION: meeting-voice — bounded 200 ms mono PCM packets for HTTPS fallback.
class VoicePCM extends AudioWorkletProcessor {
 constructor(){super();this.packet=new ArrayBuffer(6400);this.view=new DataView(this.packet);this.used=0;this.phase=0;this.sum=0;this.count=0;}
 process(inputs){
  const input=inputs[0]?.[0];if(!input)return true;
  for(const sample of input){
   this.sum+=sample;this.count++;this.phase+=16000;
   if(this.phase>=sampleRate){
    this.phase-=sampleRate;
    this.view.setInt16(this.used*2,Math.round(Math.max(-1,Math.min(1,this.sum/this.count))*32767),true);this.sum=0;this.count=0;
    if(++this.used===3200){this.port.postMessage(this.packet,[this.packet]);this.packet=new ArrayBuffer(6400);this.view=new DataView(this.packet);this.used=0;}
   }
  }
  return true;
 }
}
registerProcessor('voice-pcm',VoicePCM);
