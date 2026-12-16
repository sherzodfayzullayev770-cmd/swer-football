import test from 'node:test';
import assert from 'node:assert/strict';
import { Match, FIELD, DIFFICULTIES } from '../src/sim.js';
import { TEAMS } from '../src/teams.js';

const DT = 1 / 60;
// Takrorlanadigan psevdo-tasodifiy generator (testlar barqaror bo'lishi uchun)
function makeRng(seed = 20261216) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const HOME = TEAMS[0];
const AWAY = TEAMS[1];

function newMatch(opts = {}) {
  return new Match({ homeTeam: HOME, awayTeam: AWAY, difficulty: 'normal', halfDuration: 90, rng: makeRng(), ...opts });
}

function run(sim, seconds, onStep) {
  const n = Math.round(seconds / DT);
  for (let i = 0; i < n; i++) {
    if (onStep) onStep(i);
    sim.step(DT);
  }
}

function clearInput(sim) {
  Object.assign(sim.input, { ax: 0, az: 0, sprint: false, shootDown: false, passPressed: false, tacklePressed: false });
}

test('boshlanish: 6 ga 6, foydalanuvchi hujumchisi, markazdan o`yin', () => {
  const sim = newMatch();
  assert.equal(sim.players.length, 12);
  assert.equal(sim.teamPlayers(0).length, 6);
  assert.equal(sim.teamPlayers(1).length, 6);
  assert.equal(sim.teamPlayers(0).filter((p) => p.isGK).length, 1);
  assert.equal(sim.teamPlayers(1).filter((p) => p.isGK).length, 1);
  assert.equal(sim.ball.owner.team, 0);
  assert.equal(sim.activeUser, sim.ball.owner);
  assert.equal(sim.activeUser.role, 'FWD');
  assert.deepEqual(sim.score, [0, 0]);
  assert.equal(sim.timeLeft, 90);
  assert.equal(sim.half, 1);
  assert.equal(sim.state, 'playing');
  assert.ok(Math.abs(sim.ball.x) < 0.2);
});

test('harakat: joystick bilan o`ngga va sprint bilan tezroq', () => {
  const sim = newMatch();
  const p = sim.activeUser;
  const x0 = p.x;
  sim.input.ax = 1;
  run(sim, 0.6);
  const normalDx = p.x - x0;
  assert.ok(normalDx > 2.5, `normal dx=${normalDx}`);
  assert.ok(p.vx > 5);

  const sim2 = newMatch();
  const p2 = sim2.activeUser;
  const x1 = p2.x;
  sim2.input.ax = 1;
  sim2.input.sprint = true;
  run(sim2, 0.6);
  const sprintDx = p2.x - x1;
  assert.ok(sprintDx > normalDx + 0.8, `sprint ${sprintDx} vs normal ${normalDx}`);
  assert.ok(p2.vx > 8.5);
});

test('pas: to`p jamoadoshga uchadi va u avtomatik qabul qiladi', () => {
  const sim = newMatch();
  const user = sim.ball.owner;
  const mate = sim.players.find((p) => p.team === 0 && p.index === 5);
  const events = [];
  // Maydonni tozalab, aniq pas holatini yaratamiz
  for (const p of sim.players) {
    if (p.team === 1 && !p.isGK) { p.x = -28; p.z = -14 + p.index * 5; }
    if (p.team === 0 && p !== user && p !== mate && !p.isGK) { p.x = -12; p.z = p.index % 2 ? -14 : 14; }
  }
  mate.x = 9; mate.z = 1; mate.vx = 0; mate.vz = 0;
  user.x = 0; user.z = 0; user.vx = 0; user.vz = 0; user.dirX = 1; user.dirZ = 0;
  sim.ball.x = 0.8; sim.ball.z = 0;
  sim.input.ax = 1; sim.input.az = 0;
  sim.input.passPressed = true;
  sim.step(DT);
  events.push(...sim.drainEvents());
  assert.equal(sim.ball.owner, null, 'pasdan keyin to`p erkin');
  assert.ok(sim.ball.vx > 10, `pas tezligi vx=${sim.ball.vx}`);
  assert.ok(sim.ball.vz > 0, 'pas jamoadosh tomon og`adi');
  assert.ok(events.some((e) => e.type === 'pass'));

  let received = null;
  for (let i = 0; i < 180 && !received; i++) {
    // foydalanuvchi qabul qiluvchi tomon yo`naltiradi
    const a = sim.activeUser;
    const b = sim.ball;
    const dx = b.x - a.x, dz = b.z - a.z;
    const l = Math.hypot(dx, dz) || 1;
    sim.input.ax = dx / l; sim.input.az = dz / l;
    sim.step(DT);
    if (sim.ball.owner && sim.ball.owner.team === 0 && sim.ball.owner !== user) received = sim.ball.owner;
  }
  assert.ok(received, 'jamoadosh to`pni qabul qilishi kerak');
  assert.equal(received, mate);
  assert.equal(sim.activeUser, mate, 'boshqaruv qabul qiluvchiga o`tadi');
  assert.ok(Math.abs(sim.ball.vx) < 1, 'qabuldan keyin to`p o`yinchida');
});

