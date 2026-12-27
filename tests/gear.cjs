// Verify the shared gear rule and exercise the game's layout() with measured
// rectangle doubles. These are CSS-pixel calculations, not browser measurements.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),vm=require('node:vm');
const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');
const css=read('src/style.css'),main=read('src/main.js'),display=read('src/display.js');
const gear=css.match(/#options\s*\{([^}]+)\}/)[1];
assert.equal(css.match(/#options\b/g).length,1,'Use one gear position for every post');
assert.doesNotMatch(gear,/\bleft\s*:/);
const inset=side=>Number(gear.match(new RegExp(side+':max\\(([.0-9]+)cqw,env\\(safe-area-inset-'+side+'\\)\\)'))[1])/100;
const icon=css.match(/\.icon,#lang\s*\{([^}]+)\}/)[1];
assert.match(icon,/min-width:max\(44px,3\.42cqw\)/);
assert.match(icon,/height:max\(44px,3\.42cqw\)/);
assert.match(display,/canvas\.scoreRight\?\?1451/);
const W=1672,layout=main.match(/function layout\(\)\{[\s\S]*?\n\}/)[0];
let minGap=Infinity;
const screens=[[1920,1080,0],[1366,768,0],[1024,768,0],[932,430,59],[844,390,59],
 [812,375,44],[736,414,0],[667,375,0],[568,320,0],[568,320,59],[480,270,44],[428,240,0]];
for(const [vw,vh,safe] of screens){
 const width=Math.min(vw,vh*16/9),left=(vw-width)/2,em=Math.max(16,width*.0145);
 const buttonH=Math.max(44,width*.0342),buttonW=Math.max(buttonH,2.32*em+2);
 const x=left+width-Math.max(width*inset('right'),safe)-buttonW,y=width*inset('top');
 assert(buttonW>=44&&buttonH>=44&&x>=left&&x+buttonW<=vw-safe+.01&&y>=0&&y+buttonH<vh/2);
 const surface={getBoundingClientRect:()=>({left,width})};
 const context={W,surface,ready:true,playing:true,detail:1,window:{devicePixelRatio:2},
  renderer:{domElement:{},setSize(){}},clamp:(n,a,b)=>Math.min(b,Math.max(a,n)),
  $:id=>{assert.equal(id,'options');return {getBoundingClientRect:()=>({left:x})}}};
 vm.runInNewContext('let rect,stageWidth;'+layout+';layout()',context);
 const gap=x-(left+surface.scoreRight*width/W);
 assert(gap>=9.999&&surface.scoreRight<=1451&&surface.scoreRight>1052,`Readout clearance at ${vw}×${vh}`);
 if(!safe&&width>500)assert.equal(surface.scoreRight,1451);
 minGap=Math.min(gap,minGap);
}
console.log(`PASS one upper-right settings position, ≥44 px button, ≥${minGap.toFixed(1)} px CIWS gap across ${screens.length} modeled layouts`);
