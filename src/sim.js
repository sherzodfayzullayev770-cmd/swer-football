// SWER Football — simulyatsiya: fizika, AI, hisob, taymlar
// Three.js dan mustaqil. Brauzerda ishlaydi, Node testlarda ham.

export const FIELD = {
  halfX: 45,
  halfZ: 30,
  ballRadius: 0.22,
  goalHalfWidth: 3.66,
  goalHeight: 2.44,
  goalDepth: 1.5,
  centerCircle: 9.15,
  boxDepth: 16.5,
  boxHalfWidth: 20.16,
  sixDepth: 5.5,
  sixHalfWidth: 9.16,
  penaltySpot: 11,
  cornerRadius: 1,
};

export const DIFFICULTIES = {
  easy: { speed: 0.72, accuracy: 0.82, aggression: 0.6, reaction: 0.25 },
  normal: { speed: 0.9, accuracy: 0.92, aggression: 0.85, reaction: 0.15 },
  hard: { speed: 1.05, accuracy: 1.0, aggression: 1.05, reaction: 0.08 },
};

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const len = (x, z) => Math.hypot(x, z);
const norm = (x, z) => {
  const d = Math.hypot(x, z);
  return d < 1e-6 ? { x: 0, z: 0, d: 0 } : { x: x / d, z: z / d, d };
};

let idSeq = 0;
const nextId = () => ++idSeq;

export class Player {
  constructor({ team, index, number, isGK, x, z, dirX = 0, dirZ = 1 }) {
    this.id = nextId();
    this.team = team;
    this.index = index;
    this.number = number;
    this.isGK = isGK;
    this.x = x;
    this.z = z;
    this.y = 0;
    this.vx = 0;
    this.vz = 0;
    this.dirX = dirX;
    this.dirZ = dirZ;
    this.animTime = 0;
    this.animSpeed = 0;
    this.kickTimer = 0;
    this.slideTimer = 0;
    this.stunTimer = 0;
    this.tackleCooldown = 0;
    this.passCooldown = 0;
    this.shootCooldown = 0;
    this.gkHold = 0;
    this.gkDiving = false;
    this.grace = 0;
    this.role = isGK ? 'gk' : (index === 0 ? 'def' : (index === 1 ? 'mid' : 'fwd'));
    this.targetX = x;
    this.targetZ = z;
    this.homeX = x;
    this.homeZ = z;
  }

  resetToHome() {
    this.x = this.homeX; this.z = this.homeZ;
    this.vx = 0; this.vz = 0;
    this.animTime = 0; this.animSpeed = 0;
    this.kickTimer = 0; this.slideTimer = 0; this.stunTimer = 0;
    this.tackleCooldown = 0; this.passCooldown = 0; this.shootCooldown = 0;
    this.gkHold = 0; this.gkDiving = false; this.grace = 0;
  }
}

export class Ball {
  constructor() {
    this.x = 0; this.z = 0; this.y = 0.22;
    this.vx = 0; this.vy = 0; this.vz = 0;
    this.owner = null;
    this.lastTouchTeam = null;
    this.lastTouchPlayer = null;
    this.pickupBlock = null; // player id that just kicked; can't immediately re-pickup
    this.state = 'free'; // free | held | inFlight
  }
  reset(x = 0, z = 0) {
    this.x = x; this.z = z; this.y = FIELD.ballRadius;
    this.vx = 0; this.vy = 0; this.vz = 0;
    this.owner = null; this.state = 'free';
    this.lastTouchTeam = null; this.lastTouchPlayer = null;
    this.pickupBlock = null;
  }
}

class EventQueue {
  constructor() { this.events = []; }
  push(e) { this.events.push(e); }
  drain() { const e = this.events; this.events = []; return e; }
}

export class Match {
  constructor({ homeTeam, awayTeam, difficulty = 'normal', halfDuration = 90, rng = Math.random }) {
    this.homeTeam = homeTeam;
    this.awayTeam = awayTeam;
    this.teams = [homeTeam, awayTeam];
    this.difficulty = DIFFICULTIES[difficulty] ? difficulty : 'normal';
    this.diff = DIFFICULTIES[this.difficulty];
    this.halfDuration = halfDuration;
    this.rng = rng;
    this.events = new EventQueue();
    this.ball = new Ball();
    this.players = [];
    this.score = [0, 0];
    this.half = 1;
    this.state = 'kickoff'; // kickoff | playing | goal | halftime | fulltime | paused
    this.clock = 0; // seconds in current half
    this.kickoffTimer = 1.1;
    this.goalTimer = 0;
    this.activeUser = null;
    this.input = { ax: 0, az: 0, sprint: false, shootDown: false, passPressed: false, tacklePressed: false };
    this.userCharge = 0;
    this.chargeStart = 0;
    this.lastUserOwner = null;
    this._outCooldown = 0;
    this._goalScorer = null;
    this._lastEventMinute = -1;
    this._spawnPlayers();
    this._positionKickoff(true);
    this.updateActiveUser();
  }

