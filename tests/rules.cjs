/* Run node tests/rules.cjs. No DOM, renderer, app instrumentation, or npm packages.
   Timings below are simulated seconds, not measurements of device frame rate. */
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../src/simulation.js'),'utf8');
const math=Object.create(Math);
let seed=0x6e6f7661;
math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
const {Game,configs,W,H,pose}=vm.runInNewContext(source+'\n;Turret',{Math:math},{filename:'simulation.js'});
const tests=[];
function test(name,run){tests.push({name,run})}
function close(actual,value,eps=1e-6){
  assert(Math.abs(actual-value)<eps,`Expected ${value} ± ${eps}, got ${actual}`);
}
function rig(id,visible){
  const log={hit:[],miss:[],fire:[],fly:[]};
  const game=new Game((type,obj)=>{
    // Save scalar snapshots rather than retaining mutable pooled entries.
    log[type].push({clock:game.clock,life:obj.life,lane:obj.i,serial:obj.serial,score:game.score,p:obj.p});
  },visible);
  game.start(id);
  return {game,log};
}
function isolate(game){
  const e=game.enemies.find(o=>o.active&&o.x>60&&o.x<W-60&&o.y>60&&o.y<H-60);
  assert(e,'At least one on-screen target at entry');
  for(const other of game.enemies)other.active=other===e;
  game.lock=null;
  return e;
}
function runFor(game,seconds,dt=1/120) {
  for(let remaining=seconds;remaining>1e-9;remaining-=dt)game.step(Math.min(dt,remaining));
}
function tap(game,x,y){
  game.point(x,y);game.trigger(true);game.trigger(false);
  const q=game.shots.find(o=>o.active&&o.serial===game.serial);
  assert(q&&q.travel>0&&q.travel<.3,'A tap launches a timed shot');
  return q;
}

test('Four posts, normalized emitters, explicit firing and tactile profiles',()=>{
  assert.equal(configs.length,4);
  const profiles=[
    ['land',1,410,[18,35],['tower','guard','ram']],
    ['air',2,95,[14,30],['bf','fw']],
    ['sea',1,27,[8,35],['rib','skiff']],
    ['space',4,165,[12,28],['fighter','drone']]
  ];
  configs.forEach((c,id)=>{
    const [name,n,ms,haptics,kinds]=profiles[id];
    assert.equal(c.postId,id);assert.equal(c.name,name);
    assert.equal(c.emitters.length,n);assert.equal(c.fireRateMs,ms);
    assert.deepEqual([...c.hapticMs],haptics);
    assert.deepEqual(new Set(c.kinds),new Set(kinds));
    assert(c.emitters.every(p=>p.x>0&&p.x<1&&p.y>0&&p.y<1));
    assert.equal(new Set(c.emitters.map(p=>p.x+','+p.y)).size,n);
    assert(c.title[0]&&c.title[1]&&c.title[0]!==c.title[1]);
  });
});

