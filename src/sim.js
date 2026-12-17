// SWER Football — sof o'yin mantig'i (Three.js dan mustaqil, test qilish oson)
// Koordinatalar: X — maydon uzunligi (34 m yarim), Z — maydon kengligi (22 m yarim), Y — balandlik.
// Uy jamoasi (0) o'ng darvozaga (x = +34), mehmon jamoa (1) chap darvozaga (x = -34) hujum qiladi.

export const FIELD = Object.freeze({
  halfX: 34,
  halfZ: 22,
  goalHalfWidth: 3.6,
  goalHeight: 2.44,
  goalDepth: 2.2,
  boxDepth: 9,
  boxHalfWidth: 11,
  sixDepth: 3.5,
  sixHalfWidth: 5.5,
  penaltySpot: 6.5,
  centerCircle: 5.8,
  ballRadius: 0.22,
});

const R = FIELD.ballRadius;
const HX = FIELD.halfX;
const HZ = FIELD.halfZ;
const GW = FIELD.goalHalfWidth;
const GH = FIELD.goalHeight;

// 6 o'yinchi: darvozabon + 2 himoyachi + 1 yarim himoyachi + 2 hujumchi
const FORMATION = [
  { role: 'GK', x: -32.6, z: 0 },
  { role: 'DEF', x: -19, z: -8.2 },
  { role: 'DEF', x: -19, z: 8.2 },
  { role: 'MID', x: -6, z: 0 },
  { role: 'FWD', x: 4.5, z: -7.4 },
  { role: 'FWD', x: 4.5, z: 7.4 },
];

const BASE_SPEED = { GK: 6.2, DEF: 7.25, MID: 7.5, FWD: 7.7 };
const USER_SPEED = 7.7;
const USER_SPRINT = 1.32;
const USER_PRESS = USER_SPRINT * 1.15;

export const DIFFICULTIES = {
  easy: {
    id: 'easy', label: 'Oson',
    aiSpeed: 0.92, react: 0.32, passWill: 0.34, passError: 0.072, stealRate: 1.5, stealReach: 0.0, dribbleSprint: 1.22,
    pressCount: 2, shootRange: 18.5, shootClose: 0.56, shootMid: 0.26, shootFar: 0.065, shootSpread: 0.11, shootPower: 0.7,
    gkSpeed: 3.7, gkSaveReach: 0.94, gkCollectReach: 1.4,
  },
  normal: {
    id: 'normal', label: "O'rta",
    aiSpeed: 1.0, react: 0.23, passWill: 0.4, passError: 0.055, stealRate: 2.05, stealReach: 0.04, dribbleSprint: 1.33,
    pressCount: 2, shootRange: 22, shootClose: 0.7, shootMid: 0.38, shootFar: 0.13, shootSpread: 0.092, shootPower: 0.79,
    gkSpeed: 4.3, gkSaveReach: 1.03, gkCollectReach: 1.46,
  },
  hard: {
    id: 'hard', label: 'Qiyin',
    aiSpeed: 1.04, react: 0.19, passWill: 0.48, passError: 0.045, stealRate: 2.35, stealReach: 0.06, dribbleSprint: 1.34,
    pressCount: 2, shootRange: 23.5, shootClose: 0.8, shootMid: 0.44, shootFar: 0.19, shootSpread: 0.08, shootPower: 0.84,
    gkSpeed: 4.55, gkSaveReach: 1.06, gkCollectReach: 1.5,
  },
};

const HOME_GK = { gkSpeed: 4.6, gkSaveReach: 1.08, gkCollectReach: 1.5 };
const HOME_AI_SPEED = 0.98;

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const hypot = Math.hypot;
const dist = (a, b) => hypot(a.x - b.x, a.z - b.z);
const lerp = (a, b, t) => a + (b - a) * t;

function defaultInput() {
  return { ax: 0, az: 0, sprint: false, shootDown: false, passPressed: false, tacklePressed: false, pressPressed: false };
}

export class Match {
  /**
   * @param {object} opts
   * @param {object} opts.homeTeam  foydalanuvchi jamoasi (teams.js obyekti)
   * @param {object} opts.awayTeam  raqib jamoasi
   * @param {'easy'|'normal'|'hard'} [opts.difficulty]
   * @param {number} [opts.halfDuration] taym davomiyligi (soniya)
   * @param {() => number} [opts.rng]
   */
  constructor({ homeTeam, awayTeam, difficulty = 'normal', halfDuration = 90, rng = Math.random }) {
    this.homeTeam = homeTeam;
    this.awayTeam = awayTeam;
    this.teams = [homeTeam, awayTeam];
    this.difficulty = DIFFICULTIES[difficulty] ? difficulty : 'normal';
    this.ai = DIFFICULTIES[this.difficulty];
    this.halfDuration = Math.max(1, Number(halfDuration) || 90);
    this.rng = typeof rng === 'function' ? rng : Math.random;

    this.half = 1;
    this.timeLeft = this.halfDuration;
    this.score = [0, 0];
    this.state = 'playing'; // playing | goal | halftime | fulltime
    this.events = [];
    this.input = defaultInput();
    this._prevCharging = false;
    this._switchTimer = 0;
    this._postCooldown = 0;
    this._outCooldown = 0;
    this._goalSaveCooldown = 0;

    this.userCharge = 0; // 0..1 (ushlab turib kuch yig'ish)
    this.restartTimer = 0;
    this.scoringSide = 0;
    this.goalInfo = null;
    this.kickoffTeam = 0;
    this.elapsed = 0;

    this.players = this._createPlayers();
    this.ball = { x: 0, y: R, z: 0, vx: 0, vy: 0, vz: 0, owner: null, lastTouchTeam: 0, lastTouchPlayer: null, pickupBlock: null };
    this.activeUser = null;
    this._supportTargets = new Map();

    this.kickoff(0);
  }

  _createPlayers() {
    const players = [];
    for (let team = 0; team < 2; team++) {
      const teamData = this.teams[team];
      const attackDir = team === 0 ? 1 : -1;
      for (let i = 0; i < FORMATION.length; i++) {
        const slot = FORMATION[i];
        const name = (teamData.names && teamData.names[i]) || `#${i + 1}`;
        players.push({
          id: team * 10 + i,
          team,
          index: i,
          role: slot.role,
          isGK: slot.role === 'GK',
          number: i === 0 ? 1 : i + 3, // 1, 4, 5, 6, 7, 8
          name,
          attackDir,
          slotX: slot.x,
          slotZ: slot.z,
          x: slot.x * attackDir,
          z: slot.z,
          vx: 0,
          vz: 0,
          dirX: attackDir,
          dirZ: 0,
          baseSpeed: BASE_SPEED[slot.role],
          speedMul: slot.role === 'GK' ? 1 : team === 1 ? this.ai.aiSpeed : HOME_AI_SPEED,
          isUser: false,
          animTime: 0,
          animSpeed: 0,
          // vaqtinchalik holatlar
          stunTimer: 0,
          kickTimer: 0,
          slideTimer: 0,
          slideCooldown: 0,
          tackleCooldown: 0,
          grace: 0,
          holdTime: 0,
          gkHold: 0,
          aiTimer: 0,
          aiLane: 0,
          aiLaneTimer: 0,
          gkReact: 0,
          gkTargetZ: 0,
          gkMoveZ: 0,
          gkDiving: 0,
          gkDiveDir: 0,
        });
      }
    }
    return players;
  }

  emit(type, data = {}) {
    this.events.push({ type, ...data });
  }

  drainEvents() {
    const out = this.events;
    this.events = [];
    return out;
  }

  teamPlayers(team) {
    return this.players.filter((p) => p.team === team);
  }

  getResult() {
    if (this.score[0] > this.score[1]) return 'win';
    if (this.score[0] < this.score[1]) return 'lose';
    return 'draw';
  }

