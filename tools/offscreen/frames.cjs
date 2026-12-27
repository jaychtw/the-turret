// Offscreen diagnostics and preview capture, no browser, SDK required.
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),can=require('@napi-rs/canvas');
process.chdir(path.resolve(__dirname,'../..'));
const dest=process.env.DEST||'dist/frames';fs.mkdirSync(dest,{recursive:true});
const T=global.THREE=require('../../vendor/three.min.js');
global.Path2D=can.Path2D;global.self=global.window=global;
global.document={createElement:()=>can.createCanvas(1,1),createElementNS:()=>can.createCanvas(1,1)};
const Context=global.WebGL2RenderingContext=require('./context.cjs');
const w=Number(process.env.SIZE||1672),h=Math.round(w*9/16),ctx=new Context(w,h),r=new T.WebGLRenderer({canvas:ctx.canvas,context:ctx,alpha:true});
r.setSize(w,h,false);
can.GlobalFonts.registerFromPath('vendor/barlow.woff2','Barlow');
let seed=8768;Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
for(let src of ['simulation','land','air','vessels','world','effects','display'])vm.runInThisContext(fs.readFileSync('src/'+src+'.js','utf8'),{filename:src});
const render=r.render;r.render=(...a)=>{
 render.apply(r,a);let pix=ctx.pixels();
 if(ctx.getError())throw Error('GL error');
 r.domElement.getContext('2d').putImageData(new can.ImageData(new Uint8ClampedArray(pix),w,h),0,0);
};
(async()=>{
 const plates={};for(const n of ['land','air','sea','space','windlass'])plates[n]=await can.loadImage('art/'+n+'.webp');
 const scene=makeWorld(r,plates),c=can.createCanvas(w,h),fx=makeEffects(),d=makeDisplay(c,scene,plates,fx);
 const g=new Turret.Game((type,o)=>fx.event(type,o,g),(x,y)=>d.visible(g.id,x,y));
 function step(n){for(let i=0;i<n;i++){g.step(1/60);fx.advance(g,1/60)}}
 function snap(name,opts={}){
   d.draw(g,1,opts.lang||0,opts.small,opts.clean);
   fs.writeFileSync(path.join(dest,name+'.jpg'),c.toBuffer('image/jpeg',95));
   if(opts.log)console.log(name, g.score,r.info.render,g.enemies.filter(e=>e.active&&d.visible(g.id,e.x,e.y)).map(e=>e.i));
 }
 for(const id of [0,1,2,3]){
   if(process.env.POST && Number(process.env.POST)!==id)continue;
   g.start(id);fx.clear();step(3);
   if(process.env.CARDS){
     const crops=[[734,125,581],[414,103,549],[495,115,586],[540,120,595]];
     if(id===2)step(1);
     if(id===3){g.point(785,391);g.trigger(true);step(1)}
     d.draw(g,1,0,false,true);
     const [x,y,sw]=crops[id];
     let tile=can.createCanvas(592,816);
     tile.getContext('2d').drawImage(c,x*w/1672,y*h/941,sw*w/1672,sw*816/592*h/941,0,0,592,816);
     fs.writeFileSync('art/card'+id+'.webp',tile.toBuffer('image/webp',93));continue;
   }
   snap(id+'-open',{log:true});
   if(id===0 && process.env.CYCLE){
     g.point(1083,354);g.trigger(true);g.trigger(false);
     for(let n=0;n<=25;n++){
       snap('bow-'+String(n).padStart(2,'0'));
       step(1);
     }
     continue;
   }
   const e=g.enemies[[1,0,0,4][id]];
   g.point(e.x,e.y);g.trigger(true);
   step(2);snap(id+'-shot');step([9,4,3,2][id]);snap(id+'-hit',{log:true});
   step(11);snap(id+'-late');
   g.trigger(false);step(194);snap(id+'-play',{log:true});
   if(process.env.MORE)for(let i=0;i<12;i++){step(40);snap(id+'-loop'+i,{log:true})}
 }
})().catch(e=>{console.error(e);process.exit(1)});
