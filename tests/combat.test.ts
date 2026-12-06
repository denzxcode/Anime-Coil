import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Arena, CHARACTERS, STEP, BASE_SPEED, RADIUS, KI_CHARGE, KI_RANGE, KI_SPEED, KI_RADIUS, KI_IMPULSE, KI_IMPULSE_DURATION, type CharacterId, type Serpent } from '../src/simulation.ts';
const input = { angle: 0, ability: false, boost: false };
function arena(id: CharacterId = 'nova') {
  const a = new Arena(id, () => .5, 0, 0);
  a.ai = s => ({ ...input, angle: s.angle });
  return a;
}
function rival(a: Arena, x: number, z: number, id = 1) {
  const s = a.createSnake(id, 'Test rival', 'cloud', {x, z}, Math.PI / 2);
  a.snakes.push(s);
  return s;
}
function bolt(a: Arena, x: number, z: number, direction = 0, ownerId = 0, remaining = KI_RANGE) {
  a.projectiles.push({id: a.projectiles.length, ownerId, x, z, previous: {x,z}, direction, radius: KI_RADIUS, remaining});
}
const advance = (a: Arena, count: number) => { for (let i=0;i<count;i++) a.step(STEP, input); };

test('display names change without changing stable IDs or equal base speeds', () => {
  assert.deepEqual(CHARACTERS.map(c=>[c.id,c.name,c.power]), [
    ['ember','Kitsu','Fox Rush'],['nova','Kairo','Ki Cannon'],['cloud','Pomu','Elastic Twist'],['eclipse','Shiro','Infinity Veil'],
  ]);
  for (const c of CHARACTERS) { const a=arena(c.id); a.step(STEP,input); assert.equal(a.player.x, BASE_SPEED*STEP); }
});
test('Ki Cannon charges once, locks aim, launches from the moving head, and starts a ten second cooldown', () => {
  const a=arena(); a.step(0,{...input,ability:true});
  assert.equal(a.player.charge?.remaining, KI_CHARGE);
  assert.equal(a.player.cooldown,10);
  assert.equal(a.activate(a.player),false);
  for(let i=0;i<17;i++) a.step(STEP,{...input,angle:Math.PI/2});
  assert.equal(a.projectiles.length,0);
  const headX=a.player.x;
  a.step(STEP,{...input,angle:Math.PI/2});
  assert.equal(a.projectiles.length,1);
  assert.equal(a.projectiles[0].direction,0);
  assert.ok(a.projectiles[0].x>headX);
  assert.equal(a.player.charge,undefined);
  assert.equal(a.events.filter(e=>e.type==='ki-launch').length,1);
  assert.equal(a.player.boosting,false);
});
test('Cannon range, speed and radius are fixed for small and large casters; self is excluded', () => {
  for(const mass of [18,1000]) {
    const a=arena(); a.player.mass=mass; bolt(a,0,0);
    a.step(.1,input);
    assert.ok(Math.abs(a.projectiles[0].x-KI_SPEED*.1)<1e-8);
    assert.ok(Math.abs(a.projectiles[0].remaining-(KI_RANGE-KI_SPEED*.1))<1e-8);
    assert.equal(a.projectiles[0].radius,KI_RADIUS);
    advance(a,31);
    assert.equal(a.projectiles.length,0);
    assert.equal(a.player.alive,true);
    assert.equal(a.player.knockback,undefined);
  }
});
test('a cannon hit knocks back once without direct damage, shedding or a kill', () => {
  const a=arena(), target=rival(a,10,0);
  bolt(a,9.3,0); a.step(0,input);
  assert.equal(target.alive,true);
  assert.equal(target.mass,18);
  assert.equal(a.food.length,0);
  assert.equal(a.player.kills,0);
  assert.equal(a.projectiles.length,0);
  assert.equal(target.knockback?.x,KI_IMPULSE);
  assert.equal(a.events.filter(e=>e.type==='ki-impact').length,1);
  const x=target.x;
  advance(a,24);
  assert.ok(Math.abs(target.x-x-4)<1e-7);
  assert.equal(target.knockback,undefined);
  assert.equal(a.events.filter(e=>e.type==='ki-impact').length,0);
});
test('swept shots hit a coil between endpoints and stop at the nearest rival', () => {
  const a=arena(), far=rival(a,15,8,2), near=rival(a,8,8,1);
  // Both heads are away from the shot, but their trails cross its path.
  bolt(a,3,0); a.step(.2,input);
  assert.ok(near.knockback);
  assert.equal(far.knockback,undefined);
  assert.equal(a.projectiles.length,0);
});
test('equal contact distances resolve by stable snake ID, not array order', () => {
  const a=arena(), high=rival(a,10,2,9), low=rival(a,10,-2,3);
  // Keep the target snakes separated from one another, equidistant from the shot.
  high.body=high.body.map((_,i)=>({x:10+i*.72,z:2})); high.angle=Math.PI;
  low.body=low.body.map((_,i)=>({x:10+i*.72,z:-2})); low.angle=Math.PI;
  high.mass=low.mass=100;
  bolt(a,8,0); a.step(.05,input);
  assert.equal(a.events.find(e=>e.type==='ki-impact')?.targetId,3);
});
test('a later impulse replaces rather than adds to existing knockback', () => {
  const a=arena(), target=rival(a,10,0);
  target.knockback={x:20,z:0,remaining:.2};
  bolt(a,10,-.7,Math.PI/2); a.step(0,input);
  assert.ok(Math.abs(target.knockback!.x)<1e-8);
  assert.equal(target.knockback!.z,20);
  assert.equal(target.knockback!.remaining,.4);
});
test('knockback uses ordinary boundary deaths and cannot tunnel through a rival coil', () => {
  const a=arena(), target=rival(a,RADIUS-1.2,0);
  target.knockback={x:20,z:0,remaining:.4};
  a.step(.1,input);
  assert.equal(target.alive,false);
  assert.equal(a.player.kills,0);
  assert.ok(a.food.length>0);
  const b=arena(), shoved=rival(b,8,0), wall=rival(b,10,8,2);
  shoved.knockback={x:20,z:0,remaining:.4};
  b.step(.3,input);
  assert.equal(shoved.alive,false);
  assert.equal(b.events.filter(e=>e.type==='death'&&e.id===shoved.id).length,1);
  assert.equal(wall.alive,true);
});
test('normal head and boundary collisions still kill Kairo during charge', () => {
  const a=arena(); rival(a,1,0); a.step(0,{...input,ability:true});
  assert.equal(a.player.alive,false); assert.equal(a.player.charge,undefined);
  const b=arena(); b.player.x=RADIUS-1; b.step(STEP,{...input,ability:true});
  assert.equal(b.player.alive,false); assert.equal(b.player.charge,undefined);
});
test('pause preserves charges, shots and impulses; fresh arenas and ultimates clear them', () => {
  const a=arena(); a.activate(a.player); bolt(a,40,30);
  a.player.knockback={x:20,z:0,remaining:.4}; a.state='paused';
  const before=JSON.stringify([a.player,a.projectiles]);
  a.step(1,{...input,ability:true}); assert.equal(JSON.stringify([a.player,a.projectiles]),before);
  assert.equal(a.activate(a.player),false);
  a.state='playing'; assert.equal(a.activateNuke(a.player),true);
  assert.equal(a.player.charge,undefined); assert.equal(a.player.knockback,undefined); assert.equal(a.projectiles.length,0);
  const fresh=arena(); assert.equal(fresh.projectiles.length,0); assert.equal(fresh.player.cooldown,0); assert.equal(fresh.player.charge,undefined);
});
test('already launched shots survive a bot caster death but unfinished charges do not', () => {
  const a=arena('ember'), caster=rival(a,RADIUS-1,0);
  caster.character='nova'; caster.angle=0; a.activate(caster);
  bolt(a,40,20,0,caster.id);
  a.step(STEP,input);
  assert.equal(caster.alive,false); assert.equal(caster.charge,undefined);
  assert.equal(a.projectiles.length,1);
});
test('Kairo bots target a forward rival rather than nearby food', () => {
  const a=new Arena('ember',()=>.5,0,0);
  const caster=rival(a,0,20); caster.character='nova'; caster.angle=0; caster.botClock=10;
  rival(a,12,20,2); a.reindex();
  assert.equal(a.ai(caster,STEP).ability,true);
  caster.angle=Math.PI; assert.equal(a.ai(caster,STEP).ability,false);
  caster.angle=0; caster.cooldown=1; assert.equal(a.ai(caster,STEP).ability,false);
  caster.cooldown=0; a.step(STEP,input); assert.ok(caster.charge);
});
test('Pomu doubles steering for three seconds with no automatic boost or free mass', () => {
  const a=arena('cloud'), b=arena('ember');
  a.step(STEP,{...input,ability:true,angle:Math.PI/2});
  b.step(STEP,{...input,angle:Math.PI/2});
  assert.ok(Math.abs(a.player.angle-b.player.angle*2)<1e-8);
  assert.equal(a.player.boosting,false); assert.equal(a.player.active,3);
  a.player.mass=30; a.step(STEP,{...input,boost:true}); assert.ok(a.player.mass<30);
  advance(a,181); assert.equal(a.player.active,0);
});
test('Shiro slow is exactly 40%, does not stack, and leaves impulses and steering intact', () => {
  const a=arena('eclipse'), target=rival(a,8,8);
  target.angle=0; a.activate(a.player);
  target.knockback={x:20,z:0,remaining:KI_IMPULSE_DURATION};
  a.step(STEP,input);
  const expected=BASE_SPEED*.6*STEP+20*(STEP-STEP*STEP/(2*.4));
  assert.ok(Math.abs(target.x-8-expected)<1e-8);
  assert.equal(target.frozen,false); assert.equal(a.player.cooldown,12-STEP);
});
test('Cannon expires at the boundary before reaching anything outside', () => {
  const a=arena(); bolt(a,RADIUS-1,0); a.step(.1,input); assert.equal(a.projectiles.length,0);
});

