// Run node tests/audio.cjs [preview.wav]. Render the real synthesis buffers
// through a deterministic stereo graph double, before the browser compressor.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const rate=32000,voices=new Set(),buffers=[],mix=[],gains=[];
const cadence=[.410,.095,.027,.165];
let ctx,created=0,starts=0,peakVoices=0,rotations=0;
class Param {
  constructor(value=0){this.value=this.target=value}
  setValueAtTime(v,t){assert(Number.isFinite(v)&&t>=0);this.value=this.target=v;this.smooth=this.end=0}
  setTargetAtTime(v,t,d){assert(d>0&&t>=0&&Number.isFinite(v));this.target=v;this.smooth=Math.exp(-1/(d*rate))}
  cancelScheduledValues(){this.smooth=this.end=0}
  linearRampToValueAtTime(v,t){this.initial=this.value;this.start=ctx.currentTime;this.target=v;this.end=t}
  at(t){
    if(this.end)this.value=this.initial+(this.target-this.initial)*Math.min(1,(t-this.start)/(this.end-this.start));
    if(this.smooth)this.value=this.target+(this.value-this.target)*this.smooth;
    return this.value;
  }
}
class Link{
  connect(n){this.next=n;return n}
  disconnect(){this.next=null}
}
class Source extends Link{
  constructor(){super();this.playbackRate=new Param(1)}
  start(t){
    assert(t>=0);this.startTime=t;
    this.end=this.loop?Infinity:t+this.buffer.duration/this.playbackRate.value;
    if(this.loop&&this.buffer.duration<1)rotations++;
    voices.add(this);peakVoices=Math.max(peakVoices,voices.size);starts++;
  }
  stop(t){this.end=Math.min(this.end,t)}
}
class Context{
  constructor(){created++;ctx=this;this.destination={};this.state='suspended';this.currentTime=0}
  createBuffer(n,size,hz){
    assert.equal(n,1);assert.equal(hz,rate);assert(size>0);
    const samples=new Float32Array(size);
    buffers.push(samples);
    return {getChannelData:()=>samples,duration:size/rate};
  }
  createGain(){const v=new Link();v.gain=new Param(1);gains.push(v);return v}
  createStereoPanner(){const v=new Link();v.pan=new Param();return v}
  createBufferSource(){return new Source()}
  resume(){this.state='running';return Promise.resolve()}
  tick(dt,render=false){
    if(render){
      const out=new Float32Array(Math.round(dt*rate)*2);
      for(let i=0;i<out.length;i+=2){
        const t=this.currentTime+i/(2*rate);
        const gain=gains[0].gain.at(t);
        for(const v of voices){
          if(t>=v.end||t<v.startTime)continue;
          const pan=v.next.next.pan.at(t);
          assert(Math.abs(pan)<=1);
          const data=v.buffer.getChannelData();
          const pos=(t-v.startTime)*v.playbackRate.value*rate;
          const sample=data[Math.floor(pos)%data.length];
          const a=gain*v.next.gain.at(t)*sample;
          out[i]+=a*Math.cos((1+pan)*Math.PI/4);
          out[i+1]+=a*Math.sin((1+pan)*Math.PI/4);
        }
      }
      mix.push(out);
    }
    this.currentTime+=dt;
    for(const v of voices)if(v.end<=this.currentTime){voices.delete(v);v.onended?.();assert.equal(v.next,null)}
  }
}
let seed=9923;
const math=Object.create(Math);math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
const env={window:{},Math:math};
const source=fs.readFileSync(__dirname+'/../src/audio.js','utf8')+'\nmakeSound()';
let worker,blob,released=false,stopped=false;
env.window.Blob=class {constructor(p){this.code=p.join('')}};
env.window.URL={createObjectURL(b){blob=b;return 'blob:test'},revokeObjectURL(){released=true}};
env.window.Worker=class {
  constructor(url){worker=this;assert.equal(url,'blob:test')}
  terminate(){stopped=true}
};
const synth=vm.runInNewContext(source,env);
synth.set(true,1,false);synth.fire(0);synth.update(2,true);synth.unlock();assert.equal(created,0);
vm.runInNewContext(blob.code,{postMessage(data,transfer){
  assert.equal(new Set(transfer).size,transfer.length);
  worker.onmessage({data:structuredClone(data,{transfer})});
}});
assert(released&&stopped);assert.equal(created,0);
env.window.AudioContext=Context;
synth.unlock();synth.unlock();assert.equal(created,1);assert.equal(ctx.state,'running');
const strips=gains.length;
for(let id=0;id<4;id++){
  const count=buffers.length;const t0=performance.now();
  synth.update(id,false);
  const build=performance.now()-t0;
  assert(buffers.length>count);
  let next=0,begin=mix.length;
  for(let i=0;i<420;i++){
    const held=i>=100&&i<282;
    synth.update(id,held||i>=30&&i<39);
    if(i===30||held&&i*.01>=next){synth.fire(id);next=.01*i+cadence[id]}
    if(i===135||i===225)synth.hit(id,i===135?-.52:.37,i===135?.6:.95);
    if(i===314)synth.flyby(id,id%2===0?-1:1);
    ctx.tick(.01,true);
  }
  let peak=0,sum=0,n=0;
  for(let i=begin;i<mix.length;i++)for(const v of mix[i]){
    peak=Math.max(peak,Math.abs(v));sum+=v*v;n++;
  }
  const rms=Math.sqrt(sum/n);
  console.log('Post',id+1,'warm load',build.toFixed(1),'ms, peak',peak.toFixed(3),'RMS',rms.toFixed(3));
  assert(peak>.2&&peak<1);assert(rms>.025&&rms<.28);
}
assert.equal(rotations,2,'One sustained stream per trigger hold');
let silent=starts;
for(const settings of [[false,1,false],[true,1,true],[true,0,false]]){
  synth.set(...settings);
  synth.update(2,true);synth.fire(2);synth.flyby(2,-1);synth.hit(2,1,1);
  ctx.tick(.16);
  assert.equal(starts,silent);assert.equal(voices.size,0);
}
synth.set(true,.85,false);
const before=buffers.length;
for(let i=0;i<18000;i++){
  const post=Math.floor(i/4500);
  synth.update(post,true);
  if(i%3===0)synth.fire(post);
  if(i%7===0)synth.hit(post,.4,.75);
  if(i%117===0)synth.flyby(post,-.8);
  ctx.tick(1/120);
}
assert.equal(buffers.length,before);assert.equal(gains.length,strips);
synth.set(false,.85,true);ctx.tick(.2);
assert.equal(voices.size,0);assert(peakVoices<=24);
for(const part of buffers){
  let peak=0;
  for(const v of part)peak=Math.max(peak,Math.abs(v));
  assert(peak>.03&&peak<=1);
}
// A webview without worker support must produce identical source samples.
const direct=vm.runInNewContext(source,{window:{AudioContext:Context},Math:math});
direct.unlock();
for(let id=0;id<4;id++)direct.update(id,false);
assert.equal(buffers.length,2*before);
for(let j=0;j<before;j++)assert.deepEqual(buffers[j],buffers[j+before]);
direct.set(true,1,true);ctx.tick(.12);assert.equal(voices.size,0);
console.log('PASS unlock, mute, pause, switching, rapid fire, loop count, voice cap, cleanup, worker parity.',before,'buffers,',peakVoices,'peak sources.');
if(process.argv[2]){
  const length=mix.reduce((n,data)=>n+data.length*2,0);
  const w=Buffer.alloc(length+44);
  w.write('RIFF');w.writeUInt32LE(length+36,4);w.write('WAVEfmt ',8);
  w.writeUInt32LE(16,16);w.writeUInt16LE(1,20);w.writeUInt16LE(2,22);
  w.writeUInt32LE(rate,24);w.writeUInt32LE(rate*4,28);
  w.writeUInt16LE(4,32);w.writeUInt16LE(16,34);
  w.write('data',36);w.writeUInt32LE(length,40);
  let p=44;
  for(const frame of mix)for(const v of frame){w.writeInt16LE(Math.round(32767*v),p);p+=2}
  fs.writeFileSync(process.argv[2],w);
}