  // ---- Setup ----
  _spawnPlayers() {
    const HX = FIELD.halfX, HZ = FIELD.halfZ;
    const GW = FIELD.goalHalfWidth;
    // Home defends left (x<0), attacks right; away opposite.
    const layouts = {
      home: [
        // gk
        { x: -HX + 2.2, z: 0, dirX: 1, dirZ: 0, isGK: true, number: 1, index: 0 },
        // defenders
        { x: -HX + 10, z: -8, dirX: 1, dirZ: 0, isGK: false, number: 4, index: 1 },
        { x: -HX + 12, z: 4, dirX: 1, dirZ: 0, isGK: false, number: 5, index: 2 },
        { x: -HX + 8, z: 12, dirX: 1, dirZ: 0, isGK: false, number: 3, index: 3 },
        // midfielders
        { x: -HX + 22, z: -6, dirX: 1, dirZ: 0, isGK: false, number: 8, index: 4 },
        { x: -HX + 24, z: 8, dirX: 1, dirZ: 0, isGK: false, number: 10, index: 5 },
      ],
      away: [
        { x: HX - 2.2, z: 0, dirX: -1, dirZ: 0, isGK: true, number: 1, index: 0 },
        { x: HX - 10, z: 8, dirX: -1, dirZ: 0, isGK: false, number: 4, index: 1 },
        { x: HX - 12, z: -4, dirX: -1, dirZ: 0, isGK: false, number: 5, index: 2 },
        { x: HX - 8, z: -12, dirX: -1, dirZ: 0, isGK: false, number: 3, index: 3 },
        { x: HX - 22, z: 6, dirX: -1, dirZ: 0, isGK: false, number: 8, index: 4 },
        { x: HX - 24, z: -8, dirX: -1, dirZ: 0, isGK: false, number: 10, index: 5 },
      ],
    };
    for (const side of [0, 1]) {
      const team = this.teams[side];
      const layout = side === 0 ? layouts.home : layouts.away;
      for (let i = 0; i < layout.length; i++) {
        const l = layout[i];
        const p = new Player({
          team: side, index: l.index, number: l.number, isGK: l.isGK,
          x: l.x, z: l.z, dirX: l.dirX, dirZ: l.dirZ,
        });
        p.homeX = l.x; p.homeZ = l.z;
        this.players.push(p);
      }
    }
  }

  _positionKickoff(center = true) {
    this.ball.reset(0, 0);
    // Reset players to home positions
    for (const p of this.players) p.resetToHome();
    // Place ball at center, home team kicks off
    this._kickoffTeam = this.half === 1 ? 0 : 1;
    // Move the kicking team slightly back; opponent stays
    // All players at home is fine.
    this.state = 'kickoff';
    this.kickoffTimer = 1.1;
    this.userCharge = 0;
    if (center) this.ball.reset(0, 0);
  }

  updateActiveUser(force = false) {
    // Active user is the controllable player of the home team (team 0).
    // Prefer the one closest to ball if not owner; if owner is home, that one.
    if (this.ball.owner && this.ball.owner.team === 0) {
      this.activeUser = this.ball.owner;
      return;
    }
    // find nearest home non-gk to ball, but not too far
    let best = null, bestD = Infinity;
    for (const p of this.players) {
      if (p.team !== 0 || p.isGK) continue;
      const d = Math.hypot(p.x - this.ball.x, p.z - this.ball.z);
      if (d < bestD) { bestD = d; best = p; }
    }
    if (!best) {
      // fallback any home player
      for (const p of this.players) if (p.team === 0) { best = p; break; }
    }
    this.activeUser = best;
  }

  startSecondHalf() {
    if (this.state !== 'halftime') return false;
    this.half = 2;
    this.clock = 0;
    this.state = 'kickoff';
    this.kickoffTimer = 1.1;
    this._positionKickoff(true);
    this.updateActiveUser(true);
    return true;
  }

