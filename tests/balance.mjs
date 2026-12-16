// Balans tekshiruvi: oddiy avtopilot har xil qiyinlikda o'ynaydi (node tests/balance.mjs)
import { Match, FIELD } from '../src/sim.js';
import { TEAMS } from '../src/teams.js';

function makeRng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function autopilot(sim, state) {
  const inp = sim.input;
  const user = sim.activeUser;
  const b = sim.ball;
  inp.ax = 0; inp.az = 0; inp.sprint = false; inp.shootDown = false; inp.passPressed = false; inp.tacklePressed = false;
  if (!user) return;
  const gx = FIELD.halfX;
  if (b.owner === user) {
    const dx = gx - user.x;
    const dz = 0 - user.z;
    // raqibni chetlab o'tish
    let avoid = 0;
    for (const q of sim.players) {
      if (q.team === 1 && Math.hypot(q.x - user.x, q.z - user.z) < 4) avoid += (user.z >= q.z ? 1 : -1) * 0.9;
    }
    const mag = Math.hypot(dx, dz) || 1;
    inp.ax = dx / mag;
    inp.az = Math.max(-1, Math.min(1, dz / mag + avoid));
    inp.sprint = true;
    state.hold += 1 / 60;
    state.passTimer -= 1 / 60;
    if (dx < 23 && state.hold > 0.45) {
      inp.shootDown = true;
      if (state.hold > 0.8) { inp.shootDown = false; state.hold = 0; }
    } else if (state.passTimer <= 0 && dx > 14) {
      inp.passPressed = true;
      state.passTimer = 1.6;
      state.hold = 0;
    }
  } else {
    const tx = b.x - user.x, tz = b.z - user.z;
    const l = Math.hypot(tx, tz) || 1;
    inp.ax = tx / l; inp.az = tz / l; inp.sprint = true;
    state.tackleTimer -= 1 / 60;
    if (b.owner && b.owner.team === 1 && l < 2.2 && state.tackleTimer <= 0) {
      inp.tacklePressed = true;
      state.tackleTimer = 0.9;
    }
    state.hold = 0;
    inp.shootDown = false;
  }
}

export function playOne(difficulty, seed, half = 90) {
  const sim = new Match({ homeTeam: TEAMS[0], awayTeam: TEAMS[1], difficulty, halfDuration: half, rng: makeRng(seed) });
  const st = { hold: 0, passTimer: 1.2, tackleTimer: 0.5 };
  const counts = {};
  let maxX = -99, minX = 99;
  const handle = () => {
    for (const e of sim.drainEvents()) {
      counts[e.type] = (counts[e.type] || 0) + 1;
      if (['shot', 'goal', 'save', 'collect', 'pass', 'tackle'].includes(e.type) && e.team !== undefined) {
        const key = `${e.type}_t${e.team}`;
        counts[key] = (counts[key] || 0) + 1;
      }
    }
    maxX = Math.max(maxX, sim.ball.x);
    minX = Math.min(minX, sim.ball.x);
  };
  let guard = 0;
  while (sim.state !== 'fulltime' && guard++ < 60 * 60 * 4) {
    if (sim.state === 'halftime') sim.startSecondHalf();
    autopilot(sim, st);
    sim.step(1 / 60);
    handle();
  }
  const r = sim.getResult();
  return { score: sim.score, result: r, counts, maxX, minX };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  for (const diff of ['easy', 'normal', 'hard']) {
    const results = [];
    for (let i = 0; i < 12; i++) results.push(playOne(diff, 1000 + i * 77));
    let w = 0, d = 0, l = 0, gf = 0, ga = 0;
    const avg = (k) => (results.reduce((s, r) => s + (r.counts[k] || 0), 0) / results.length).toFixed(1);
    for (const r of results) {
      if (r.result === 'win') w++; else if (r.result === 'draw') d++; else l++;
      gf += r.score[0]; ga += r.score[1];
    }
    console.log(`\n[${diff}] W-D-L ${w}-${d}-${l}  goals ${gf}:${ga}  avg goals/match ${(gf / results.length).toFixed(1)}:${(ga / results.length).toFixed(1)}`);
    console.log(`  events/match: pass ${avg('pass')} shot ${avg('shot')} save ${avg('save')} tackle ${avg('tackle')} out ${avg('out')} post ${avg('post')} collect ${avg('collect')}`);
    console.log('  scores:', results.map((r) => r.score.join(':')).join('  '));
  }
}
