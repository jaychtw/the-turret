// Limited WebGL2 translation layer for testing Three r160 against the macOS offscreen driver.
const fs=require('fs'),ffi=require('node:ffi'),canvas=require('@napi-rs/canvas');
const H=fs.readFileSync(require('node:child_process').execFileSync('xcrun',['--show-sdk-path'],{encoding:'utf8'}).trim()+'/System/Library/Frameworks/OpenGL.framework/Headers/gl3.h','utf8'),types={GLvoid:'void',void:'void',GLclampf:'float',GLclampd:'double',GLfloat:'float',GLdouble:'double',GLboolean:'uint8',GLintptr:'int64',GLsizeiptr:'int64',GLint:'int32',GLsizei:'int32',GLuint:'uint32',GLenum:'uint32',GLbitfield:'uint32'};
const defs={},constants={};
for(let [,k,v] of H.matchAll(/^#define GL_(\w+)\s+(0x\w+|\d+)\s*$/gm))constants[k]=Number(v);
for(let [,r,name,params] of H.matchAll(/GLAPI (\w+) APIENTRY (gl\w+) \(([^)]*)\)/g)){
 const args=params==='void'?[]:params.split(',').map(p=>p.includes('*')?'pointer':types[p.trim().split(' ')[0]]);
 if(types[r]&&!args.includes(undefined))defs[name]={arguments:args,return:types[r]};
}
const lib=ffi.dlopen('/System/Library/Frameworks/OpenGL.framework/OpenGL'),special=ffi.dlopen(__dirname+'/render.dylib',{beginFrame:{arguments:['int32','int32'],return:'int32'},putShader:{arguments:['uint32','string'],return:'void'},flip:{arguments:['pointer','int32','int32'],return:'void'}}).functions;
const built={};
function gl(name,...values){
 if(process.env.TRACE&&/Draw|Create|Link|BufferData|Compile|GetActive/.test(name))console.log(name,values.slice(0,2).map(v=>String(v).slice(0,15)));
 const def=defs['gl'+name];if(!def)throw Error('Unknown GL '+name);
 const f=built[name]??=lib.lib.getFunction('gl'+name,def);
 const lifetime=[];
 const x=values.map((v,i)=>{
 let k=def.arguments[i];
 if(k==='pointer'){
 if(typeof v==='string'){v=Buffer.from(v+'\0');lifetime.push(v)}
 if(!v||typeof v==='number')return BigInt(v||0);
 if(!ArrayBuffer.isView(v))throw Error('GL pointer '+name+' '+i);
 return ffi.getRawPointer(v);
 }
 if(k==='int64')return BigInt(v);
 return Number(v)||0;
 });
 const out=f(...x);if(lifetime.length)lifetime.length=0;
 if(process.env.GLCHECK && name!=='GetError'){const err=gl('GetError');if(err)throw Error(name+': '+err+' '+x.join(' '));}
 return out;
}
const plus=s=>s[0].toUpperCase()+s.slice(1);
const ptr=()=>new Int32Array(1);
class WebGL2RenderingContext{
 constructor(w,h){
  const target=special.beginFrame(w,h);if(!target)throw Error('No CGL target');
  Object.assign(this,constants,{drawingBufferWidth:w,drawingBufferHeight:h,canvas:canvas.createCanvas(w,h),UNPACK_FLIP_Y_WEBGL:0x9240,UNPACK_PREMULTIPLY_ALPHA_WEBGL:0x9241,UNPACK_COLORSPACE_CONVERSION_WEBGL:0x9243});
  this.canvas.addEventListener=this.canvas.removeEventListener=()=>{};
  this.getContextAttributes=()=>({alpha:false,antialias:false,depth:true});
  this.getExtension=k=>k==='EXT_color_buffer_float'?{}:null;
  this.getShaderPrecisionFormat=()=>({rangeMin:127,rangeMax:127,precision:23});
  this.getParameter=k=>{
   let o=({[this.VERSION]:'WebGL 2.0',[this.SHADING_LANGUAGE_VERSION]:'WebGL GLSL ES 3.00',[this.VENDOR]:'Apple',[this.RENDERER]:'Offline',[this.COMPRESSED_TEXTURE_FORMATS]:[]})[k];if(o!==undefined)return o;
   let a=new Int32Array(32);gl('GetIntegerv',k,a);return k===this.VIEWPORT||k===this.SCISSOR_BOX?a.slice(0,4):a[0];
  };
  for(let name of ['Buffer','Framebuffer','Renderbuffer','Texture','VertexArray']){
   this['create'+name]=()=>{let p=ptr();gl('Gen'+name+'s',1,p);return new Number(p[0])};
   this['delete'+name]=v=>gl('Delete'+name+'s',1,new Int32Array([v]));
  }
  this.bindFramebuffer=(t,v)=>gl('BindFramebuffer',t,v||target);
  this.drawBuffers=v=>gl('DrawBuffers',v.length,new Uint32Array(v.map(k=>k===this.BACK?this.COLOR_ATTACHMENT0:k)));
  this.readBuffer=k=>gl('ReadBuffer',k===this.BACK?this.COLOR_ATTACHMENT0:k);
  this.bufferData=(t,b,u)=>gl('BufferData',t,typeof b==='number'?b:b.byteLength,typeof b==='number'?0:b,u);
  this.bufferSubData=(t,off,b,src=0,count=0)=>{let v=src||count?b.subarray(src,count?src+count:b.length):b;gl('BufferSubData',t,off,v.byteLength,v)};
  this.shaderSource=(s,v)=>{const src=v.replace('#version 300 es','#version 410 core\n#define highp\n#define mediump\n#define lowp').replace(/^\s*precision\s+\w+\s+\w+;/gm,'');special.putShader(s,src);};
  for(let kind of ['Shader','Program']){
    this['get'+kind+'Parameter']=(v,k)=>{let p=ptr();gl('Get'+kind+'iv',v,k,p);return p[0]};
    this['get'+kind+'InfoLog']=v=>{let b=Buffer.alloc(8000);gl('Get'+kind+'InfoLog',v,b.length,0,b);return b.toString().split('\0')[0]};
  }
  this.compileShader=s=>{gl('CompileShader',s);if(!this.getShaderParameter(s,this.COMPILE_STATUS))throw Error(this.getShaderInfoLog(s))};
  this.linkProgram=s=>{gl('LinkProgram',s);if(!this.getProgramParameter(s,this.LINK_STATUS))throw Error(this.getProgramInfoLog(s))};
  for(let k of ['Uniform','Attrib']){
   this['getActive'+k]=(prog,idx)=>{let b=Buffer.alloc(512),size=ptr(),type=ptr();gl('GetActive'+k,prog,idx,b.length,0,size,type,b);return {size:size[0],type:type[0],name:b.toString().split('\0')[0]}};
   this['get'+k+'Location']=(prog,str)=>{let n=gl('Get'+k+'Location',prog,str);return n<0?null:n};
  }
  this.clearDepth=d=>gl('ClearDepth',d);
  let flip=false;
  this.pixelStorei=(key,x)=>{if(key===this.UNPACK_FLIP_Y_WEBGL)flip=x;else if(key<0x9240)gl('PixelStorei',key,x)};

  for(let dim of ['2D','3D']){
   this['texStorage'+dim]=(target,n,fmt,w,h,d)=>{
    const type=fmt===this.RGBA16F||fmt===this.RGBA32F?this.FLOAT:this.UNSIGNED_BYTE;
    const raw=fmt===this.RED||fmt===this.R8?this.RED:this.RGBA;
    for(let i=0;i<n;i++){
     if(dim==='2D'){for(let j=0;j<(target===this.TEXTURE_CUBE_MAP?6:1);j++)gl('TexImage2D',target===this.TEXTURE_CUBE_MAP?this.TEXTURE_CUBE_MAP_POSITIVE_X+j:target,i,fmt,w,h,0,raw,type,0)}
     else gl('TexImage3D',target,i,fmt,w,h,d,0,raw,type,0);
     w=Math.max(1,w>>1);h=Math.max(1,h>>1);
    }
   };
  }
  for(let name of ['TexImage2D','TexSubImage2D']){
   this[name[0].toLowerCase()+name.slice(1)]=(...args)=>{
     let tex=args.at(-1);
     if(tex&&tex.width){let {width:w,height:h}=tex;
       if(args.length<9)args.splice(name==='TexImage2D'?3:4,0,...(name==='TexImage2D'?[w,h,0]:[w,h]));
       let c=canvas.createCanvas(w,h),ctx=c.getContext('2d');ctx.drawImage(tex,0,0);tex=ctx.getImageData(0,0,w,h).data;
     }
     if(tex&&flip&&tex.BYTES_PER_ELEMENT===1&&tex.length===args[name==='TexImage2D'?3:4]*args[name==='TexImage2D'?4:5]*4){let w=args[name==='TexImage2D'?3:4],h=args[name==='TexImage2D'?4:5];tex=Buffer.from(tex);special.flip(ffi.getRawPointer(tex),w,h)}
     args[args.length-1]=tex;gl(name,...args);
   }
  }
  for(let n=1;n<=4;n++)for(let [suffix,cls] of [['f',Float32Array],['i',Int32Array],['ui',Uint32Array]]){
   const name='Uniform'+n+suffix+'v';
   this['uniform'+n+suffix+'v']=(loc,a)=>gl(name,loc,a.length/n,a instanceof cls?a:new cls(a));
   if(n>1)this['uniformMatrix'+n+'fv']=(loc,tr,a)=>gl('UniformMatrix'+n+'fv',loc,a.length/(n*n),tr,a instanceof Float32Array?a:new Float32Array(a));
  }
  this.pixels=()=>{const data=Buffer.alloc(w*h*4);gl('ReadPixels',0,0,w,h,this.RGBA,this.UNSIGNED_BYTE,data);special.flip(ffi.getRawPointer(data),w,h);return data};
  return new Proxy(this,{get:(t,k)=>{if(k in t)return t[k];if(typeof k!=='string')return;let name=plus(k);if(defs['gl'+name])return t[k]=(...a)=>gl(name,...a);}});
 }
}
module.exports=WebGL2RenderingContext;