  // ---- Main step ----
  step(dt) {
    dt = clamp(dt, 0, 0.05);
    if (this.state === 'kickoff') {
      this.kickoffTimer -= dt;
      if (this.kickoffTimer <= 0) {
        this.state = 'playing';
        this.events.push({ type: 'whistle', kind: 'short' });
        // Give ball to kicking team's midfielder-ish: nearest to center on kicking side
        const kickTeam = this._kickoffTeam;
        let kicker = null, bestD = Infinity;
        for (const p of this.players) {
          if (p.team !== kickTeam || p.isGK) continue;
          const d = Math.hypot(p.x, p.z);
          if (d < bestD) { bestD = d; kicker = p; }
        }
        if (kicker) this._giveBall(kicker);
        this.updateActiveUser(true);
      }
      // still animate players idling
      this._updatePlayers(dt, false);
      return;
    }
    if (this.state === 'goal') {
      this.goalTimer -= dt;
      if (this.goalTimer <= 0) {
        // reset for kickoff
        this._positionKickoff(true);
        this.state = 'kickoff';
        this.kickoffTimer = 1.3;
        this.events.push({ type: 'kickoff' });
      }
      this._updatePlayers(dt, false);
      return;
    }
    if (this.state !== 'playing') return;

    this.clock += dt;
    // check half end
    if (this.clock >= this.halfDuration) {
      this.clock = this.halfDuration;
      if (this.half === 1) {
        this.state = 'halftime';
        this.events.push({ type: 'halftime' });
        this._releaseBall();
        return;
      } else {
        this.state = 'fulltime';
        this.events.push({ type: 'fulltime' });
        this._releaseBall();
        return;
      }
    }

    this._outCooldown = Math.max(0, this._outCooldown - dt);
    // decay cooldowns
    for (const p of this.players) {
      p.tackleCooldown = Math.max(0, p.tackleCooldown - dt);
      p.passCooldown = Math.max(0, p.passCooldown - dt);
      p.shootCooldown = Math.max(0, p.shootCooldown - dt);
      p.kickTimer = Math.max(0, p.kickTimer - dt);
      p.slideTimer = Math.max(0, p.slideTimer - dt);
      p.stunTimer = Math.max(0, p.stunTimer - dt);
      p.gkHold = Math.max(0, p.gkHold - dt);
      if (p.slideTimer <= 0) p.gkDiving = false;
      if (p.pickupBlock === p.id) {} // noop
    }
    if (this.ball.pickupBlock) {
      this.ball.pickupBlock.ttl -= dt;
      if (this.ball.pickupBlock.ttl <= 0) this.ball.pickupBlock = null;
    }

    this._handleUserInput(dt);
    this._updateBall(dt);
    this._updatePlayers(dt, true);
    this._checkGoal();
    this._checkOut();
    this.updateActiveUser();
  }

  _handleUserInput(dt) {
    const u = this.activeUser;
    if (!u || u.team !== 0) return;
    const ball = this.ball;
    // charge handling
    if (ball.owner === u && this.input.shootDown) {
      this.userCharge = Math.min(1, this.userCharge + dt * 1.6);
      if (this.userCharge < 0.001) this.userCharge = 0.001;
    } else {
      // if released, fire
      if (ball.owner === u && this.userCharge > 0.05 && !this.input.shootDown && this.lastShootDown) {
        this._shoot(u, this.userCharge);
      }
      if (!this.input.shootDown) this.userCharge = 0;
    }
    this.lastShootDown = this.input.shootDown;

    if (this.input.passPressed && ball.owner === u) {
      this._pass(u, this.input.ax, this.input.az);
    }
    if (this.input.tacklePressed) {
      this._tackle(u);
    }
  }

  _giveBall(p) {
    const b = this.ball;
    b.owner = p;
    b.state = 'held';
    b.vx = 0; b.vy = 0; b.vz = 0;
    b.x = p.x + p.dirX * 0.34;
    b.z = p.z + p.dirZ * 0.34;
    b.y = 0.22;
    b.lastTouchTeam = p.team;
    b.lastTouchPlayer = p;
    p.gkHold = p.isGK ? 0.4 : 0;
    // block immediate re-pickup by others not needed; set pickupBlock for the kicker? Actually prevent self re-grab glitch
    b.pickupBlock = { player: p, ttl: 0.15 };
  }

  _releaseBall() {
    const b = this.ball;
    if (b.owner) {
      b.owner = null;
      b.state = 'free';
    }
  }