test('combat feel metadata scales hitstop, intensity, and knockback across Ki impact, wall-slam, KOs, and ult blast', () => {
  // Point-blank Ki Cannon impact emits tuned hitstop, stagger, and feel fields
  const a = new Arena('nova', () => 0.5, 0, 20);
  a.ai = (s) => ({ ...input, angle: s.angle });
  const victim = rival(a, 5, 0, 1);
  victim.angle = 0;
  bolt(a, 2.5, 0, 0, 0, KI_RANGE);
  a.step(0.1, input);
  const impact = a.events.find((e) => e.type === 'ki-impact');
  assert.ok(impact, 'ki-impact event emitted');
  assert.ok((impact.hitstop ?? 0) >= 0.045 && (impact.hitstop ?? 0) <= 0.065);
  assert.ok((impact.intensity ?? 0) >= 0.75);
  assert.ok((impact.knockbackStrength ?? 0) >= 0.85);
  assert.equal(impact.tag, 'ki-point-blank');
  assert.ok((a.fighterCombatState(victim.id)?.stagger ?? 0) > 0.4, 'Ki impact inflicts steering stagger');

  // Ki Cannon wall-slam credits player KO, drops bonus disruption orbs, and emits heavy hitstop
  const wallArena = new Arena('nova', () => 0.5, 0, 10);
  wallArena.ai = (s) => ({ ...input, angle: s.angle });
  const edgeRival = rival(wallArena, RADIUS - 2.2, 0, 1);
  edgeRival.angle = Math.PI / 2;
  bolt(wallArena, RADIUS - 3.6, 0, 0, 0, KI_RANGE);
  const foodBefore = wallArena.food.length;
  wallArena.step(0.15, input);
  assert.equal(edgeRival.alive, false);
  assert.equal(wallArena.player.kills, 1, 'Ki Cannon wall-slam credits player');
  assert.ok(wallArena.food.length > foodBefore + 4, 'wall-slam spawns bonus disruption orbs');
  const slam = wallArena.events.find((e) => e.type === 'player-elimination');
  assert.equal(slam?.tag, 'wall-slam');
  assert.equal(slam?.killerId, 0);
  assert.ok((slam?.hitstop ?? 0) >= 0.08 && (slam?.hitstop ?? 0) <= 0.095);
  assert.ok((slam?.intensity ?? 0) >= 0.9);

  // Ultimate blast carries 0.11s hitstop and full intensity
  const ultArena = new Arena('ember', () => 0.5, 1, 0);
  assert.equal(ultArena.activateNuke(ultArena.player), true);
  ultArena.step(3.4, input);
  const blast = ultArena.events.find((e) => e.type === 'blast');
  assert.equal(blast?.hitstop, 0.11);
  assert.equal(blast?.intensity, 1.0);
  assert.equal(blast?.tag, 'ultimate-blast');
});