for(const c of configs){
  const id=c.postId;
  test(c.name+' • hit at impact, target motion, one credit per life, respawn',()=>{
    const {game:g,log:l}=rig(id), e=isolate(g);
    const oldLife=e.life, x=e.x, y=e.y;
    const q=tap(g,x,y);
    assert.equal(q.enemy,e);assert(e.pending);assert.equal(l.fire.length,1);
    assert.equal(g.target(x,y),null,'A pending target cannot be reserved twice');
    g.point(0,0); // Moving the reticle must not steer the shot.
    runFor(g,q.travel-.0001);
    assert.equal(g.score,0);assert.equal(l.hit.length,0);assert(!e.dead);
    assert(Math.hypot(e.x-x,e.y-y)>.001);
    close(q.tx,e.x);close(q.ty,e.y);
    g.step(.0002);
    assert.equal(g.score,1);assert(e.dead>0&&!e.pending);
    assert.equal(l.hit.length,1);assert.equal(l.hit[0].lane,e.i);
    assert.equal(l.hit[0].life,oldLife);assert.equal(l.hit[0].score,1);
    assert(g.hitPulse>0);assert(g.trauma>=0&&g.trauma<=1);
    assert.equal(g.target(e.x,e.y),null,'Exploded targets cannot score again');
    runFor(g,1.4);
    assert.equal(l.hit.length,1);assert.equal(l.miss.length,0);
    assert.equal(g.score,1);assert.equal(e.life,oldLife+1);
    assert(e.active&&!e.dead&&!e.pending&&e.p<.32);
    assert.equal(g.hitPulse,0);assert.equal(g.trauma,0);
  });

  test(c.name+' • rotated generous collision, depth ordering and clipping',()=>{
    const {game:g}=rig(id), e=isolate(g);
    const {w,h}=e;
    Object.assign(e,{x:W*.5,y:H*.5,roll:.73,p:.55});
    const sample=(dx,dy)=>g.target(e.x+dx*Math.cos(e.roll)+dy*Math.sin(e.roll),
                                   e.y-dx*Math.sin(e.roll)+dy*Math.cos(e.roll));
    assert.equal(sample(.95*w,0),e);
    assert.equal(sample(0,-.95*h),e);
    assert.equal(sample(1.13*w,0),null);
    assert.equal(sample(0,1.13*h),null);
    assert.equal(sample(.94*w,.94*h),null,'Empty corners should not count');
    if(id===1||id===3)assert.equal(sample(.548*e.z,0),e,'Forgive a sweep beyond a wingtip');
    const near=g.enemies.find(o=>o!==e);
    Object.assign(near,{x:e.x,y:e.y,p:.75,w,h,roll:e.roll,active:true,dead:0,pending:false});
    assert.equal(sample(0,0),near);
    near.pending=true;assert.equal(sample(0,0),e);
    near.pending=false;near.dead=.1;assert.equal(sample(0,0),e);
    g.visible=()=>false;
    assert.equal(sample(0,0),null,'Frame and turret surfaces block selection');
    tap(g,e.x,e.y);
    runFor(g,.35);assert.equal(g.score,0);
  });

  test(c.name+' • last-instant shot, stale projectile and consequence-free flybys',()=>{
    const {game:g,log:l}=rig(id), e=isolate(g);
    // Recreate the last fraction of a frame before a foreground pass.
    // Isolate arrival from projection. Even if the lane timer expires while
    // an already committed shot is flying, it belongs to this target life.
    e.p=.999999;
    const q=tap(g,e.x,e.y);g.step(q.travel+.001);
    assert.equal(l.fly.length,0);assert.equal(g.score,1);
    assert.equal(e.life,1);assert(e.dead>0);
    const next=rig(id), t=isolate(next.game);
    const stale=tap(next.game,t.x,t.y);
    next.game.spawn(t,.1);
    next.game.step(stale.travel+.001);
    assert.equal(next.game.score,0);assert.equal(next.log.miss.length,1);
    assert(!t.dead&&!t.pending);
    const untouched=rig(id), pass=untouched.game;
    pass.score=19;
    const original=pass.enemies.filter(o=>o.active);
    runFor(pass,c.seconds*3.5,1/30);
    assert(original.every(o=>o.life>=4&&o.active&&!o.pending&&!o.dead));
    assert.equal(pass.score,19);assert.equal(untouched.log.hit.length,0);
    assert.equal(untouched.log.fly.length,original.reduce((n,o)=>n+o.life-1,0));
    assert(untouched.log.fly.every(o=>o.p>=1));
  });

  test(c.name+' • spawn spacing, depth growth and faster refill of cleared lanes',()=>{
    const {game:g}=rig(id), live=g.enemies.filter(e=>e.active);
    assert.equal(live.length,c.kinds.length);
    assert.equal(new Set(live.map(e=>e.p)).size,live.length);
    for(const e of live){
      assert(e.duration>.75*c.seconds&&e.duration<1.2*c.seconds);
      let last=0;
      for(let n=0;n<=20;n++){
        const p=n/20,s={...e,p};pose(s,id,p*s.duration);
        assert([s.x,s.y,s.w,s.h,s.z,s.yaw,s.pitch,s.roll].every(Number.isFinite));
        assert(s.z>last&&s.w>0&&s.h>0);last=s.z;
      }
    }
    for(const o of live)o.p=.2;
    const e=live[0];g.respawn(e);
    const full=e.p;
    for(const o of live)o.dead=.1;
    g.respawn(e);
    assert(full>=0&&full<.1&&e.p>full+.05&&e.p<.2);
    assert.equal(e.life,3);assert(!e.dead&&!e.pending);
  });

  test(c.name+' • continuous fire cadence, tap cooldown, misses and release',()=>{
    for(const fps of [30,60,120]){
      const {game:g,log:l}=rig(id,()=>false);
      g.point(-40,H+20);
      assert(g.aim.x>=0&&g.aim.y<=H);
      const interval=c.fireRateMs/1000;
      g.trigger(true);
      assert.equal(l.fire.length,1,'First shot should be immediate');
      g.trigger(false);g.trigger(true);
      assert.equal(l.fire.length,1,'Rapid retrigger bypassed cooldown');
      const seconds=interval*59.5;
      runFor(g,seconds,1/fps);
      g.trigger(false);
      assert.equal(l.fire.length,60,`${fps} Hz sustained rate`);
      l.fire.forEach((shot,i)=>{
        assert.equal(shot.serial,i+1);
        const lag=shot.clock-i*interval;
        assert(lag>=-1e-8&&lag<=1/fps+1e-8,`Cadence drift ${lag} after shot ${i}`);
      });
      runFor(g,1,1/fps);
      assert.equal(l.fire.length,60);assert.equal(l.miss.length,60);
      assert.equal(g.score,0);assert.equal(l.hit.length,0);
      assert(g.shots.every(o=>!o.active));
    }
  });
}