  _shoot(p, power) {
    const b = this.ball;
    if (b.owner !== p) return;
    const pw = clamp(power, 0.2, 1);
    // direction: player's facing, slightly toward goal
    let dx = p.dirX, dz = p.dirZ;
    // aim assist toward goal for user (team 0)
    if (p.team === 0) {
      const goalX = FIELD.halfX;
      const toGoalX = goalX - p.x;
      const toGoalZ = 0 - p.z;
      const g = norm(toGoalX, toGoalZ);
      // blend facing with goal direction
      const blend = 0.35 + 0.25 * (1 - Math.abs(p.z) / FIELD.halfZ);
      dx = lerp(dx, g.x, blend);
      dz = lerp(dz, g.z, blend);
      const n2 = norm(dx, dz);
      dx = n2.x; dz = n2.z;
    } else {
      // AI aims at goal with accuracy
      const goalX = p.team === 0 ? FIELD.halfX : -FIELD.halfX;
      const toGoalX = goalX - p.x;
      const toGoalZ = (this.rng() - 0.5) * 6 - p.z * 0.2;
      const g = norm(toGoalX, toGoalZ);
      const acc = this.diff.accuracy;
      dx = lerp(g.x, dx, 1 - acc) || g.x;
      dz = lerp(g.z, dz, 1 - acc) || g.z;
      const n2 = norm(dx, dz);
      dx = n2.x; dz = n2.z;
    }
    const speed = 9 + pw * 16;
    b.owner = null;
    b.state = 'inFlight';
    b.vx = dx * speed;
    b.vy = 1.6 + pw * 2.4;
    b.vz = dz * speed;
    b.x = p.x + dx * 0.4;
    b.z = p.z + dz * 0.4;
    b.y = 0.28;
    b.lastTouchTeam = p.team;
    b.lastTouchPlayer = p;
    b.pickupBlock = { player: p, ttl: 0.35 };
    p.kickTimer = 0.32;
    p.animSpeed = Math.max(p.animSpeed, 2);
    this.userCharge = 0;
    this.events.push({ type: 'shot', power: pw, team: p.team });
    this.events.push({ type: 'kick', power: pw });
  }

  _pass(p, ax, az) {
    // determine target
    let target = null;
    if (p.team === 0) {
      target = this.findUserPassTarget(p, ax, az);
    } else {
      target = this.findPassTarget(p, p.team === 0 ? 1 : -1, true);
    }
    if (!target) {
      // fallback: nearest forward teammate
      target = this.findPassTarget(p);
    }
    if (!target) return;
    const b = this.ball;
    const dx = target.x - p.x;
    const dz = target.z - p.z;
    const d = Math.hypot(dx, dz);
    const n = norm(dx, dz);
    const speed = clamp(7 + d * 0.35, 7, 15);
    b.owner = null;
    b.state = 'inFlight';
    b.vx = n.x * speed;
    b.vy = 0.9 + Math.min(1.6, d * 0.05);
    b.vz = n.z * speed;
    b.x = p.x + n.x * 0.4;
    b.z = p.z + n.z * 0.4;
    b.y = 0.3;
    b.lastTouchTeam = p.team;
    b.lastTouchPlayer = p;
    b.pickupBlock = { player: p, ttl: 0.3 };
    p.kickTimer = 0.22;
    this.events.push({ type: 'pass', team: p.team });
    this.events.push({ type: 'kick', power: 0.5 });
  }

  findPassTarget(p, dirX = null, dirZ = null, onlyForward = false) {
    // Find a teammate to pass to. If dir given, prefer along that direction.
    const mates = this.players.filter((m) => m.team === p.team && m !== p && !m.isGK);
    if (!mates.length) return null;
    let best = null, bestScore = -Infinity;
    for (const m of mates) {
      const dx = m.x - p.x, dz = m.z - p.z;
      const d = Math.hypot(dx, dz);
      if (d < 2.5 || d > 38) continue;
      // avoid passing to someone too close to opponent
      let oppClose = false;
      for (const o of this.players) {
        if (o.team === p.team) continue;
        if (Math.hypot(o.x - m.x, o.z - m.z) < 2.2) { oppClose = true; break; }
      }
      let score = -d * 0.15;
      if (oppClose) score -= 2;
      // forward preference
      const fwd = p.team === 0 ? dx : -dx;
      if (fwd > 0) score += 1.2;
      if (onlyForward && fwd <= 0) continue;
      if (dirX !== null && dirZ !== null) {
        const dn = norm(dirX, dirZ);
        if (dn.d > 0.05) {
          const align = (dx * dn.x + dz * dn.z) / d;
          score += align * 2.4;
          if (align < -0.2) score -= 1.5;
        }
      }
      // openness: distance to nearest opponent
      let nearestOpp = Infinity;
      for (const o of this.players) {
        if (o.team === p.team) continue;
        nearestOpp = Math.min(nearestOpp, Math.hypot(o.x - m.x, o.z - m.z));
      }
      score += Math.min(3, nearestOpp) * 0.35;
      if (score > bestScore) { bestScore = score; best = m; }
    }
    return best;
  }

  findUserPassTarget(p, ax, az) {
    // For user: if stick input given, find teammate in that direction; else forward-open.
    const hasInput = Math.hypot(ax, az) > 0.15;
    if (hasInput) {
      return this.findPassTarget(p, ax, az, false);
    }
    // no direction: pick best forward-open teammate
    return this.findPassTarget(p, p.team === 0 ? 1 : -1, 0, false);
  }