test('zarba: kuch yig`ish, qo`yib yuborish va gol, hisob yangilanadi, markazdan davom etadi', () => {
  const sim = newMatch();
  const user = sim.activeUser;
  // Foydalanuvchini raqib darvozasi oldiga qo`yamiz
  user.x = 24; user.z = 0; user.vx = 0; user.vz = 0; user.dirX = 1; user.dirZ = 0;
  sim.ball.owner = user; sim.ball.x = 24.8; sim.ball.z = 0; sim.ball.y = FIELD.ballRadius;
  // Raqib darvozabonini vaqtincha uzoqlashtiramiz (test uchun)
  const gk = sim.players.find((p) => p.team === 1 && p.isGK);
  gk.x = -22; gk.z = 0;
  sim.input.ax = 1;
  sim.input.shootDown = true;
  run(sim, 0.5);
  assert.ok(sim.userCharge > 0.5, 'kuch yig`ilmoqda');
  assert.equal(sim.ball.owner, user, 'zarba hali berilmadi');
  sim.input.ax = 0;
  sim.input.shootDown = false;
  sim.step(DT);
  const ev1 = sim.drainEvents();
  assert.ok(ev1.some((e) => e.type === 'shot'));
  assert.equal(sim.ball.owner, null);
  assert.ok(sim.ball.vx > 24, 'zarba kuchli');
  assert.equal(sim.userCharge, 0);

  let goalEvent = null;
  for (let i = 0; i < 120 && !goalEvent; i++) {
    sim.step(DT);
    goalEvent = sim.drainEvents().find((e) => e.type === 'goal');
  }
  assert.ok(goalEvent, 'gol ro`yxatga olindi');
  assert.equal(goalEvent.team, 0);
  assert.equal(goalEvent.scorer, 'Sherzod');
  assert.deepEqual(sim.score, [1, 0]);
  assert.equal(sim.state, 'goal');

  for (let i = 0; i < 220 && sim.state === 'goal'; i++) sim.step(DT);
  assert.equal(sim.state, 'playing', 'goldan keyin o`yin davom etadi');
  assert.ok(sim.ball.owner, 'to`p o`yinchida');
  assert.equal(sim.ball.owner.team, 1, 'to`pni raqib markazdan boshlaydi');
  assert.ok(Math.abs(sim.ball.x) < 1.2, 'to`p markazda');
  assert.deepEqual(sim.score, [1, 0]);
  const near = sim.players.find((p) => p.team === 1 && p.index === 4);
  assert.ok(Math.abs(near.x) < 1.5, 'raqib hujumchisi markazda');
});

test('avtomatik egalik: erkin to`pga yaqin o`yinchi uni oladi', () => {
  const sim = newMatch();
  clearInput(sim);
  const p = sim.players.find((q) => q.team === 0 && q.index === 3);
  sim.ball.owner = null;
  sim.ball.x = p.x + 0.4; sim.ball.z = p.z; sim.ball.y = FIELD.ballRadius;
  sim.ball.vx = 0; sim.ball.vz = 0; sim.ball.vy = 0;
  sim.ball.pickupBlock = { id: 999, t: 0.2 };
  for (const q of sim.players) if (q !== p) { q.x = Math.max(-30, Math.min(-20, q.x)); q.z = q.z > 0 ? 18 : -18; }
  sim.step(DT);
  assert.equal(sim.ball.owner, p);
  assert.equal(sim.activeUser, p);
});