test('Air • projected fin and stabilizers count without enlarging the space under the wings',()=>{
  // Reference points come from the fin and tail geometry in air.js. Project
  // with the actual model rotation order independently of the hit formula.
  const T=require('../vendor/three.min.js');
  const {game:g}=rig(1);
  for(const kind of ['bf','fw']){
    const plane=g.enemies.find(o=>o.kind===kind);
    for(const e of g.enemies)e.active=e===plane;
    const fin=kind==='bf'?[0,.161,-.469]:[0,.155,-.393];
    const aft=kind==='bf'?-.461:-.395;
    for(const yaw of [-.47,.12,.51])for(const roll of [-.68,.33]){
      Object.assign(plane,{yaw,pitch:.29,roll,x:W/2,y:H/2});
      const orientation=new T.Euler(plane.pitch,yaw,roll,'ZXY');
      for(const p of [fin,[.19,.022,aft],[-.19,.022,aft]]){
        const pt=new T.Vector3(...p).applyEuler(orientation).multiplyScalar(plane.z);
        assert.equal(g.target(plane.x+pt.x,plane.y-pt.y),plane,`${kind} tail, yaw ${yaw} roll ${roll}`);
      }
      const below=.27*plane.z;
      assert.equal(g.target(plane.x+below*Math.sin(roll),plane.y+below*Math.cos(roll)),null);
    }
  }
});

test('Land • deep ram roof and protruding beam both count in the approach',()=>{
  const {game:g}=rig(0);
  const ram=g.enemies.find(e=>e.kind==='ram');
  for(const o of g.enemies)o.active=o===ram;
  for(const p of [.4,.7,.9]){
    ram.p=p;pose(ram,0,4);
    assert.equal(g.target(ram.x-.74*ram.z,ram.y),ram);
    assert.equal(g.target(ram.x,ram.y-.65*ram.z),ram);
    assert.equal(g.target(ram.x-ram.z,ram.y),null);
  }
});