  _tackle(p) {
    if (p.tackleCooldown > 0 || p.stunTimer > 0) return;
    const b = this.ball;
    // slide tackle
    p.slideTimer = 0.42;
    p.tackleCooldown = 0.9;
    this.events.push({ type: 'slide', team: p.team });
    // check for ball win
    const r = p.isGK ? 1.6 : 1.35;
    const owner = b.owner;
    if (owner && owner.team !== p.team) {
      const d = Math.hypot(owner.x - p.x, owner.z - p.z);
      if (d < r + 0.6) {
        // win ball
        this._giveBall(p);
        owner.stunTimer = 0.35;
        owner.slideTimer = 0;
        this.events.push({ type: 'tackle', team: p.team });
        return;
      }
    }
    // if ball free near
    if (!b.owner) {
      const d = Math.hypot(b.x - p.x, b.z - p.z);
      if (d < r + 0.5) {
        this._giveBall(p);
        this.events.push({ type: 'tackle', team: p.team });
      }
    }
  }

  _updateBall(dt) {
    const b = this.ball;
    if (b.owner) {
      const p = b.owner;
      // GK holding
      if (p.isGK && p.gkHold > 0) {
        b.x = p.x + p.dirX * 0.32;
        b.z = p.z;
        b.y = 0.92;
        return;
      }
      b.x = p.x + p.dirX * 0.34;
      b.z = p.z + p.dirZ * 0.34;
      b.y = 0.22;
      return;
    }
    // free flight
    b.x += b.vx * dt;
    b.z += b.vz * dt;
    b.y += b.vy * dt;
    b.vy -= 9.8 * dt * 0.55;
    // ground bounce
    if (b.y <= FIELD.ballRadius) {
      b.y = FIELD.ballRadius;
      if (Math.abs(b.vy) > 1.2) {
        b.vy = -b.vy * 0.45;
        b.vx *= 0.92; b.vz *= 0.92;
      } else {
        b.vy = 0;
      }
    }
    // air drag
    b.vx *= (1 - 0.12 * dt);
    b.vz *= (1 - 0.12 * dt);
    if (Math.abs(b.vx) < 0.05) b.vx = 0;
    if (Math.abs(b.vz) < 0.05) b.vz = 0;
    // pickup by players
    this._tryPickup();
  }

  _tryPickup() {
    const b = this.ball;
    if (b.owner) return;
    if (b.y > 1.6) return; // too high
    let best = null, bestD = Infinity;
    for (const p of this.players) {
      if (p.stunTimer > 0) continue;
      if (b.pickupBlock && b.pickupBlock.player === p && b.pickupBlock.ttl > 0) continue;
      const d = Math.hypot(p.x - b.x, p.z - b.z);
      const reach = p.isGK ? 1.5 : 0.95;
      if (d < reach && d < bestD) { bestD = d; best = p; }
    }
    if (best) {
      // GK can catch high balls
      if (best.isGK && b.y > 0.9) {
        this._giveBall(best);
        best.gkHold = 0.6;
        this.events.push({ type: 'save', team: best.team });
      } else {
        this._giveBall(best);
      }
    }
  }

