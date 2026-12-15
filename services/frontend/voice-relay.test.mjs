import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {createVoiceRelay} from './voice-relay.mjs';
const code=readFileSync(new URL('./voice-pcm-worklet.js',import.meta.url),'utf8');
for(const rate of [44100,48000])test(`voice fallback resamples ${rate} Hz into five bounded PCM16LE frames per second`,()=>{
 let Processor;const packets=[];
 vm.runInNewContext(code,{AudioWorkletProcessor:class{constructor(){this.port={postMessage:b=>packets.push(b)};}},sampleRate:rate,registerProcessor:(_,p)=>Processor=p});
 const processor=new Processor();
 for(let offset=0;offset<rate;offset+=128)processor.process([[new Float32Array(Math.min(128,rate-offset)).fill(.5)]]);
 assert.equal(packets.length,5);
 for(const b of packets){assert.equal(b.byteLength,6400);assert.equal(new DataView(b).getInt16(0,true),16384);}
});
test('fallback cancels queued playback for a muted/departed peer and releases nodes on exit',async()=>{
 const sounds=[],nodes=[];globalThis.AudioWorkletNode=class{constructor(){this.port={close(){}};}connect(){}disconnect(){this.closed=true;}};
 const context={currentTime:0,destination:{},audioWorklet:{addModule:async()=>{}},
  createMediaStreamSource(){const n={connect(){},disconnect(){this.closed=true;}};nodes.push(n);return n;},
  createGain(){return {gain:{value:1},connect(){},disconnect(){this.closed=true;}};},
  createBuffer(_,size,rate){return {duration:size/rate,getChannelData:()=>new Float32Array(size)};},
  createBufferSource(){const n={connect(){},disconnect(){this.disconnected=true;},start(){this.started=true;},stop(){this.stopped=true;}};sounds.push(n);return n;}};
 const relay=createVoiceRelay(context,{},()=>{},()=>{});await relay.ready;
 const pcm=Buffer.from(new Uint8Array(6400)).toString('base64');
 relay.play('a',pcm);relay.play('b',pcm);relay.stopPeer('a');assert.ok(sounds[0].stopped);assert.equal(sounds[1].stopped,undefined);
 relay.stop();assert.ok(sounds[1].stopped&&sounds[1].disconnected);assert.ok(nodes.every(n=>n.closed));
 relay.play('a',pcm);assert.equal(sounds.length,2);
 delete globalThis.AudioWorkletNode;
});