test('A moving target can cross a previously empty firing line before impact',()=>{
  const {game:g,log:l}=rig(0),e=isolate(g);
  const {x,y}=e;
  e.x=x+600;
  const shot=tap(g,x,y);
  assert.equal(shot.enemy,null);
  // The lane solver restores the oncoming target to its normal pose.
  runFor(g,shot.travel+.001);
  assert.equal(l.hit.length,1);assert.equal(l.miss.length,0);
  assert(e.dead>0);assert.equal(g.score,1);
});

test('Close hits briefly arrest world motion, distant hits do not',()=>{
  for(const near of [false,true]){
    const {game:g}=rig(0),e=g.enemies.find(o=>o.active&&(near?o.p>.7:o.p<.4));
    const other=g.enemies.find(o=>o.active&&o!==e);
    const shot=tap(g,e.x,e.y);assert.equal(shot.enemy,e);
    runFor(g,shot.travel+.001);assert.equal(g.score,1);
    const before=other.p,elapsed=g.hitStop;
    if(near){
      assert(elapsed>0&&elapsed<.1);
      g.step(elapsed*.5);
      close(other.p,before);
      g.step(elapsed*.5+.01);
    } else {
      assert.equal(elapsed,0);g.step(.01);
    }
    close(other.p,before+.01/other.duration);
    assert.equal(g.hitStop,0);
  }
});

test('Trajectory timing depends on distance for bolts and tracers, quad plasma is synchronous',()=>{
  for(const c of configs){
    const {game:g,log:l}=rig(c.postId,()=>false);
    const origin=c.emitters[0];
    const near=tap(g,origin.x*W,origin.y*H).travel;
    runFor(g,.5);
    const far=tap(g,origin.x>.5?6:W-6,origin.y>.5?6:H-6).travel;
    if(c.postId===3)close(near,far);else assert(far>near);
    runFor(g,.5);
    assert.equal(l.fire.length,2);assert.equal(l.miss.length,2);
  }
});

test('Sea • acquire, track with hysteresis, release and reacquire',()=>{
  const {game:g}=rig(2), e=isolate(g);
  Object.assign(e,{x:700,y:440,w:100,h:35,roll:0});
  g.point(835,440);assert.equal(g.lock,null);
  g.point(815,440);assert.equal(g.lock,e);assert.equal(g.aim.x,700);
  g.point(835,440);assert.equal(g.lock,e,'Short excursions retain the lock');
  e.x+=13;e.y+=4;g.track();assert.equal(g.aim.x,e.x);assert.equal(g.aim.y,e.y);
  g.point(900,440);assert.equal(g.lock,null);assert.equal(g.aim.x,900);
  g.point(e.x,e.y);assert.equal(g.lock,e);
  g.trigger(true);g.trigger(false);g.track();
  assert.equal(g.lock,null,'Stop tracking a committed target');
});

test('Sea • bezel never pulls the sight off-screen or blocks a visible hull hit',()=>{
  const inside=(x,y)=>x>=181&&x<=1490&&y>=104&&y<=838;
  const {game:g}=rig(2,inside), e=isolate(g);
  Object.assign(e,{x:213,y:419,w:95,h:40,roll:0});
  g.point(218,420);assert.equal(g.lock,e);
  e.x=157;g.track();
  assert(inside(g.aim.x,g.aim.y),'Retained lock inside bezel');
  g.point(650,420);g.point(218,420);
  assert(inside(g.aim.x,g.aim.y),'Fresh lock inside bezel');
  assert.equal(g.target(g.aim.x,g.aim.y),e);
  assert.equal(tap(g,218,420).enemy,e);
});