  _updatePlayers(dt, playing) {
    const HX = FIELD.halfX, HZ = FIELD.halfZ;
    const diff = this.diff;
    for (const p of this.players) {
      p.animTime += dt * (p.animSpeed > 0.1 ? p.animSpeed : 1.2);
      // decay animSpeed
      p.animSpeed = Math.max(0, p.animSpeed - dt * 4);

      if (p.stunTimer > 0) {
        p.vx *= 0.85; p.vz *= 0.85;
        p.x += p.vx * dt; p.z += p.vz * dt;
        this._clampPlayer(p);
        continue;
      }
      if (p.slideTimer > 0) {
        const slideDir = norm(p.dirX, p.dirZ);
        p.vx = slideDir.x * (p.isGK ? 6.5 : 7.5);
        p.vz = slideDir.z * (p.isGK ? 6.5 : 7.5);
        p.x += p.vx * dt; p.z += p.vz * dt;
        this._clampPlayer(p);
        p.animSpeed = Math.max(p.animSpeed, 6);
        continue;
      }

      // Determine movement target
      let tx = p.homeX, tz = p.homeZ;
      const ball = this.ball;
      const isHome = p.team === 0;
      const attackDir = isHome ? 1 : -1;
      p.attackDir = attackDir;

      if (playing) {
        // Teammate AI
        if (p === this.activeUser && p.team === 0) {
          // user-controlled movement via input
          const ax = this.input.ax, az = this.input.az;
          const sprint = this.input.sprint;
          const speed = (sprint ? 7.4 : 5.2) * (p.isGK ? 0.9 : 1);
          p.vx = ax * speed;
          p.vz = az * speed;
          if (Math.hypot(ax, az) > 0.05) {
            p.dirX = ax; p.dirZ = az;
            p.animSpeed = Math.max(p.animSpeed, Math.hypot(ax, az) * (sprint ? 7 : 5));
          } else {
            // face ball
            const fb = norm(ball.x - p.x, ball.z - p.z);
            if (fb.d > 0.5) { p.dirX = fb.x; p.dirZ = fb.z; }
          }
        } else {
          // AI movement
          this._aiMove(p, dt, diff, playing);
        }
      } else {
        // idle: face ball
        const fb = norm(ball.x - p.x, ball.z - p.z);
        if (fb.d > 0.5) { p.dirX = fb.x; p.dirZ = fb.z; }
        p.vx *= 0.8; p.vz *= 0.8;
      }

      if (!(p === this.activeUser && p.team === 0)) {
        // apply velocity from AI (ai sets targetX/Z and vx/vz)
      }

      // integrate for AI players (they set vx/vz in _aiMove)
      if (!(p === this.activeUser && p.team === 0)) {
        p.x += p.vx * dt;
        p.z += p.vz * dt;
      } else {
        p.x += p.vx * dt;
        p.z += p.vz * dt;
      }
      this._clampPlayer(p);
      // anim speed for AI
      if (!(p === this.activeUser && p.team === 0)) {
        const sp = Math.hypot(p.vx, p.vz);
        if (sp > 0.4) p.animSpeed = Math.max(p.animSpeed, sp);
      }
    }
  }

