/* Test the exact scripts and atlas in the single-file build. No DOM or GPU
   required. The optional raster benchmark uses the local Skia Canvas driver. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const file=process.argv[2]||path.join(__dirname,'../dist/The-Turret.html'),html=fs.readFileSync(file,'utf8');
const tags=Array.from(html.matchAll(/<script>([\s\S]*?)<\/script>/g),m=>m[1]);
const extract=needle=>{let s=tags.find(x=>x.includes(needle));assert(s,'Missing '+needle);return s};
const context=vm.createContext({window:{}});
vm.runInContext(extract('window.ART='),context);
const bytes=Buffer.from(context.window.ART.windlass.split(',')[1],'base64');
assert(bytes.equals(fs.readFileSync(path.join(__dirname,'../art/windlass.webp'))));
assert.equal(bytes.toString('ascii',8,16),'WEBPVP8X');
assert.equal(bytes.readUIntLE(24,3)+1,3840);
assert.equal(bytes.readUIntLE(27,3)+1,3072);
assert(bytes[20]&16,'Missing transparency');
assert(html.includes("p=>p.name),'windlass'"));
const turret=vm.runInContext(extract('const Turret=')+'\n;Turret',context);
const display=extract('function makeDisplay(');
assert.equal((display.match(/drawImage\(plates.windlass,/g)||[]).length,1);
assert(display.includes('pose%4')&&display.includes('Math.floor(pose/4)'));
const {Game,windlassFrame}=turret;
const times=[],g=new Game(type=>{if(type==='fire')times.push(g.clock)});
g.start(0);assert.equal(windlassFrame(g),0);
g.point(290,356);g.trigger(true);g.trigger(false);
const period=g.cfg.fireRateMs/1000;
const frames=new Set();
for(let i=0;i<24;i++){
 const f=windlassFrame(g);frames.add(f);assert.equal(f,i);
 for(let j=0;j<50;j++)assert.equal(windlassFrame(g),f,'Repaint/pause changes pose');
 g.step(period/24);
}
assert.equal(frames.size,24);assert.equal(times.length,1);assert.equal(windlassFrame(g),0);
g.step(1/60);assert.equal(windlassFrame(g),0);
for(const hz of [30,60,90,120,144]){
 g.start(0);times.length=0;
 g.trigger(true);
 for(let i=0;i<hz*8;i++){
   g.step(1/hz);assert(windlassFrame(g)>=0&&windlassFrame(g)<24);
 }
 assert.equal(times.length,20);
 times.forEach((t,i)=>assert(Math.abs(t-i*.41)<=1/hz+1e-8));
 g.trigger(false);for(let j=0;j<hz;j++)g.step(1/hz);
 assert.equal(windlassFrame(g),0);assert.equal(times.length,20);
}
g.trigger(true);g.step(.184);assert(windlassFrame(g)>0);
g.start(2);g.start(0);assert.equal(windlassFrame(g),0);
console.log('PASS bundled animation, 24 poses, single tap, frozen repaint, post reset, and 410 ms cadence at five simulation rates.');
if(process.env.BENCH){
 (async()=>{
  const {loadImage,createCanvas}=require('@napi-rs/canvas'),start=performance.now(),im=await loadImage(bytes);
  const cv=createCanvas(960,512),c=cv.getContext('2d'),readAt=(x,y)=>c.getImageData(x,y,1,1).data[3];
  const draw=f=>c.drawImage(im,960*(f%4),512*Math.floor(f/4),960,512,0,0,960,512);
  assert.equal(im.width,3840);assert.equal(im.height,3072);
  draw(0);assert(readAt(480,320)>225&&readAt(4,4)<2);
  console.log('First decode + draw (ms)',(performance.now()-start).toFixed(1));
  const samples=[];
  for(let k=0;k<11;k++){
    const start=performance.now();
    for(let i=0;i<24;i++)draw(i);
    readAt(480,320);samples.push((performance.now()-start)/24);
  }
  samples.sort((a,b)=>a-b);console.log('Offscreen Skia 960x512 median batch time per atlas draw, ms',samples[5].toFixed(3));
 })().catch(e=>{console.error(e);process.exitCode=1});
}