test('Switch and reset • accumulated score survives, stale inputs and flights cannot follow',()=>{
  const {game:g,log:l}=rig(0);
  for(const id of [0,1,2,3,0,2,1,3]){
    const carry=g.score;
    g.start(id);
    assert.equal(g.score,carry);assert(!g.held&&g.fireClock===0);
    assert.equal(g.clock,0);assert.equal(g.hitPulse,0);assert.equal(g.trauma,0);
    assert(g.shots.every(s=>!s.active));
    assert(g.enemies.every(e=>!e.active||(!e.pending&&!e.dead&&e.life===1)));
    runFor(g,.35);assert.equal(g.score,carry);
    const e=isolate(g);tap(g,e.x,e.y);
    runFor(g,.5);assert.equal(g.score,carry+1);
    g.point(25,25);g.trigger(true);
    assert(g.held&&g.shots.some(q=>q.active));
  }
  assert.equal(g.score,8);assert.equal(l.hit.length,8);
  g.trigger(false);
  g.score=0; // The counter control owns this assignment, not a new game.
  runFor(g,.5);assert.equal(g.score,0);
  g.start(1);const t=isolate(g);tap(g,t.x,t.y);
  runFor(g,.4);assert.equal(g.score,1);
});

test('Mixed frame intervals • finite state, unique takedowns and bounded pools over 20 simulated minutes',()=>{
  for(const c of configs){
    const {game:g,log:l}=rig(c.postId,(x,y)=>x>0&&y>0&&x<W&&y<H);
    const shots=[...g.shots],enemies=[...g.enemies];
    const dt=[1/144,1/60,1/30,1/90,1/24,.062,.118,.25,.8];
    let peak=0;
    g.trigger(true);
    for(let frame=0;g.clock<300;frame++){
      const t=g.enemies.find(e=>e.active&&!e.dead&&!e.pending&&e.x>5&&e.y>5&&e.x<W-5&&e.y<H-5);
      if(t&&frame%13<9)g.point(t.x,t.y);
      else g.point(10+9*Math.sin(g.clock),20);
      const prev=l.fire.length;
      g.step(dt[frame%71===0?5+(frame/71)%4:frame%5]);
      assert(l.fire.length-prev<=3,'Long frame caused an unbounded catch-up burst');
      assert.equal(g.score,l.hit.length);
      assert(g.trauma>=0&&g.trauma<=1&&g.hitStop>=0);
      assert([g.clock,g.fireClock,g.aim.x,g.aim.y].every(Number.isFinite));
      assert.equal(g.shots.length,shots.length);assert.equal(g.enemies.length,enemies.length);
      let active=0;
      for(let i=0;i<shots.length;i++) {
        const q=g.shots[i];assert.equal(q,shots[i]);
        if(!q.active)continue;
        active++;assert([q.x,q.y,q.tx,q.ty,q.age,q.travel].every(Number.isFinite));
        assert(q.age>=0&&q.age<.4);
      }
      peak=Math.max(peak,active);
      for(let i=0;i<enemies.length;i++){
        const e=g.enemies[i];assert.equal(e,enemies[i]);
        if(!e.active)continue;
        assert([e.x,e.y,e.z,e.p,e.dead,e.duration].every(Number.isFinite));
        if(e.pending)assert(shots.some(q=>q.active&&!q.struck&&q.enemy===e&&q.life===e.life));
      }
    }
    g.trigger(false);runFor(g,1.5);
    assert(peak>0&&peak<shots.length);
    assert(shots.every(q=>!q.active));
    assert(enemies.every(e=>!e.active||(!e.pending&&!e.dead)));
    assert(l.hit.length>50&&l.miss.length>50);
    assert.equal(l.fire.length,l.hit.length+l.miss.length,'Each shot resolves once');
    assert.equal(new Set(l.hit.map(e=>e.lane+'-'+e.life)).size,l.hit.length);
    console.log(' ',c.name,'shots',l.fire.length,'hits',l.hit.length,'peak active',peak+'/'+shots.length);
  }
});

let failures=0;
for(const t of tests){
  try{t.run();console.log('PASS',t.name)}
  catch(err){failures++;console.error('FAIL',t.name,err.stack)}
}
console.log(tests.length-failures+'/'+tests.length,'simulation checks passed');
if(failures)process.exitCode=1;