  _aiMove(p, dt, diff, playing) {
    const ball = this.ball;
    const isHome = p.team === 0;
    const attackDir = isHome ? 1 : -1;
    p.attackDir = attackDir;
    const speedMul = diff.speed;
    const react = diff.reaction;

    // Goalkeeper logic
    if (p.isGK) {
      const goalX = isHome ? -FIELD.halfX : FIELD.halfX;
      const boxX = goalX + (isHome ? 1.2 : -1.2) * 0; // near goal line
      // stay on goal line, track ball z
      let targetZ = clamp(ball.z * 0.85, -FIELD.goalHalfWidth + 0.4, FIELD.goalHalfWidth - 0.4);
      let targetX = goalX + (isHome ? 1.6 : -1.6);
      if (ball.owner && ball.owner.team !== p.team) {
        // maybe dive if shot incoming
        const incoming = ball.state === 'inFlight' && ((isHome ? ball.vx : -ball.vx) > 3);
        if (incoming && Math.abs(ball.z - p.z) < 2.6 && Math.abs(ball.x - goalX) < 18) {
          p.gkDiving = true;
          targetZ = ball.z;
          targetX = goalX + (isHome ? 0.6 : -0.6);
        }
      }
      if (ball.owner === p) {
        // hold briefly then distribute
        if (p.gkHold <= 0) {
          // pass to nearest open teammate forward
          const mates = this.players.filter((m) => m.team === p.team && m !== p);
          let best = null, bestScore = -Infinity;
          for (const m of mates) {
            const fwd = isHome ? m.x - p.x : p.x - m.x;
            if (fwd < 2) continue;
            const d = Math.hypot(m.x - p.x, m.z - p.z);
            if (d > 30) continue;
            let oppClose = false;
            for (const o of this.players) {
              if (o.team === p.team) continue;
              if (Math.hypot(o.x - m.x, o.z - m.z) < 3) { oppClose = true; break; }
            }
            let sc = fwd * 0.4 - d * 0.1;
            if (oppClose) sc -= 2;
            if (sc > bestScore) { bestScore = sc; best = m; }
          }
          if (best) this._pass(p, best.x - p.x, best.z - p.z);
          else this._shoot(p, 0.6);
        }
        p.vx = 0; p.vz = 0;
        return;
      }
      // move toward target
      const dx = targetX - p.x, dz = targetZ - p.z;
      const sp = 4.6 * speedMul;
      const d = Math.hypot(dx, dz);
      if (d > 0.15) {
        p.vx = (dx / d) * Math.min(sp, d * 6);
        p.vz = (dz / d) * Math.min(sp, d * 6);
        p.dirX = dx / d; p.dirZ = dz / d;
        p.animSpeed = Math.max(p.animSpeed, Math.hypot(p.vx, p.vz));
      } else {
        p.vx = 0; p.vz = 0;
      }
      return;
    }

    // Outfield AI
    const owner = ball.owner;
    const teamHasBall = owner && owner.team === p.team;
    const oppHasBall = owner && owner.team !== p.team;

    // Base home position adjusted by ball
    let hx = p.homeX, hz = p.homeZ;

    if (teamHasBall) {
      // Support: move forward/up to receive; ball carrier handled separately
      if (owner === p) {
        // ball carrier: decide pass or shoot
        p._decideTimer = (p._decideTimer || 0) - dt;
        if (p._decideTimer <= 0) {
          p._decideTimer = 0.4 + this.rng() * 0.35;
          const goalX = isHome ? FIELD.halfX : -FIELD.halfX;
          const distToGoal = Math.abs(goalX - p.x);
          // shoot if close and angle decent
          if (distToGoal < 22 && Math.abs(p.z) < FIELD.goalHalfWidth + 6) {
            if (this.rng() < 0.55 * diff.aggression) {
              this._shoot(p, 0.55 + this.rng() * 0.4);
              return;
            }
          }
          // else pass
          const tgt = this.findPassTarget(p, attackDir, 0, false);
          if (tgt && this.rng() < 0.7) {
            this._pass(p, tgt.x - p.x, tgt.z - p.z);
            return;
          }
        }
        // carry ball forward toward goal
        const goalX = isHome ? FIELD.halfX : -FIELD.halfX;
        const toGoal = norm(goalX - p.x, -p.z * 0.15);
        // avoid opponents: simple steer
        let ax = toGoal.x, az = toGoal.z;
        for (const o of this.players) {
          if (o.team === p.team) continue;
          const d = Math.hypot(o.x - p.x, o.z - p.z);
          if (d < 4.5) {
            const away = norm(p.x - o.x, p.z - o.z);
            ax += away.x * (4.5 - d) * 0.35;
            az += away.z * (4.5 - d) * 0.35;
            const n = norm(ax, az);
            ax = n.x; az = n.z;
          }
        }
        const sp = 4.8 * speedMul * diff.accuracy;
        p.vx = ax * sp;
        p.vz = az * sp;
        p.dirX = ax; p.dirZ = az;
        p.animSpeed = Math.max(p.animSpeed, sp);
        return;
      } else {
        // support run: move into space ahead
        const supportX = p.x + attackDir * 2.5;
        hx = clamp(p.homeX + attackDir * 6, -HX + 2, HX - 2);
        // spread by z
        hz = p.homeZ;
      }
    } else if (oppHasBall) {
      // defend: track opponent / mark
      const carrier = owner;
      // if close, try tackle
      const dToCarrier = Math.hypot(carrier.x - p.x, carrier.z - p.z);
      if (dToCarrier < 2.2 && p.tackleCooldown <= 0) {
        // sometimes tackle
        if (this.rng() < 0.6 * diff.aggression) {
          this._tackle(p);
          return;
        }
      }
      // position between carrier and goal
      const goalX = isHome ? -FIELD.halfX : FIELD.halfX; // own goal
      const midX = (carrier.x + goalX) / 2;
      const midZ = (carrier.z + 0) / 2;
      hx = clamp(midX, -HX + 2, HX - 2);
      hz = clamp(midZ, -HZ + 2, HZ - 2);
      // role-based: defenders stay back
      if (p.role === 'def') {
        hx = clamp(goalX + (isHome ? 12 : -12) * (isHome ? 1 : -1) * 0 + (isHome ? -? 0 : 0), -HX+2, HX-2);
      }
    } else {
      // ball free: go to ball if nearest
      const dToBall = Math.hypot(ball.x - p.x, ball.z - p.z);
      // decide if this player should chase
      let isNearest = true;
      for (const m of this.players) {
        if (m.team !== p.team || m === p || m.isGK) continue;
        if (Math.hypot(ball.x - m.x, ball.z - m.z) < dToBall - 0.5) { isNearest = false; break; }
      }
      if (isNearest && dToBall < 25) {
        hx = ball.x; hz = ball.z;
      } else {
        hx = p.homeX; hz = p.homeZ;
      }
    }

    // GK stays in box handled above; skip for gk
    // Move toward (hx,hz)
    const dx = hx - p.x, dz = hz - p.z;
    const d = Math.hypot(dx, dz);
    const baseSpeed = (p.role === 'fwd' ? 5.0 : p.role === 'mid' ? 4.6 : 4.2) * speedMul;
    if (d > 0.25) {
      const step = Math.min(baseSpeed, d * 4);
      p.vx = (dx / d) * step;
      p.vz = (dz / d) * step;
      p.dirX = dx / d; p.dirZ = dz / d;
      p.animSpeed = Math.max(p.animSpeed, Math.hypot(p.vx, p.vz));
    } else {
      p.vx = 0; p.vz = 0;
      // face ball
      const fb = norm(ball.x - p.x, ball.z - p.z);
      if (fb.d > 0.5) { p.dirX = fb.x; p.dirZ = fb.z; }
    }
  }