test('Fox Rush applies snappy opening dash impulse and widens aggressive graze-cut window', () => {
  const burst = arena('ember');
  burst.activate(burst.player);
  let burstDist = 0;
  for (let i = 0; i < 12; i++) {
    const prevX = burst.player.x;
    burst.step(STEP, input);
    if (i >= 2) burstDist += burst.player.x - prevX;
  }

  const cruise = arena('ember');
  cruise.activate(cruise.player);
  cruise.player.active = 1.5; // Mid-rush cruise past the opening surge
  let cruiseDist = 0;
  for (let i = 0; i < 10; i++) {
    const prevX = cruise.player.x;
    cruise.step(STEP, input);
    cruiseDist += cruise.player.x - prevX;
  }
  assert.ok(burstDist > cruiseDist * 1.15, 'Fox Rush opening surge accelerates faster than mid-rush cruise');

  // Widened graze window triggers at 3.5 units (outside normal ~3.09 graze radius, inside Fox Rush ~3.89)
  const rushGraze = new Arena('ember', () => 0.5, 1, 0, 'endless');
  rushGraze.ai = (s) => ({ ...input, angle: s.angle });
  rushGraze.elapsed = 1.0;
  const bot = rushGraze.snakes[1];
  bot.x = 3.0; bot.z = 3.5; bot.angle = 0;
  bot.body.forEach((p, i) => { p.x = bot.x - i * 0.72; p.z = 3.5; });
  rushGraze.reindex();
  rushGraze.activate(rushGraze.player);
  rushGraze.step(STEP, input);
  const graze = rushGraze.events.find((e) => e.type === 'graze');
  assert.ok(graze, 'Fox Rush widened graze window should catch aggressive cut-off pass');
  assert.equal(graze?.tag, 'fox-graze');
});