test('taym tugashi: 1-taym -> tanaffus -> 2-taym -> yakun va natija', () => {
  const sim = newMatch({ halfDuration: 1 });
  run(sim, 0.9);
  assert.equal(sim.state, 'playing');
  run(sim, 0.2);
  assert.equal(sim.state, 'halftime');
  assert.equal(sim.half, 1);
  assert.equal(sim.timeLeft, 0);
  let ev = sim.drainEvents();
  assert.ok(ev.some((e) => e.type === 'halftime'));

  // Tanaffusda o'yin vaqti o'tmaydi
  const frozen = sim.timeLeft;
  run(sim, 0.5);
  assert.equal(sim.timeLeft, frozen);
  assert.equal(sim.state, 'halftime');

  assert.equal(sim.startSecondHalf(), true);
  assert.equal(sim.half, 2);
  assert.equal(sim.state, 'playing');
  assert.ok(Math.abs(sim.timeLeft - 1) < 1e-9);
  assert.equal(sim.ball.owner.team, 1, 'ikkinchi taymni raqib boshlaydi');

  run(sim, 1.05);
  assert.equal(sim.state, 'fulltime');
  ev = sim.drainEvents();
  assert.ok(ev.some((e) => e.type === 'fulltime' && e.result === 'draw'));

  sim.score = [2, 1];
  assert.equal(sim.getResult(), 'win');
  sim.score = [0, 3];
  assert.equal(sim.getResult(), 'lose');
  sim.score = [2, 2];
  assert.equal(sim.getResult(), 'draw');
});

test('maydon tashqarisi: aut, burchak va darvozadan zarba', () => {
  // Aut (throw-in): oxirgi tegish uy jamoasi -> mehmon jamoa
  let sim = newMatch();
  for (const p of sim.players) { p.x = p.slotX * p.attackDir * 0.3; p.z = p.slotZ * 0.3; }
  Object.assign(sim.ball, { owner: null, x: 0, z: FIELD.halfZ + 0.5, y: FIELD.ballRadius, vx: 0, vy: 0, vz: 8, lastTouchTeam: 0, lastTouchPlayer: sim.players[4] });
  sim.step(DT);
  assert.equal(sim.ball.owner.team, 1, 'aut mehmon jamoaga');
  let ev = sim.drainEvents();
  assert.ok(ev.some((e) => e.type === 'out' && e.kind === 'throw'));
  assert.ok(Math.abs(sim.ball.z) < FIELD.halfZ - 0.2, 'to`p maydon ichida');

  // Burchak: himoyachi (mehmon) oxirgi tegsa -> uy jamoasi burchak oladi
  sim = newMatch();
  for (const p of sim.players) { p.x = p.slotX * p.attackDir * 0.3; p.z = p.slotZ * 0.3; }
  Object.assign(sim.ball, { owner: null, x: FIELD.halfX + 0.5, z: 6, y: FIELD.ballRadius, vx: 6, vy: 0, vz: 1, lastTouchTeam: 1, lastTouchPlayer: sim.players[11] });
  sim.step(DT);
  assert.equal(sim.ball.owner.team, 0, 'burchak uy jamoasiga');
  ev = sim.drainEvents();
  assert.ok(ev.some((e) => e.type === 'out' && e.kind === 'corner'));
  assert.ok(sim.ball.x > FIELD.halfX - 2 && Math.abs(sim.ball.z) > FIELD.halfZ - 2.5, 'to`p burchakda');

  // Darvozadan zarba: hujumchi (uy) oxirgi tegsa -> mehmon darvozaboni
  sim = newMatch();
  for (const p of sim.players) { p.x = p.slotX * p.attackDir * 0.3; p.z = p.slotZ * 0.3; }
  Object.assign(sim.ball, { owner: null, x: FIELD.halfX + 0.5, z: 6, y: FIELD.ballRadius, vx: 6, vy: 0, vz: 1, lastTouchTeam: 0, lastTouchPlayer: sim.players[4] });
  sim.step(DT);
  const gk = sim.ball.owner;
  assert.ok(gk && gk.isGK && gk.team === 1, 'darvozabon to`pni oladi');
  ev = sim.drainEvents();
  assert.ok(ev.some((e) => e.type === 'out' && e.kind === 'goalkick'));
});

test('to`p ustunga urilsa qaytadi', () => {
  const sim = newMatch();
  for (const p of sim.players) { p.x = p.slotX * p.attackDir * 0.3; p.z = p.slotZ * 0.3; }
  const R = FIELD.ballRadius;
  Object.assign(sim.ball, {
    owner: null, x: FIELD.halfX - 0.6, z: FIELD.goalHalfWidth + 0.02, y: R,
    vx: 10, vy: 0, vz: 0, lastTouchTeam: 0, lastTouchPlayer: sim.players[4],
  });
  let hit = false;
  for (let i = 0; i < 12; i++) {
    sim.step(DT);
    if (sim.drainEvents().some((e) => e.type === 'post')) { hit = true; break; }
  }
  assert.ok(hit, 'ustun tovushi/eventi bo`lishi kerak');
  assert.ok(sim.ball.vx < 0, 'to`p orqaga qaytadi');
  assert.deepEqual(sim.score, [0, 0]);
});

