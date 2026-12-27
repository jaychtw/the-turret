// Package and syntax-check the offline playtest. No executable dependencies beyond Node.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..'),out=path.resolve(process.argv[2]||path.join(root,'dist/The-Turret.html'));
const read=(file,enc='utf8')=>fs.readFileSync(path.join(root,file),enc);
const art=Object.fromEntries(fs.readdirSync(path.join(root,'art')).filter(f=>f.endsWith('.webp')).sort().map(f=>[f.slice(0,-5),'data:image/webp;base64,'+read('art/'+f,'base64')]));
if(Object.keys(art).length!==9||!art.windlass)throw Error('Missing image');
const license=read('vendor/THREE-LICENSE.txt')+'\n'+read('vendor/Barlow-Condensed-OFL.txt');
const css=read('src/style.css').replace('../vendor/barlow.woff2','data:font/woff2;base64,'+read('vendor/barlow.woff2','base64'));
function inline(js,filename){
 new vm.Script(js,{filename});
 return '<script>\n'+js.replace(/<\/script/gi,'<\\/script')+'\n</script>';
}
const html=read('index.html').replace('<link rel="stylesheet" href="src/style.css">',()=>'<style>\n'+css+'\n</style>')
 .replace('<!-- ASSETS -->',()=>inline('/* '+license+' */\nwindow.ART='+JSON.stringify(art)+';','plates'))
 .replace(/<script src="([^"]+)"><\/script>/g,(_,f)=>inline(read(f),f));
if(html.includes('<script src=')||html.includes('href="src/')||out===path.join(root,'index.html'))throw Error('Invalid build');
fs.mkdirSync(path.dirname(out),{recursive:true});fs.writeFileSync(out,html);
console.log(out,Buffer.byteLength(html),'bytes',crypto.createHash('sha256').update(html).digest('hex'));