  _clampPlayer(p) {
    const m = 0.4;
    p.x = clamp(p.x, -FIELD.halfX + m, FIELD.halfX - m);
    p.z = clamp(p.z, -FIELD.halfZ + m, FIELD.halfZ - m);
  }

  _checkGoal() {
    const b = this.ball;
    if (b.owner) return;
    const HX = FIELD.halfX, GW = FIELD.goalHalfWidth, GH = FIELD.goalHeight;
    // ball crossed goal line
    if (Math.abs(b.z) <= GW && b.y <= GH + 0.3) {
      if (b.x >= HX - 0.2) {
        // home attacks right: if ball enters right goal, home scores (unless own goal)
        this._score(0, b.lastTouchTeam !== 0);
      } else if (b.x <= -HX + 0.2) {
        this._score(1, b.lastTouchTeam !== 1);
      }
    }
  }

  _score(team, ownGoal = false) {
    if (this.state !== 'playing') return;
    this.score[team] += 1;
    const scoringTeam = this.teams[team];
    const scorer = ownGoal ? (this.ball.lastTouchPlayer ? this.ball.lastTouchPlayer.number : '?') : this._pickScorer(team);
    const scorerName = this._playerName(team, scorer);
    this.events.push({
      type: 'goal', team, teamName: scoringTeam.name,
      scorer: scorerName, ownGoal, minute: Math.ceil(this.clock / (this.halfDuration / 45)) || 1,
    });
    this.state = 'goal';
    this.goalTimer = 2.6;
    this.ball.reset(0, 0);
    this._releaseBall();
    addShakeGlobal && addShakeGlobal(0.3);
  }

  _pickScorer(team) {
    // last touch player if same team else random forward
    const lp = this.ball.lastTouchPlayer;
    if (lp && lp.team === team) return lp.number;
    const fwds = this.players.filter((p) => p.team === team && !p.isGK);
    if (!fwds.length) return 9;
    return fwds[Math.floor(this.rng() * fwds.length)].number;
  }

  _playerName(team, number) {
    const t = this.teams[team];
    const names = t.names || [];
    // find player with number
    const p = this.players.find((pl) => pl.team === team && pl.number === number);
    const idx = p ? p.index : 0;
    return names[idx] || names[0] || `O'yinchi ${number}`;
  }

  _checkOut() {
    if (this._outCooldown > 0) return;
    const b = this.ball;
    if (b.owner) return;
    const HX = FIELD.halfX, HZ = FIELD.halfZ;
    if (Math.abs(b.x) > HX + 0.3 || Math.abs(b.z) > HZ + 0.3) {
      // determine which team gets throw-in: last touch opponent
      const lastTeam = b.lastTouchTeam;
      const throwTeam = lastTeam === null ? (b.x > 0 ? 1 : 0) : (lastTeam === 0 ? 1 : 0);
      this._outCooldown = 0.6;
      // reset ball to near boundary, give to nearest player of throwTeam
      b.x = clamp(b.x, -HX, HX);
      b.z = clamp(b.z, -HZ, HZ);
      // nudge inside
      if (Math.abs(b.x) >= HX - 0.1) b.x = Math.sign(b.x) * (HX - 1.2);
      if (Math.abs(b.z) >= HZ - 0.1) b.z = Math.sign(b.z) * (HZ - 1.2);
      // give ball to nearest player of throwTeam
      let best = null, bestD = Infinity;
      for (const p of this.players) {
        if (p.team !== throwTeam) continue;
        const d = Math.hypot(p.x - b.x, p.z - b.z);
        if (d < bestD) { bestD = d; best = p; }
      }
      if (best) this._giveBall(best);
      const side = b.x > 0 ? 'o\'ng' : 'chap';
      this.events.push({ type: 'out', text: `Tashqari — ${this.teams[throwTeam].name} tashlanma` });
      this.events.push({ type: 'whistle', kind: 'short' });
    }
  }

  drainEvents() { return this.events.drain(); }

  getClockText() {
    const total = this.clock;
    const m = Math.floor(total / 60);
    const s = Math.floor(total % 60);
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  getResult() {
    if (this.score[0] > this.score[1]) return 'win';
    if (this.score[0] < this.score[1]) return 'lose';
    return 'draw';
  }
}

// global shake hook (optional)
let addShakeGlobal = null;
export function setShakeHook(fn) { addShakeGlobal = fn; }