test('Elastic Twist sharp snap turns trigger whip-shockwave orb snatch and rival recoil pulse', () => {
  const a = new Arena('cloud', () => 0.5, 0, 0, 'endless');
  a.ai = (s) => ({ ...input, angle: s.angle });
  a.elapsed = 1.0;
  const nearRival = rival(a, 3.2, 3.2, 1);
  nearRival.angle = 0;
  a.spawnFood({ x: 0, z: 5.5 }, 1, 2, 'natural');
  const orb = a.food[0];
  a.reindex();
  a.activate(a.player);
  const orbDistBefore = Math.hypot(orb.x - a.player.x, orb.z - a.player.z);
  let whipEvent: ReturnType<typeof a.events.find>;
  for (let i = 0; i < 14; i++) {
    a.step(STEP, { angle: a.player.angle + 1.4, boost: false, ability: false });
    whipEvent ??= a.events.find((e) => e.type === 'graze' && e.tag === 'whip-snap');
  }
  assert.ok(whipEvent, 'Tight Elastic Twist turn should emit whip-snap graze hit-confirm');
  assert.ok((whipEvent?.hitstop ?? 0) >= 0.045);
  assert.ok(nearRival.knockback || (a.fighterCombatState(nearRival.id)?.stagger ?? 0) > 0, 'Whip pulse recoils nearby rival');
  const orbDistAfter = Math.hypot(orb.x - a.player.x, orb.z - a.player.z);
  assert.ok(a.food.length === 0 || orbDistAfter < orbDistBefore, 'Whip pulse snatches nearby orbs inward');
});

test('Infinity Veil suppresses normal rival boost, applies entry disorientation recoil, and siphons across full radius', () => {
  const a = new Arena('eclipse', () => 0.5, 0, 0, 'endless');
  const runner = rival(a, 8, 8, 1);
  runner.mass = 40;
  runner.angle = 0;
  a.ai = () => ({ angle: Math.PI / 2, boost: true, ability: false });
  a.spawnFood({ x: 11.4, z: 0 }, 1, 3, 'natural');
  const outerOrb = a.food[0];
  a.reindex();
  a.activate(a.player);
  a.step(STEP, input);
  assert.equal(runner.slowed, true);
  assert.equal(runner.boosting, false, 'Infinity Veil suppresses normal rival boost');
  assert.ok((a.fighterCombatState(runner.id)?.veilRecoil ?? 0) > 0, 'Veil entry applies disorientation recoil');
  assert.ok((a.fighterCombatState(runner.id)?.stagger ?? 0) > 0, 'Veil entry damps rival steering');
  assert.ok(outerOrb.x < 11.4, 'Infinity Veil siphons orbs across full VEIL_RADIUS');
});

test('bots react defensively when staggered by Ki Cannon or trapped in Infinity Veil', () => {
  const a = new Arena('nova', () => 0.5, 1, 0, 'endless');
  const bot = a.snakes[1];
  bot.mass = 45;
  bot.x = 6; bot.z = 0; bot.angle = 0; bot.botClock = 0;
  bolt(a, 4.5, 0, 0, 0, KI_RANGE);
  a.step(STEP, input);
  const aiAfterHit = a.ai(bot, STEP);
  assert.equal(aiAfterHit.boost, false, 'Staggered bot aborts offensive boost');

  const veilArena = new Arena('eclipse', () => 0.5, 1, 0, 'endless');
  const trapped = veilArena.snakes[1];
  trapped.mass = 45;
  trapped.x = 0; trapped.z = 7; trapped.angle = 0; trapped.botClock = 0;
  veilArena.activate(veilArena.player);
  veilArena.step(STEP, input);
  const aiInVeil = veilArena.ai(trapped, STEP);
  assert.equal(aiInVeil.boost, false, 'Bot inside Infinity Veil drops boost intent');
});