test('AI: raqib to`pni oladi, pas beradi va darvozaga hujum qiladi; foydalanuvchi qatnashmasa ham xato yo`q', () => {
  const sim = newMatch({ halfDuration: 40 });
  const types = new Set();
  let maxOppX = 0;
  run(sim, 20, () => {
    for (const e of sim.drainEvents()) types.add(e.type);
    for (const p of sim.players) {
      assert.ok(Number.isFinite(p.x) && Number.isFinite(p.z), 'koordinatalar son');
      assert.ok(Math.abs(p.x) <= FIELD.halfX + 1 && Math.abs(p.z) <= FIELD.halfZ + 1, 'o`yinchi maydonda');
    }
    const opp = sim.ball.owner && sim.ball.owner.team === 1 ? sim.ball.owner : null;
    if (opp) maxOppX = Math.min(maxOppX, opp.x);
  });
  assert.ok(types.has('pass'), 'AI pas beradi');
  assert.ok(maxOppX < -5, 'raqib to`pni chap darvoza tomon olib ketadi');
  assert.ok(sim.difficulty === 'normal');
  assert.ok(DIFFICULTIES.easy.aiSpeed < DIFFICULTIES.hard.aiSpeed);
});

test('darvozabon zarbani to`sadi', () => {
  const sim = newMatch();
  const gk = sim.players.find((p) => p.team === 0 && p.isGK);
  const R = FIELD.ballRadius;
  // To'g'ridan-to'g'ri darvozabonga qarab sekin zarba
  for (const p of sim.players) if (p !== gk && !p.isGK) { p.x = 10; p.z = p.slotZ; }
  Object.assign(sim.ball, { owner: null, x: -29.5, z: 0, y: R, vx: -11, vy: 0, vz: 0, lastTouchTeam: 1, lastTouchPlayer: sim.players[14], pickupBlock: null });
  let saved = false;
  for (let i = 0; i < 60 && !saved; i++) {
    sim.step(DT);
    saved = sim.drainEvents().some((e) => e.type === 'save' || e.type === 'collect');
  }
  assert.ok(saved, 'darvozabon to`pni ushlaydi');
  assert.equal(sim.ball.owner, gk);
  assert.deepEqual(sim.score, [0, 0]);
});

test('raqib zarbasi ham gol bo`lishi mumkin (adolatli o`yin)', () => {
  const sim = newMatch({ difficulty: 'normal' });
  const opp = sim.players.find((p) => p.team === 1 && p.index === 4);
  // Raqibni uy darvozasi oldiga qo`yamiz, darvozabonni chetga
  opp.x = -24; opp.z = 0; opp.dirX = -1; opp.dirZ = 0;
  const gk = sim.players.find((p) => p.team === 0 && p.isGK);
  gk.x = -20; gk.z = -10;
  for (const p of sim.players) if (p.team === 0 && !p.isGK) { p.x = 20; p.z = 14; p.vx = 0; p.vz = 0; }
  for (const p of sim.players) if (p.team === 1 && p !== opp && !p.isGK) { p.x = -5; p.z = 14; }
  Object.assign(sim.ball, { owner: opp, x: -24.8, z: 0, y: FIELD.ballRadius, vx: 0, vy: 0, vz: 0 });
  sim.activeUser = sim.players.find((p) => p.team === 0 && p.index === 3); // uzoqda
  sim.activeUser.isUser = true;
  sim.shoot(opp, 1, { user: false });
  let goal = null;
  for (let i = 0; i < 90 && !goal; i++) {
    // darvozabonni uzoqda ushlab turamiz
    gk.x = -20; gk.z = -10;
    for (const p of sim.players) if (p.team === 0 && !p.isGK) { p.x = 20; p.z = 14; p.vx = 0; p.vz = 0; }
    sim.step(DT);
    goal = sim.drainEvents().find((e) => e.type === 'goal');
  }
  assert.ok(goal, 'raqib goli');
  assert.equal(goal.team, 1);
  assert.deepEqual(sim.score, [0, 1]);
});