  getClockText() {
    const t = Math.max(0, Math.ceil(this.timeLeft));
    const m = Math.floor(t / 60);
    const s = t % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  // -------------------------------------------------------------------------
  // Boshlash / taym oralig'i
  // -------------------------------------------------------------------------

  kickoff(kickTeam = 0) {
    this.kickoffTeam = kickTeam;
    this._supportTargets.clear();
    for (const p of this.players) {
      const ownHalfX = Math.min(p.slotX * p.attackDir, -1.2) * p.attackDir;
      p.x = ownHalfX;
      p.z = p.slotZ;
      p.vx = 0;
      p.vz = 0;
      p.dirX = p.attackDir;
      p.dirZ = 0;
      p.stunTimer = 0;
      p.kickTimer = 0;
      p.slideTimer = 0;
      p.slideCooldown = 0;
      p.tackleCooldown = 0;
      p.holdTime = 0;
      p.aiTimer = 0;
      p.aiLane = 0;
      p.aiLaneTimer = 0;
      p.gkHold = 0;
      p.gkReact = 0;
      p.gkDiving = 0;
      p.grace = 0;
    }
    const kicker = this.players.find((p) => p.team === kickTeam && p.index === 4);
    kicker.x = -0.84 * kicker.attackDir;
    kicker.z = 0.2;
    kicker.dirX = kicker.attackDir;
    kicker.dirZ = 0;
    kicker.grace = 1.0;

    this.ball.owner = kicker;
    this.ball.x = kicker.x + kicker.attackDir * 0.82;
    this.ball.z = kicker.z;
    this.ball.y = R;
    this.ball.vx = 0;
    this.ball.vy = 0;
    this.ball.vz = 0;
    this.ball.pickupBlock = null;
    this.ball.lastTouchTeam = kickTeam;
    this.ball.lastTouchPlayer = kicker;

    this.userCharge = 0;
    this._prevCharging = false;
    this._goalSaveCooldown = 0.5;
    this.updateActiveUser(true);
  }

  startSecondHalf() {
    if (this.state !== 'halftime') return false;
    this.half = 2;
    this.timeLeft = this.halfDuration;
    this.state = 'playing';
    this.restartTimer = 0;
    this.goalInfo = null;
    this.kickoff(1);
    this.emit('kickoff', { team: 1, half: 2 });
    return true;
  }

  _endHalf() {
    this.timeLeft = 0;
    this.ball.owner = null;
    this.ball.vx = 0;
    this.ball.vz = 0;
    this.userCharge = 0;
    this._prevCharging = false;
    for (const p of this.players) {
      p.vx = 0;
      p.vz = 0;
    }
    if (this.half === 1) {
      this.state = 'halftime';
      this.emit('whistle', { kind: 'long' });
      this.emit('halftime', { score: [...this.score] });
    } else {
      this.state = 'fulltime';
      this.emit('whistle', { kind: 'long' });
      this.emit('fulltime', { score: [...this.score], result: this.getResult() });
    }
  }

  // -------------------------------------------------------------------------
  // Asosiy qadam
  // -------------------------------------------------------------------------

  step(dt) {
    dt = Math.min(Math.max(Number(dt) || 0, 0), 0.05);
    if (dt <= 0) return;

    if (this.state === 'goal') {
      this._goalStep(dt);
      return;
    }
    if (this.state !== 'playing') return;

    this.elapsed += dt;
    this.timeLeft -= dt;
    if (this.timeLeft <= 0) {
      this._endHalf();
      return;
    }

    this._tickTimers(dt);
    this.updateActiveUser(false);

    const user = this.activeUser;
    this._handleUserActions(user, dt);

    // AI va foydalanuvchi harakati
    this._supportTargets.clear();
    for (const p of this.players) {
      if (p.isGK) {
        this._updateGoalkeeper(p, dt);
      } else if (p === this.activeUser) {
        this._moveUser(p, dt);
      } else if (this.ball.owner === p) {
        this._aiOnBall(p, dt);
      } else {
        this._updateOffBall(p, dt);
      }
    }

    this._integratePlayers(dt);
    this._separatePlayers();
    this._clampPlayers();
    this._updateAnim(dt);
    this._updateBall(dt);
    this._tickTimersPost(dt);

    // Kiritish tugmalari (bir marta ishlaydiganlar) tozalanadi
    this.input.passPressed = false;
    this.input.tacklePressed = false;
  }

  _tickTimers(dt) {
    this._postCooldown = Math.max(0, this._postCooldown - dt);
    this._outCooldown = Math.max(0, this._outCooldown - dt);
    this._goalSaveCooldown = Math.max(0, this._goalSaveCooldown - dt);
    this._switchTimer = Math.max(0, this._switchTimer - dt);
    for (const p of this.players) {
      p.stunTimer = Math.max(0, p.stunTimer - dt);
      p.kickTimer = Math.max(0, p.kickTimer - dt);
      p.slideCooldown = Math.max(0, p.slideCooldown - dt);
      p.tackleCooldown = Math.max(0, p.tackleCooldown - dt);
      p.grace = Math.max(0, p.grace - dt);
      p.aiTimer -= dt;
      p.aiLaneTimer -= dt;
      p.gkReact = Math.max(0, p.gkReact - dt);
      if (p.slideTimer > 0) {
        p.slideTimer = Math.max(0, p.slideTimer - dt);
      }
      if (this.ball.owner === p) p.holdTime += dt;
    }
    const b = this.ball;
    if (b.pickupBlock) {
      b.pickupBlock.t -= dt;
      if (b.pickupBlock.t <= 0) b.pickupBlock = null;
    }
  }

  _tickTimersPost() {
    // slideTimer allaqachon _tickTimers da kamayadi; bu yerda faqat kichik tuzatishlar
  }

  _updateAnim(dt) {
    for (const p of this.players) {
      const sp = hypot(p.vx, p.vz);
      p.animSpeed = sp;
      if (p.slideTimer <= 0) {
        p.animTime += dt * (2.2 + sp * 1.55);
      } else {
        p.animTime += dt * 2;
      }
    }
  }

  // -------------------------------------------------------------------------
  // Foydalanuvchi boshqaruvi
  // -------------------------------------------------------------------------

  updateActiveUser(force = false) {
    const b = this.ball;
    if (b.owner && b.owner.team === 0 && !b.owner.isGK) {
      if (this.activeUser !== b.owner) this._setActiveUser(b.owner);
      return;
    }
    const outfield = this.players.filter((p) => p.team === 0 && !p.isGK);
    const target = b.owner || b;
    let best = outfield[0];
    let bestD = Infinity;
    for (const p of outfield) {
      const d = hypot(p.x - target.x, p.z - target.z) + (b.owner ? 0 : hypot(p.x - b.x, p.z - b.z));
      if (d < bestD) { bestD = d; best = p; }
    }
    const cur = this.activeUser;
    if (force || !cur || cur.isGK) {
      this._setActiveUser(best);
      return;
    }
    if (cur === best) return;
    if (b.owner === cur) return;
    if (cur.slideTimer > 0) return;
    if (this._switchTimer > 0) return;
    const curTargetD = hypot(cur.x - target.x, cur.z - target.z);
    const bestTargetD = hypot(best.x - target.x, best.z - target.z);
    const margin = b.owner ? 1.0 : 1.6;
    if (bestTargetD + margin < curTargetD || (cur.stunTimer > 0.05 && bestTargetD < curTargetD)) {
      this._setActiveUser(best);
      this._switchTimer = 0.35;
    }
  }

  _setActiveUser(p) {
    if (this.activeUser === p) return;
    if (this.activeUser) this.activeUser.isUser = false;
    this.activeUser = p;
    if (p) p.isUser = true;
    this.userCharge = 0;
    this._prevCharging = false;
    this._switchTimer = 0.3;
  }

  _handleUserActions(p, dt) {
    const inp = this.input;
    if (!p) return;

    // Press / tackle: to'p raqibda bo'lsa, boshqarilayotgan o'yinchi raqibga qarab yuguradi.
    // Eski TO'SISH (slide) o'rniga press ichida avtomatik to'p olish ishlatiladi.
    if ((inp.tacklePressed || inp.pressPressed) && this.ball.owner && this.ball.owner !== p && this.ball.owner.team !== p.team) {
      // Press rejimi: sprint flag'ini yoqib, avtomatik yugurish va to'p olishga urinish
      inp.sprint = true;
    }

    if (this.ball.owner !== p) {
      this.userCharge = 0;
      this._prevCharging = false;
      return;
    }

    // Pas
    if (inp.passPressed) {
      this.userCharge = 0;
      this._prevCharging = false;
      this.passFromUser(p, inp.ax, inp.az);
      inp.shootDown = false;
      return;
    }

    // Zarba: ushlab turib kuch yig'ish, qo'yib yuborganda zarba
    if (inp.shootDown) {
      if (!this._prevCharging) this.userCharge = 0;
      this.userCharge = Math.min(1, this.userCharge + dt / 0.8);
      this._prevCharging = true;
    } else if (this._prevCharging) {
      const power = 0.45 + 0.55 * this.userCharge;
      this.userCharge = 0;
      this._prevCharging = false;
      this.shoot(p, power, { user: true });
    } else {
      this.userCharge = 0;
    }
  }

  _moveUser(p, dt) {
    const inp = this.input;
    if (p.slideTimer > 0) {
      // slide davom etadi
      const k = Math.min(1, 7 * dt);
      p.vx += (p.dirX * 6.0 - p.vx) * k;
      p.vz += (p.dirZ * 6.0 - p.vz) * k;
      return;
    }
    const owner = this.ball.owner;
    const pressing = !!(inp.sprint && owner && owner.team !== p.team && !owner.isGK);
    if (pressing) {
      // Press: to'p egalik qilayotgan raqibga qarab tez yugurish
      const speed = USER_SPEED * USER_PRESS;
      const dx = owner.x - p.x, dz = owner.z - p.z;
      const dl = hypot(dx, dz) || 1;
      const ax = dx / dl, az = dz / dl;
      const dvx = ax * speed;
      const dvz = az * speed;
      const k = Math.min(1, 13 * dt);
      p.vx += (dvx - p.vx) * k;
      p.vz += (dvz - p.vz) * k;
      p.dirX = ax;
      p.dirZ = az;
      return;
    }
    let ax = Number(inp.ax) || 0;
    let az = Number(inp.az) || 0;
    const mag = hypot(ax, az);
    if (p.stunTimer > 0) {
      ax = 0; az = 0;
    } else if (mag > 1) {
      ax /= mag; az /= mag;
    }
    const charging = this.ball.owner === p && inp.shootDown;
    const speed = USER_SPEED * (inp.sprint ? USER_SPRINT : 1) * (charging ? 0.62 : 1);
    const dvx = ax * speed;
    const dvz = az * speed;
    const rate = hypot(ax, az) > 0.05 ? 13 : 15;
    const k = Math.min(1, rate * dt);
    p.vx += (dvx - p.vx) * k;
    p.vz += (dvz - p.vz) * k;
    if (hypot(ax, az) > 0.15) {
      const l = hypot(ax, az);
      p.dirX = ax / l;
      p.dirZ = az / l;
    }
  }

  // -------------------------------------------------------------------------
  // Harakat yordamchilari
  // -------------------------------------------------------------------------

  _steer(p, tx, tz, speed, dt, accel = 9) {
    if (p.slideTimer > 0) {
      const k = Math.min(1, 7 * dt);
      p.vx += (p.dirX * 6.0 - p.vx) * k;
      p.vz += (p.dirZ * 6.0 - p.vz) * k;
      return;
    }
    if (p.stunTimer > 0) {
      const k = Math.min(1, 12 * dt);
      p.vx += (0 - p.vx) * k;
      p.vz += (0 - p.vz) * k;
      return;
    }
    const dx = tx - p.x;
    const dz = tz - p.z;
    const d = hypot(dx, dz);
    let dvx = 0, dvz = 0;
    if (d > 0.05) {
      const sp = Math.min(speed, d * 4.5 + 0.6);
      dvx = (dx / d) * sp;
      dvz = (dz / d) * sp;
    }
    const k = Math.min(1, accel * dt);
    p.vx += (dvx - p.vx) * k;
    p.vz += (dvz - p.vz) * k;
  }

  _integratePlayers(dt) {
    for (const p of this.players) {
      p.x += p.vx * dt;
      p.z += p.vz * dt;
    }
  }

  _clampPlayers() {
    for (const p of this.players) {
      p.x = clamp(p.x, -HX + 0.35, HX - 0.35);
      p.z = clamp(p.z, -HZ + 0.45, HZ - 0.45);
      // harakat yo'nalishi
      const sp = hypot(p.vx, p.vz);
      if (sp > 0.35 && p.slideTimer <= 0) {
        if (!(p === this.activeUser && hypot(this.input.ax, this.input.az) > 0.15)) {
          p.dirX = p.vx / sp;
          p.dirZ = p.vz / sp;
        }
      }
    }
  }

  _separatePlayers() {
    const ps = this.players;
    const minD = 0.72;
    for (let i = 0; i < ps.length; i++) {
      for (let j = i + 1; j < ps.length; j++) {
        const a = ps[i], b = ps[j];
        let dx = b.x - a.x, dz = b.z - a.z;
        const d = hypot(dx, dz);
        if (d > 0.0001 && d < minD) {
          const push = (minD - d) * 0.5;
          dx /= d; dz /= d;
          a.x -= dx * push; a.z -= dz * push;
          b.x += dx * push; b.z += dz * push;
        }
      }
    }
  }

  // -------------------------------------------------------------------------
  // AI: maydonda to'psiz o'yinchilar
  // -------------------------------------------------------------------------

  _updateOffBall(p, dt) {
    const t = this._offBallTarget(p);
    const base = p.baseSpeed * p.speedMul;
    this._steer(p, t.x, t.z, base * t.speed, dt, 8.5);
    if (t.lunge) {
      // qo'shimcha: to'pga juda yaqin bo'lsa tezroq yetib borish
    }
  }

  _offBallTarget(p) {
    const b = this.ball;
    const owner = b.owner;
    // Darvozabon to'pni ushlaganda raqib jamoa darvozabondan uzoqlashadi
    if (owner && owner.isGK && owner.team !== p.team) {
      const gk = owner;
      const toCenterX = -gk.x;
      const toCenterZ = -gk.z;
      const len = hypot(toCenterX, toCenterZ) || 1;
      const ux = toCenterX / len;
      const uz = toCenterZ / len;
      // yon tomonga (perpendikulyar) siljish
      const perpX = -uz;
      const perpZ = ux;
      const baseDist = 7.5;
      let tx = gk.x + ux * baseDist + perpX * (p.slotZ * 0.85);
      let tz = gk.z + uz * baseDist + perpZ * (p.slotZ * 0.85);
      tx = clamp(tx, -HX + 2, HX - 2);
      tz = clamp(tz, -HZ + 2, HZ - 2);
      return { x: tx, z: tz, speed: 1.05 };
    }
    const team = p.team;
    const attackDir = p.attackDir;
    const ownGoalX = -HX * attackDir;
    const oppGoalX = HX * attackDir;
    const aiCfg = team === 1 ? this.ai : null;
    const inPoss = !!owner && owner.team === team;
    const matesAll = this.players.filter((q) => q.team === team && !q.isGK);
    const teamSpeedMul = team === 1 ? this.ai.aiSpeed : HOME_AI_SPEED;

    if (!inPoss) {
      const targetPoint = owner
        ? { x: owner.x + owner.vx * 0.14, z: owner.z + owner.vz * 0.14 }
        : { x: clamp(b.x + b.vx * 0.3, -HX, HX), z: clamp(b.z + b.vz * 0.3, -HZ, HZ) };
      const pool = matesAll
        .filter((q) => !(team === 0 && q === this.activeUser))
        .sort((a, c) => hypot(a.x - targetPoint.x, a.z - targetPoint.z) - hypot(c.x - targetPoint.x, c.z - targetPoint.z));
      const primary = pool[0];
      const secondary = pool[1];
      if (p === primary) {
        // To'pga (yoki to'p egasiga) qarab yugurish
        let tx = targetPoint.x, tz = targetPoint.z;
        if (owner) {
          // egasining oldiga kesib o'tishga harakat
          tx = owner.x + owner.vx * 0.16;
          tz = owner.z + owner.vz * 0.16;
        }
        return { x: clamp(tx, -HX + 1, HX - 1), z: clamp(tz, -HZ + 1, HZ - 1), speed: 1.13 };
      }
      const pressCount = aiCfg ? aiCfg.pressCount : 1;
      if (p === secondary && pressCount > 1) {
        return { x: clamp(targetPoint.x, -HX + 1, HX - 1), z: clamp(targetPoint.z, -HZ + 1, HZ - 1), speed: 1.1 };
      }
      if (p === secondary) {
        // Qoplovchi: to'p va o'z darvozasi orasida
        const gx = ownGoalX - targetPoint.x;
        const gz = 0 - targetPoint.z;
        const gl = hypot(gx, gz) || 1;
        return {
          x: clamp(targetPoint.x + (gx / gl) * 4.4, -HX + 2, HX - 2),
          z: clamp(targetPoint.z + (gz / gl) * 3.4, -HZ + 2, HZ - 2),
          speed: 0.95,
        };
      }
      // Shaklni saqlash, to'pga qarab siljish
      return this._shapeTarget(p, targetPoint);
    }

    // Jamoa to'pga ega: ochilib, bo'sh joyga yugurish
    let tx, tz, speed = 0.95;
    if (p.role === 'FWD') {
      const advanced = b.x * attackDir;
      tx = b.x + attackDir * 9.5;
      tz = p.slotZ * 0.9 + clamp(b.z * 0.18, -2.2, 2.2);
      if (advanced > HX - 16) {
        // Jarima maydoniga yugurish, uzoq ustunga
        tx = oppGoalX - attackDir * 5.0;
        tz = p.slotZ > 0 ? 3.2 : -3.2;
      } else if (advanced > 4) {
        tx = Math.max(tx, b.x + attackDir * 8);
      }
      tx = clamp(tx, -HX + 5, HX - 5);
      tz = clamp(tz, -HZ + 2.5, HZ - 2.5);
      speed = 1.07;
    } else if (p.role === 'MID') {
      tx = clamp(b.x - attackDir * 6.5, -HX + 12, HX - 10);
      tz = clamp(b.z * 0.32 + (p.slotZ - b.z) * 0.12, -8.5, 8.5);
      speed = 0.97;
    } else {
      const push = clamp(b.x * attackDir * 0.35, -2, 8);
      tx = clamp(p.slotX * attackDir + push * attackDir, -HX + 7, HX - 8);
      tz = clamp(p.slotZ * 0.8 + b.z * 0.22, -HZ + 3, HZ - 3);
      speed = 0.88;
    }

    // Hamjamoa bilan to'planib qolmaslik (bo'sh joyga ochilish)
    const rec = { x: tx, z: tz };
    for (const other of matesAll) {
      if (other === p) continue;
      const o = this._supportTargets.get(other.id);
      if (o && hypot(o.x - tx, o.z - tz) < 4.2) {
        const s = tz >= o.z ? 1 : -1;
        let nz = tz + s * 4.6;
        if (nz > HZ - 2.2 || nz < -HZ + 2.2) nz = tz - s * 4.6;
        tz = clamp(nz, -HZ + 2.2, HZ - 2.2);
        tx = clamp(tx + s * 1.5, -HX + 3, HX - 3);
        rec.x = tx; rec.z = tz;
      }
    }
    this._supportTargets.set(p.id, rec);
    return { x: tx, z: tz, speed };
  }

  _shapeTarget(p, targetPoint) {
    const b = this.ball;
    const attackDir = p.attackDir;
    const shift = clamp(b.x * attackDir * 0.45, -7, 8.5);
    let tx = p.slotX * attackDir + shift * attackDir;
    let tz = p.slotZ * 0.78 + clamp(b.z * 0.28, -5, 5);
    if (p.role === 'FWD') {
      tx = p.slotX * attackDir + shift * attackDir * 0.9;
      tz = p.slotZ * 0.85 + b.z * 0.16;
    }
    tx = clamp(tx, -HX + 4.5, HX - 4.5);
    tz = clamp(tz, -HZ + 2.2, HZ - 2.2);

    // To'pdan uzoqroq turish, to'plangan masofa
    const rec = { x: tx, z: tz };
    const mates = this.players.filter((q) => q.team === p.team && !q.isGK && q !== p);
    for (const other of mates) {
      const o = this._supportTargets.get(other.id);
      if (o && hypot(o.x - tx, o.z - tz) < 4.0) {
        const s = tz >= o.z ? 1 : -1;
        let nz = tz + s * 4.4;
        if (nz > HZ - 2 || nz < -HZ + 2) nz = tz - s * 4.4;
        tz = clamp(nz, -HZ + 2, HZ - 2);
        rec.z = tz;
      }
    }
    this._supportTargets.set(p.id, rec);
    return { x: tx, z: tz, speed: 0.86 };
  }

  // -------------------------------------------------------------------------
  // AI: to'p bilan
  // -------------------------------------------------------------------------

  _aiOnBall(p, dt) {
    const cfg = this.ai;
    const oppGoalX = HX * p.attackDir;
    const dGoal = hypot(oppGoalX - p.x, p.z);
    const nearestOpp = this._nearestOpponent(p);
    const pressure = nearestOpp ? nearestOpp.d : 99;

    if (p.aiTimer <= 0) {
      p.aiTimer = cfg.react * (0.72 + this.rng() * 0.56);
      p.aiLaneTimer = 0;

      // 1) Zarba berish
      const angleOk = Math.abs(p.z) < 13.5 || dGoal < 12;
      if (dGoal < cfg.shootRange && angleOk) {
        let chance = dGoal < 11.5 ? cfg.shootClose : dGoal < 16.5 ? cfg.shootMid : cfg.shootFar;
        if (pressure < 2.2) chance += 0.14;
        if (p.holdTime > 4.0) chance = Math.max(chance, 0.55);
        if (this.rng() < chance) {
          this.shoot(p, cfg.shootPower + this.rng() * 0.16, { user: false });
          return;
        }
      }

      // 2) Pas: faqat oldinga, bo'sh jamoadoshga. Bosim bo'lsa tezroq uzatadi.
      const underPressure = pressure < 2.9 || p.holdTime > 3.3;
      const mate = this.findPassTarget(p, 0, 0, { ai: true });
      if (mate) {
        const progress = (mate.x - p.x) * p.attackDir;
        const lane = this._laneClearance(p, mate);
        const mateOpen = this._nearestOpponent(mate).d;
        const goodOption = progress > 5.5 && lane > 2.2 && mateOpen > 2.8;
        let passChance = 0;
        if (underPressure) passChance = p.holdTime > 3.8 ? 0.95 : 0.86;
        else if (goodOption) passChance = cfg.passWill * 0.5;
        if (this.rng() < passChance) {
          this._passToMate(p, mate, cfg.passError);
          return;
        }
      } else if (pressure < 1.5 && p.holdTime > 0.6) {
        // Oldinda bo'sh jamoadosh yo'q, raqib yaqin: maydon bo'ylab uzatma
        const sideZ = p.z > 0 ? -1 : 1;
        const ang = Math.atan2(sideZ * 5 + (this.rng() * 2 - 1) * 4, p.attackDir * 24);
        const sp = 25.5;
        this._releaseBall(p, Math.cos(ang) * sp, Math.sin(ang) * sp, 2.2, 0.34, 0.45);
        p.kickTimer = 0.26;
        p.holdTime = 0;
        this.emit('kick', { power: 0.6, clearance: true });
        return;
      }

      // 3) Dribling yo'nalishi
      let laneOffset = (this.rng() * 2 - 1) * 3.8;
      if (nearestOpp && nearestOpp.d < 4.6) {
        const side = p.z >= nearestOpp.p.z ? 1 : -1;
        laneOffset += side * 3.6;
      }
      if (Math.abs(p.z) > HZ - 5) laneOffset -= Math.sign(p.z) * 4.2;
      p.aiLane = clamp(laneOffset, -6.5, 6.5);
    }

    // Dribling maqsadi: darvoza tomon, yaqin raqibni chetlab o'tish
    const dGoal2 = hypot(oppGoalX - p.x, p.z);
    let tz = clamp(p.z + p.aiLane, -GW - 1.4, GW + 1.4);
    if (dGoal2 < 17) tz = clamp(p.z * 0.75 + p.aiLane * 0.55, -GW - 0.3, GW + 0.3);
    if (nearestOpp && nearestOpp.d < 2.8) {
      const side = p.z >= nearestOpp.p.z ? 1 : -1;
      tz = clamp(p.z + side * 4.6, -HZ + 3, HZ - 3);
    }
    let tx = oppGoalX;
    if (Math.abs(tz - p.z) > 2.8) tx = p.x + p.attackDir * 4.5;
    const open = pressure > 2.7;
    const sprintMul = open ? cfg.dribbleSprint : pressure > 1.6 ? 1.09 : 0.97;
    const speed = p.baseSpeed * cfg.aiSpeed * sprintMul;
    this._steer(p, tx, tz, speed, dt, 10);
  }

  _nearestOpponent(p) {
    let best = null;
    let bd = Infinity;
    for (const q of this.players) {
      if (q.team === p.team || q.isGK) continue;
      const d = hypot(q.x - p.x, q.z - p.z);
      if (d < bd) { bd = d; best = q; }
    }
    return { p: best, d: bd };
  }

  // -------------------------------------------------------------------------
  // Darvozabonlar
  // -------------------------------------------------------------------------

  _updateGoalkeeper(p, dt) {
    const b = this.ball;
    const cfg = p.team === 0 ? HOME_GK : this.ai;
    const goalX = -HX * p.attackDir; // o'z darvozasi chizig'i
    const front = p.attackDir; // maydon markazi tomon yo'nalish
    const baseZ = clamp(b.z * 0.22, -0.9, 0.9);
    const speedMul = cfg.gkSpeed;

    // Darvozabon to'pni ushlab turibdi -> darvozani tark etmaslik va pas berish
    if (b.owner === p) {
      p.gkHold -= dt;
      this._steer(p, goalX + front * 2.2, clamp(baseZ, -1.6, 1.6), 4.2, dt, 10);
      if (p.gkHold <= 0) this._goalkeeperDistribute(p);
      return;
    }

    // To'p bo'sh yoki raqibda: zudlik bilan to'pga tashlanish shart emas
    const ballSpeed = hypot(b.vx, b.vz);
    let tx = goalX + front * 1.15;
    let tz = baseZ;

    if (!b.owner) {
      const inBoxX = (b.x - goalX) * front;
      const towardGoal = (goalX - b.x) * Math.sign(b.vx || 1) > 0 && b.vx * front < -0.5;
      if (ballSpeed > 12.5 && b.vx * front < -1) {
        // Zarba: to'p qayerga kelishini taxmin qilib, cheklangan masofada tashlanish
        const tGoal = (goalX - b.x) / b.vx;
        const crossZ = tGoal > 0 ? b.z + b.vz * tGoal : b.z;
        const shift = clamp((crossZ - baseZ) * 0.6, -1.45, 1.45);
        tz = baseZ + shift;
        p.gkDiveDir = Math.sign(shift);
        p.gkDiving = Math.abs(shift) > 0.45 ? 1 : 0;
      } else if (inBoxX > -0.8 && inBoxX < 7.5 && Math.abs(b.z) < 9 && ballSpeed < 11) {
        // Sekin to'p: maydon ichida to'pni olib ketish
        const oppNear = this._nearestOutfielder(b, p.team, p);
        if (oppNear > 1.4) {
          tx = clamp(b.x, goalX + front * 0.6, goalX + front * 5.2);
          tz = clamp(b.z, -GW - 0.6, GW + 0.6);
          p.gkDiving = 0;
        }
      } else {
        p.gkDiving = 0;
      }
    } else {
      p.gkDiving = 0;
    }

    const sp = p.baseSpeed * speedMul;
    this._steer(p, tx, tz, sp, dt, 11);
    // oldinga qarab turish
    p.dirX = front * 0.4;
    p.dirZ = clamp((b.z - p.z) * 0.4, -1, 1);
    const dl = hypot(p.dirX, p.dirZ) || 1;
    p.dirX /= dl; p.dirZ /= dl;
  }

  _nearestOutfielder(point, team, exclude) {
    let bd = Infinity;
    for (const q of this.players) {
      if (q.team !== team || q.isGK || q === exclude) continue;
      const d = hypot(q.x - point.x, q.z - point.z);
      if (d < bd) bd = d;
    }
    return bd;
  }

  _goalkeeperDistribute(p) {
    // Eng yaxshi bo'sh jamoadoshga pas yoki uzoq zarba
    let best = null, bestScore = -Infinity;
    for (const mate of this.players) {
      if (mate.team !== p.team || mate === p || mate.isGK) continue;
      const d = hypot(mate.x - p.x, mate.z - p.z);
      const opp = this._nearestOpponent(mate).d;
      const lane = this._laneClearance(p, mate);
      const progress = (mate.x - p.x) * p.attackDir;
      let score = progress * 0.14 + Math.min(opp, 7) * 0.55 + lane * 1.2 - d * 0.025;
      if (mate.role === 'DEF') score -= 1.2; // xavfsizroq, lekin oldinga pas afzal
      if (this.rng() < 0.35) score += this.rng() * 1.5;
      if (score > bestScore) { bestScore = score; best = mate; }
    }
    if (best) {
      this._passToMate(p, best, 0.035);
    } else {
      // Uzoq zarba (clearance)
      const angle = Math.atan2((this.rng() * 2 - 1) * 12 - p.z, p.attackDir * 28);
      this._releaseBall(p, Math.cos(angle) * 26, Math.sin(angle) * 26, 22, 0.34, 2.6);
      p.kickTimer = 0.25;
      this.emit('kick', { power: 0.7, gk: true });
    }
  }

  // -------------------------------------------------------------------------
  // To'p: pas, zarba, egalik, fizika
  // -------------------------------------------------------------------------

  _laneClearance(from, to) {
    // from -> to yo'nalishidagi raqiblarga eng kichik masofa (0..3)
    const dx = to.x - from.x, dz = to.z - from.z;
    const len = hypot(dx, dz) || 1;
    let best = 3;
    for (const q of this.players) {
      if (q.team === from.team) continue;
      const t = clamp(((q.x - from.x) * dx + (q.z - from.z) * dz) / (len * len), 0.12, 0.9);
      const px = from.x + dx * t, pz = from.z + dz * t;
      const d = hypot(q.x - px, q.z - pz);
      if (d < best) best = d;
    }
    return best;
  }

  findPassTarget(p, dirX = 0, dirZ = 0, opts = {}) {
    const dl = hypot(dirX, dirZ);
    const useDir = dl > 0.2;
    if (useDir) { dirX /= dl; dirZ /= dl; }
    let best = null, bestScore = -Infinity;
    for (const mate of this.players) {
      if (mate.team !== p.team || mate === p || mate.isGK) continue;
      const dx = mate.x - p.x, dz = mate.z - p.z;
      const d = hypot(dx, dz);
      if (d < 2.6 || d > 31) continue;
      const opp = this._nearestOpponent(mate).d;
      const lane = this._laneClearance(p, mate);
      const progress = (mate.x - p.x) * p.attackDir;
      if (opts.onlyForward && progress < 0.5) continue;
      let score = progress * 0.52 - d * 0.06 + Math.min(opp, 6.5) * 0.72 + (Math.min(lane, 3) - 1.5) * 1.55;
      if (opts.ai) {
        // AI faqat oldinga (yoki biroz oldinda turgan jamoadoshga) pas beradi
        if (progress < 1.2) continue;
        score += progress * 0.22 + this.rng() * 1.1;
      } else if (!useDir) {
        // Foydalanuvchi yo'nalish bermasa: oldinda bo'sh turgan jamoadoshga pas
        score += progress * 0.38 + (mate.role === 'FWD' ? 1.3 : mate.role === 'MID' ? 0.5 : -0.6);
      }
      if (useDir) {
        const dot = (dx * dirX + dz * dirZ) / d;
        if (dot < -0.45) continue;
        score += dot * 10.5;
      }
      if (score > bestScore) { bestScore = score; best = mate; }
    }
    if (best && opts.ai) {
      // Juda yomon variantni tanlamaslik
      if (bestScore < -2.2) return null;
    }
    return best;
  }

  findUserPassTarget(p, dirX = 0, dirZ = 0) {
    // Yo'nalish berilmasa, avval oldinda turgan jamoadosh qidiriladi
    if (hypot(dirX, dirZ) > 0.2) return this.findPassTarget(p, dirX, dirZ, { ai: false });
    return this.findPassTarget(p, 0, 0, { ai: false, onlyForward: true })
      || this.findPassTarget(p, 0, 0, { ai: false });
  }

  passFromUser(p, dirX, dirZ) {
    const mate = this.findUserPassTarget(p, dirX, dirZ);
    if (!mate) {
      // Oldinga oddiy uzatma
      const angle = Math.atan2((this.rng() * 2 - 1) * 4, p.attackDir * 10);
      this._releaseBall(p, Math.cos(angle) * 20, Math.sin(angle) * 20, 0, 0.028, 0.6);
      p.kickTimer = 0.24;
      this.emit('pass');
      return;
    }
    this._passToMate(p, mate, 0.028);
  }

  _passToMate(p, mate, errorRad) {
    const b = this.ball;
    const dx0 = mate.x - p.x, dz0 = mate.z - p.z;
    const d0 = hypot(dx0, dz0) || 1;
    const speed = clamp(d0 * 1.45 + 4.5, 15, 29);
    const flight = d0 / Math.max(speed * 0.82, 1);
    const lead = mate.isGK ? 0 : 0.72;
    let tx = mate.x + mate.vx * flight * lead;
    let tz = mate.z + mate.vz * flight * lead;
    tx = clamp(tx, -HX + 0.6, HX - 0.6);
    tz = clamp(tz, -HZ + 0.6, HZ - 0.6);
    let angle = Math.atan2(tz - p.z, tx - p.x);
    angle += (this.rng() * 2 - 1) * errorRad * clamp(d0 / 16, 0.55, 1.45);
    const vx = Math.cos(angle) * speed;
    const vz = Math.sin(angle) * speed;
    this._releaseBall(p, vx, vz, 0, 0.3, 0.58);
    p.kickTimer = 0.24;
    this.emit('pass', { from: p.id, to: mate.id, team: p.team });
  }

  /**
   * Zarba. opts.user bo'lsa, yo'nalish joystickdan (input.az) olinadi.
   * power: 0..1
   */
  shoot(p, power = 0.7, opts = {}) {
    power = clamp(power, 0.2, 1);
    const b = this.ball;
    const gx = HX * p.attackDir;
    const gk = this.players.find((q) => q.team !== p.team && q.isGK);
    let aimZ;
    if (opts.user) {
      const inp = this.input;
      if (Math.abs(inp.az) > 0.25) {
        aimZ = clamp(inp.az * GW * 0.82, -GW + 0.42, GW - 0.42);
      } else {
        // Darvozabondan uzoqroq burchakni tanlash
        const side = gk && gk.z > 0.15 ? -1 : 1;
        aimZ = side * GW * 0.64;
      }
      aimZ += (this.rng() - 0.5) * 0.35;
    } else {
      const side = gk && gk.z > 0.25 ? -1 : gk && gk.z < -0.25 ? 1 : (this.rng() < 0.5 ? -1 : 1);
      aimZ = side * GW * (0.46 + this.rng() * 0.34);
    }
    aimZ = clamp(aimZ, -GW + 0.3, GW - 0.3);
    const dx = gx - p.x, dz = aimZ - p.z;
    const dGoal = hypot(dx, dz);
    const spread = opts.user ? 0.022 + (1 - power) * 0.045 : this.ai.shootSpread * (1.15 - 0.3 * power);
    const angle = Math.atan2(dz, dx) + (this.rng() * 2 - 1) * spread;
    const base = opts.user ? 25.5 : 23.5 + this.ai.shootPower * 3.5;
    const speed = base + 8.5 * power;
    const lift = 0.7 + power * 2.1 + (dGoal > 22 ? 0.9 : 0);
    // To'p o'yinchining oldida, yerdan biroz ko'tarilgan holda
    const bx = p.x + Math.cos(angle) * 0.55;
    const bz = p.z + Math.sin(angle) * 0.55;
    this._releaseBall(p, Math.cos(angle) * speed, Math.sin(angle) * speed, lift, 0.34, 0.42, { x: bx, z: bz, y: R + 0.04 });
    p.kickTimer = 0.3;
    p.holdTime = 0;
    this.emit('shot', { power, team: p.team });
  }

  _releaseBall(p, vx, vz, vy = 0, blockTime = 0.3, graceTime = 0.5, at = null) {
    const b = this.ball;
    const dir = hypot(vx, vz) || 1;
    b.owner = null;
    if (at) {
      b.x = at.x; b.z = at.z; b.y = at.y;
    } else {
      b.x = clamp(p.x + (vx / dir) * 0.62, -HX - 1, HX + 1);
      b.z = clamp(p.z + (vz / dir) * 0.62, -HZ - 0.5, HZ + 0.5);
      b.y = R;
    }
    b.vx = vx;
    b.vy = vy;
    b.vz = vz;
    b.lastTouchTeam = p.team;
    b.lastTouchPlayer = p;
    b.pickupBlock = { id: p.id, t: blockTime };
    p.grace = Math.max(p.grace, graceTime);
    if (this.activeUser === p) {
      this.userCharge = 0;
      this._prevCharging = false;
    }
  }

  _updateBall(dt) {
    const b = this.ball;
    if (b.owner) {
      this._dribbleBall(b.owner, dt);
      this._resolveTackles(dt);
      if (this.ball.owner !== b.owner) {
        // to'p qo'lga kiritildi
      }
      this._checkGoalkeeperClaims();
      this._checkGoal();
      return;
    }

    // Erkin to'p fizikasi
    this._integrateFreeBall(dt);
    this._checkGoal();
    if (this.state === 'goal') return;

    this._checkGoalkeeperClaims();
    if (this.state === 'goal') return;
    this._resolvePickups();
    this._checkOutOfBounds();
  }

  _dribbleBall(p, dt) {
    const b = this.ball;
    if (p.isGK) {
      b.x = p.x + p.dirX * 0.32;
      b.z = p.z + p.dirZ * 0.32;
      b.y = 0.92;
      b.vx = p.vx; b.vz = p.vz; b.vy = 0;
      return;
    }
    const sway = Math.sin(p.animTime * 0.9) * 0.07;
    const tx = p.x + p.dirX * 0.8 + (-p.dirZ) * sway;
    const tz = p.z + p.dirZ * 0.8 + p.dirX * sway;
    const k = 1 - Math.exp(-20 * dt);
    b.x += (tx - b.x) * k;
    b.z += (tz - b.z) * k;
    b.y = R;
    b.vx = p.vx;
    b.vy = 0;
    b.vz = p.vz;
    b.lastTouchTeam = p.team;
    b.lastTouchPlayer = p;
  }

  _integrateFreeBall(dt) {
    const b = this.ball;
    const speed = hypot(b.vx, b.vz);

    // To'p ustuni va to'singa urilishi
    this._collideGoalFrame(dt);

    // Havo / yer
    if (b.y > R + 0.001 || b.vy > 0) {
      b.vy -= 17.5 * dt;
      b.y += b.vy * dt;
      if (b.y <= R) {
        b.y = R;
        if (Math.abs(b.vy) > 1.6) {
          b.vy = -b.vy * 0.52;
          b.vx *= 0.9;
          b.vz *= 0.9;
        } else {
          b.vy = 0;
        }
      }
    } else {
      b.y = R;
      b.vy = 0;
    }

    // Dumalash ishqalanishi
    if (b.y <= R + 0.02) {
      const f = Math.exp(-0.38 * dt);
      b.vx *= f;
      b.vz *= f;
    } else {
      const f = Math.exp(-0.06 * dt);
      b.vx *= f;
      b.vz *= f;
    }
    if (hypot(b.vx, b.vz) < 0.08) {
      b.vx = 0; b.vz = 0;
    }

    b.x += b.vx * dt;
    b.z += b.vz * dt;
    if (speed > 0.0001) {
      // Renderer uchun aylanish ma'lumoti
      b.spin = (b.spin || 0) + speed * dt;
    }
  }

  _collideGoalFrame() {
    const b = this.ball;
    const postR = 0.1;
    // To'p darvoza ustunlari yaqinida bo'lsa
    if (Math.abs(b.x) > HX - 1.2 && Math.abs(b.z) < GW + 1.2) {
      for (const side of [-1, 1]) {
        const gx = side * HX;
        for (const zs of [-1, 1]) {
          const pz = zs * GW;
          const dx = b.x - gx, dz = b.z - pz;
          const d = hypot(dx, dz);
          const rr = R + postR;
          if (d < rr && d > 0.0001 && b.y < GH + 0.2) {
            const nx = dx / d, nz = dz / d;
            b.x = gx + nx * rr;
            b.z = pz + nz * rr;
            const vn = b.vx * nx + b.vz * nz;
            if (vn < 0) {
              b.vx -= (1 + 0.68) * vn * nx;
              b.vz -= (1 + 0.68) * vn * nz;
              this._postPing();
            }
          }
        }
        // To'sin (crossbar): y = GH, x = gx, |z| <= GW
        if (Math.abs(b.x - gx) < R + postR && Math.abs(b.z) < GW && Math.abs(b.y - GH) < R + postR) {
          const nx = b.x >= gx ? 1 : -1;
          const ny = b.y >= GH ? 1 : -1;
          if (Math.abs(b.y - GH) < Math.abs(b.x - gx)) {
            b.y = GH + ny * (R + postR);
            if (b.vy * ny < 0) b.vy = -b.vy * 0.62;
          } else {
            b.x = gx + nx * (R + postR);
            if (b.vx * nx < 0) b.vx = -b.vx * 0.62;
          }
          this._postPing();
        }
      }
    }
  }

  _postPing() {
    if (this._postCooldown > 0) return;
    this._postCooldown = 0.35;
    this.emit('post');
  }

  _checkGoal() {
    const b = this.ball;
    if (b.owner) return;
    let scoringTeam = -1;
    if (b.x > HX + 0.08 && Math.abs(b.z) < GW - 0.02 && b.y < GH - 0.02) scoringTeam = 0;
    else if (b.x < -HX - 0.08 && Math.abs(b.z) < GW - 0.02 && b.y < GH - 0.02) scoringTeam = 1;
    if (scoringTeam < 0) return;

    this.score[scoringTeam] += 1;
    this.scoringSide = scoringTeam === 0 ? 1 : -1;
    this.state = 'goal';
    this.restartTimer = 2.7;
    this.goalInfo = {
      team: scoringTeam,
      teamName: this.teams[scoringTeam].name,
      scorer: b.lastTouchPlayer ? b.lastTouchPlayer.name : '',
      scorerNumber: b.lastTouchPlayer ? b.lastTouchPlayer.number : 0,
      ownGoal: b.lastTouchTeam !== scoringTeam,
      minute: Math.min(this.halfDuration, Math.floor(this.elapsed)),
      half: this.half,
      score: [...this.score],
    };
    this.ball.owner = null;
    this.kickoffTeam = 1 - scoringTeam;
    this.userCharge = 0;
    this._prevCharging = false;
    this.emit('whistle', { kind: 'short' });
    this.emit('goal', { ...this.goalInfo });
  }

  _goalStep(dt) {
    this.restartTimer -= dt;
    this._tickTimers(dt);
    // O'yinchilar sekinlashadi
    for (const p of this.players) {
      p.vx += (0 - p.vx) * Math.min(1, 8 * dt);
      p.vz += (0 - p.vz) * Math.min(1, 8 * dt);
    }
    this._updateAnim(dt);
    const b = this.ball;
    if (!b.owner) {
      // To'r ichida to'xtash
      const side = this.scoringSide;
      if (b.x * side > HX) {
        const back = HX + FIELD.goalDepth - R;
        if (b.x * side > back) {
          b.x = side * back;
          b.vx = -side * Math.abs(b.vx) * 0.18;
        }
        const limZ = GW - R - 0.03;
        if (Math.abs(b.z) > limZ) {
          b.z = Math.sign(b.z) * limZ;
          b.vz *= -0.25;
        }
        const roof = GH - R - 0.03;
        if (b.y > roof) {
          b.y = roof;
          b.vy = -Math.abs(b.vy) * 0.25;
        }
        // to'rda kuchli sekinlashuv
        const damp = Math.exp(-2.8 * dt);
        b.vx *= damp; b.vz *= damp;
      }
      this._integrateFreeBall(dt);
    }
    if (this.restartTimer <= 0) {
      this.state = 'playing';
      this.goalInfo = null;
      this.kickoff(this.kickoffTeam);
      this.emit('kickoff', { team: this.kickoffTeam, half: this.half });
    }
  }

  _checkGoalkeeperClaims() {
    const b = this.ball;
    if (b.owner && b.owner.isGK) return;
    for (const gk of this.players) {
      if (!gk.isGK) continue;
      const goalX = -HX * gk.attackDir;
      const cfg = gk.team === 0 ? HOME_GK : this.ai;
      const dBall = hypot(b.x - gk.x, b.z - gk.z);
      const speed = hypot(b.vx, b.vz);
      const slow = speed < 12.5;
      // To'p egasi bo'lsa, faqat raqib egasi yaqin kelganda ushlay oladi
      if (b.owner) {
        if (b.owner.team === gk.team) continue;
        if (dBall < 1.25 && Math.abs(b.x - goalX) < 8 && gk.tackleCooldown <= 0) {
          this._goalkeeperClaim(gk, 'catch');
        }
        continue;
      }
      if (b.pickupBlock && b.pickupBlock.id === gk.id) continue;
      if (Math.abs(b.x - goalX) > 9.5 || Math.abs(b.z) > GW + 1.6) continue;
      if (b.y > 2.25) continue;
      const reach = slow ? cfg.gkCollectReach : cfg.gkSaveReach;
      if (dBall < reach) {
        const wasShot = !slow;
        this._goalkeeperClaim(gk, wasShot ? 'save' : 'collect');
        return;
      }
    }
  }

  _goalkeeperClaim(gk, mode) {
    const b = this.ball;
    if (b.owner) {
      const old = b.owner;
      old.stunTimer = 0.3;
      old.holdTime = 0;
    }
    b.owner = gk;
    b.vx = 0; b.vz = 0; b.vy = 0; b.y = 0.92;
    b.lastTouchTeam = gk.team;
    b.lastTouchPlayer = gk;
    b.pickupBlock = null;
    gk.grace = 0.85;
    gk.tackleCooldown = 0.9;
    gk.gkHold = 0.75;
    gk.holdTime = 0;
    gk.gkDiving = 0;
    if (this.activeUser === gk) this.updateActiveUser(true);
    if (mode === 'save') this.emit('save', { team: gk.team });
    else this.emit('collect', { team: gk.team });
  }

  _resolvePickups() {
    const b = this.ball;
    if (b.owner) return;
    const candidates = [];
    for (const p of this.players) {
      if (p.stunTimer > 0.12) continue;
      if (b.pickupBlock && b.pickupBlock.id === p.id) continue;
      if (p.isGK) continue; // GK lar alohida tekshiriladi
      const inSlide = p.slideTimer > 0;
      const reach = inSlide ? 1.5 : 1.12;
      const d = hypot(p.x - b.x, p.z - b.z);
      if (d < reach && b.y < 1.08) candidates.push({ p, d });
    }
    if (!candidates.length) return;
    candidates.sort((a, c) => a.d - c.d);
    const p = candidates[0].p;
    this._giveBall(p);
  }

  _giveBall(p) {
    const b = this.ball;
    b.owner = p;
    b.vx = 0; b.vz = 0; b.vy = 0; b.y = R;
    b.lastTouchTeam = p.team;
    b.lastTouchPlayer = p;
    b.pickupBlock = null;
    p.grace = 0.38;
    p.holdTime = 0;
    p.aiTimer = 0;
    p.aiLane = 0;
    if (p.slideTimer > 0) p.slideTimer = 0;
    p.slideCooldown = Math.max(p.slideCooldown, 0.25);
    if (p.team === 0 && !p.isGK) {
      this._setActiveUser(p);
    } else if (p.isGK) {
      p.gkHold = 0.7;
      p.grace = 0.8;
    }
  }

  _resolveTackles(dt) {
    const b = this.ball;
    const owner = b.owner;
    if (!owner) return;
    // Darvozabon to'pni ushlaganda raqib to'pni ola olmaydi
    if (owner.isGK) return;
    for (const opp of this.players) {
      if (opp.team === owner.team) continue;
      if (opp === owner) continue;
      if (opp.stunTimer > 0 || owner.grace > 0 || opp.tackleCooldown > 0) continue;
      const d = hypot(opp.x - owner.x, opp.z - owner.z);
      const isUser = opp === this.activeUser;
      const sliding = opp.slideTimer > 0;
      const isAwayAI = opp.team === 1;
      const userPressing = isUser && !!this.input.sprint && owner.team !== opp.team;
      let radius;
      if (sliding) radius = 1.6;
      else if (userPressing) radius = 1.35;
      else if (isUser) radius = 1.05;
      else if (opp.isGK) radius = 1.15;
      else radius = 0.95 + (isAwayAI ? this.ai.stealReach : 0.02);
      if (d > radius) continue;

      let rate;
      if (sliding) rate = 16;
      else if (opp.isGK) rate = 5;
      else if (userPressing) rate = 8.5;
      else if (isUser) rate = 2.9;
      else if (isAwayAI) rate = this.ai.stealRate;
      else rate = 1.85;

      const prob = 1 - Math.exp(-rate * dt);
      if (this.rng() < prob) {
        this._stealBall(opp, owner);
        return;
      }
    }
  }

  _stealBall(tackler, owner) {
    const b = this.ball;
    owner.stunTimer = 0.32;
    owner.holdTime = 0;
    owner.kickTimer = 0;
    owner.slideTimer = 0;
    b.owner = tackler;
    b.lastTouchTeam = tackler.team;
    b.lastTouchPlayer = tackler;
    b.pickupBlock = null;
    if (!tackler.isGK) {
      b.x = tackler.x + tackler.dirX * 0.7;
      b.z = tackler.z + tackler.dirZ * 0.7;
      b.y = R;
      b.vx = 0; b.vz = 0; b.vy = 0;
    }
    tackler.grace = 0.6;
    tackler.tackleCooldown = 0.85;
    tackler.holdTime = 0;
    tackler.aiTimer = 0;
    if (tackler.slideTimer > 0) tackler.slideTimer = Math.min(tackler.slideTimer, 0.12);
    if (tackler.isGK) {
      b.y = 0.92;
      tackler.gkHold = 0.75;
      tackler.grace = 0.85;
      this.emit('save', { team: tackler.team });
    } else {
      this.emit('tackle', { byUser: tackler === this.activeUser, team: tackler.team });
      if (tackler.team === 0) this._setActiveUser(tackler);
    }
  }

  // -------------------------------------------------------------------------
  // To'p maydon tashqarisiga chiqishi
  // -------------------------------------------------------------------------

  _checkOutOfBounds() {
    const b = this.ball;
    if (b.owner || this._outCooldown > 0) return;

    // Yon chiziq (throw-in)
    if (Math.abs(b.z) > HZ + R) {
      const sideZ = Math.sign(b.z) || 1;
      const awardTeam = 1 - (b.lastTouchTeam ?? 1);
      const px = clamp(b.x, -HX + 2.5, HX - 2.5);
      const takerZ = sideZ * (HZ - 1.1);
      this._restartAward(awardTeam, px, takerZ, px, takerZ, false);
      this.emit('out', { kind: 'throw', team: awardTeam, text: `Tashqaridan to'p · ${this.teams[awardTeam].name}` });
      return;
    }

    // Darvoza chizig'i orqasi (gol bo'lmasa): darvozadan zarba yoki burchak
    if (Math.abs(b.x) > HX + R) {
      const side = Math.sign(b.x) || 1;
      const attacker = side > 0 ? 0 : 1; // bu chiziqda hujum qiluvchi jamoa
      if ((b.lastTouchTeam ?? 1 - attacker) === attacker) {
        // Hujumchi oxirgi bo'lgan -> darvozadan zarba
        const defTeam = 1 - attacker;
        const gk = this.players.find((p) => p.team === defTeam && p.isGK);
        const px = clamp(gk.x + gk.dirX * 0.42, -HX + 1.2, HX - 1.2);
        const pz = gk.z;
        this._restartWithGoalkeeper(gk, px, pz);
        this.emit('out', { kind: 'goalkick', team: defTeam, text: `Darvozadan zarba · ${this.teams[defTeam].name}` });
      } else {
        // Burchak to'pi
        const sideZ = Math.sign(b.z) || (b.z === 0 ? 1 : Math.sign(b.z));
        const px = side * (HX - 0.95);
        const pz = sideZ * (HZ - 0.65);
        this._restartAward(attacker, px, pz, px, pz, true);
        this.emit('out', { kind: 'corner', team: attacker, text: `Burchak to'pi · ${this.teams[attacker].name}` });
      }
    }
  }

  _restartAward(team, ballX, ballZ, playerX, playerZ, isCorner = false) {
    const b = this.ball;
    const mates = this.players.filter((p) => p.team === team && !p.isGK);
    mates.sort((a, c) => hypot(a.x - ballX, a.z - ballZ) - hypot(c.x - ballX, c.z - ballZ));
    const taker = mates[0];
    taker.x = clamp(playerX, -HX + 0.6, HX - 0.6);
    taker.z = clamp(playerZ, -HZ + 0.6, HZ - 0.6);
    taker.vx = 0; taker.vz = 0;
    taker.stunTimer = 0;
    taker.slideTimer = 0;
    taker.dirX = 0; taker.dirZ = 0;
    taker.tackleCooldown = 0.6;
    taker.grace = 0.95;
    taker.holdTime = 0;
    taker.aiTimer = 0;
    taker.aiLane = 0;
    // To'pni o'yinchining oldiga qo'yamiz
    const inwardX = isCorner ? -Math.sign(taker.x) * 0.7 : 0;
    const inwardZ = -Math.sign(taker.z) * 0.7;
    b.owner = taker;
    b.x = clamp(ballX + inwardX, -HX + 0.3, HX - 0.3);
    b.z = clamp(ballZ + inwardZ, -HZ + 0.3, HZ - 0.3);
    b.y = R;
    b.vx = 0; b.vy = 0; b.vz = 0;
    b.pickupBlock = null;
    b.lastTouchTeam = team;
    b.lastTouchPlayer = taker;
    taker.dirX = inwardX || (isCorner ? 0 : 1);
    taker.dirZ = inwardZ || (isCorner ? 0 : 0);
    const dl = hypot(taker.dirX, taker.dirZ) || 1;
    taker.dirX /= dl; taker.dirZ /= dl;
    this._outCooldown = 0.4;
    this.updateActiveUser(true);
  }

  _restartWithGoalkeeper(gk, ballX, ballZ) {
    const b = this.ball;
    gk.vx = 0; gk.vz = 0;
    gk.x = clamp(ballX, -HX + 1, HX - 1);
    gk.z = clamp(ballZ, -HZ + 1, HZ - 1);
    gk.stunTimer = 0;
    gk.slideTimer = 0;
    gk.grace = 0.95;
    gk.tackleCooldown = 0.6;
    gk.gkHold = 0.55;
    gk.dirX = gk.attackDir; gk.dirZ = 0;
    b.owner = gk;
    b.x = gk.x + gk.dirX * 0.32;
    b.z = gk.z;
    b.y = 0.92;
    b.vx = 0; b.vy = 0; b.vz = 0;
    b.pickupBlock = null;
    b.lastTouchTeam = gk.team;
    b.lastTouchPlayer = gk;
    this._outCooldown = 0.4;
    this.updateActiveUser(true);
  }
}
