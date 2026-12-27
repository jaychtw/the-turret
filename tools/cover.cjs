// Render the game's post selector as a 16:9 studio card.
// Run node tools/cover.cjs with @napi-rs/canvas installed for the optional export.
const {GlobalFonts,createCanvas,loadImage}=require('@napi-rs/canvas');
const fs=require('node:fs'),path=require('node:path');
process.chdir(path.join(__dirname,'..'));
GlobalFonts.registerFromPath('vendor/barlow.woff2','Barlow');
async function draw(){
  const tiles=await Promise.all([0,1,2,3].map(i=>loadImage('art/card'+i+'.webp')));
  const card=createCanvas(1920,1080),c=card.getContext('2d');
  c.scale(2,2);c.fillStyle='#070c13';c.fillRect(0,0,960,540);
  // Keep the action clear of the title. Each panel uses the same art
  // and the same left-to-right order as the playable menu.
  for(let i=0;i<4;i++){
    const x=i*244-8,sw=[336,330,344,332][i];
    c.save();c.beginPath();
    c.moveTo(x+23,0);if(!i)c.lineTo(0,0);c.lineTo(x-24,422);c.lineTo(x+216,422);
    if(i===3)c.lineTo(960,422);
    c.lineTo(x+263,0);c.closePath();c.clip();
    c.drawImage(tiles[i],x+120-sw/2+[29,6,5,-16][i],[-4,-1,-10,-12][i],sw,sw*816/592);
    c.restore();
  }
  const grad=c.createLinearGradient(0,260,0,540);
  for(const [f,col] of [[0,'#070c1300'],[.18,'#070c1310'],[.4,'#080c13b0'],[.575,'#070c13'],[1,'#0f1620']])grad.addColorStop(f,col);
  c.fillStyle=grad;c.fillRect(0,260,960,280);
  const gold='#ffbe58';
  c.font='800 138px Barlow';c.textAlign='left';c.textBaseline='alphabetic';
  const word=c.measureText('THE').width, second=c.measureText('TURRET').width;
  const w=word+second+25+138,x=(960-w)/2;
  c.fillStyle='#fffaf2';c.fillText('THE',x+138,491);
  c.fillStyle=gold;c.fillText('TURRET',x+138+word+25,491);
  c.save();c.translate(x+58,443);c.strokeStyle=gold;c.lineWidth=7;
  c.beginPath();c.arc(0,0,42,0,Math.PI*2);c.stroke();
  for(let n=0;n<4;n++){c.rotate(Math.PI/2);c.beginPath();c.moveTo(23,0);c.lineTo(60,0);c.stroke()}
  c.beginPath();c.arc(0,0,8,0,Math.PI*2);c.fill();c.restore();
  if(x<22||x>190)throw Error('Check title font and spacing: '+x);
  fs.mkdirSync('dist',{recursive:true});
  for(const width of [960,480]){
    const scaled=createCanvas(width,width*9/16),g=scaled.getContext('2d');
    g.imageSmoothingQuality='high';g.drawImage(card,0,0,width,scaled.height);
    fs.writeFileSync('dist/cover-'+width+'.webp',scaled.toBuffer('image/webp',93));
  }
}
draw().catch(e=>{console.error(e);process.exitCode=1});
