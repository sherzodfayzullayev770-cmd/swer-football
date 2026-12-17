// SWER Football — asosiy o'yin: Three.js sahnasi, kamera, HUD, boshqaruv
import * as THREE from 'three';
import { Match, FIELD, DIFFICULTIES } from './sim.js';
import { TEAMS, getTeam } from './teams.js';
import { SoundEngine } from './audio.js';
import { buildStadium } from './stadium.js';
import {
  createPlayerVisual, updatePlayerVisual, createBallVisual, createUserMarker, createPassMarker,
} from './players3d.js';

const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

const app = {
  view: 'menu',
  sim: null,
  models: new Map(),
  selectedTeam: 'sherzod',
  difficulty: 'normal',
  halfDuration: 90,
  camCfg: { fov: 45, y: 18.5, z: 33, xFactor: 0.7, zFactor: 0.9, lookY: 1.0 },
  menuFov: 46,
  menuT: 0,
  shake: 0,
  goalCam: null,
  goalTimer: null,
  toastTimer: null,
  hudCache: {},
  hudTimer: 0,
  lastResult: null,
  touch: false,
  stats: { pass: 0, shot: 0, goal: 0, tackle: 0, save: 0, out: 0, slide: 0, halftime: 0, fulltime: 0 },
};

const sounds = new SoundEngine();

let renderer, scene, camera, stadium, ballMesh, userMarker, passMarker, playerGroup;
const camPos = new THREE.Vector3(0, 15, 36);
const camLook = new THREE.Vector3(0, 1.2, 0);
const tmpV = new THREE.Vector3();
const tmpV2 = new THREE.Vector3();
const spinAxis = new THREE.Vector3();

// Boshqaruv holati
const input = {
  keys: new Set(),
  stickPointerId: null,
  stickAx: 0,
  stickAz: 0,
  touchSprint: false,
  touchShoot: false,
  keySprint: false,
  keyShoot: false,
  passQueued: false,
  tackleQueued: false,
};

// ---------------------------------------------------------------------------
// Ishga tushirish
// ---------------------------------------------------------------------------

function boot() {
  try {
    detectTouch();
    setupRenderer();
    setupScene();
    setupUI();
    resize();
    hideLoading();
    requestAnimationFrame(loop);
  } catch (err) {
    showFatal(err);
  }
}

function detectTouch() {
  const coarse = window.matchMedia('(hover: none), (pointer: coarse)').matches;
  const noFine = !window.matchMedia('(any-pointer: fine)').matches;
  app.touch = coarse || (navigator.maxTouchPoints > 0 && noFine);
  if (app.touch) document.body.classList.add('touch');
}

function showFatal(err) {
  console.error('SWER Football xatosi:', err);
  const el = $('fatal');
  if (el) {
    el.classList.remove('hidden');
    el.textContent = "3D sahifani ishga tushirib bo'lmadi. Brauzeringiz WebGL ni qo'llab-quvvatlashini tekshiring va sahifani yangilang.";
  }
  const loading = $('loading');
  if (loading) loading.classList.add('hidden');
  if (window.__SWER__) window.__SWER__.fatal = String(err && err.message ? err.message : err);
}

function hideLoading() {
  const loading = $('loading');
  if (loading) loading.classList.add('hidden');
}

function setupRenderer() {
  const canvas = $('scene');
  renderer = new THREE.WebGLRenderer({ canvas, antialias: !app.touch, powerPreference: 'high-performance', alpha: false });
  renderer.setPixelRatio(app.touch ? 1 : Math.min(window.devicePixelRatio || 1, 1.25));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = app.touch ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = app.touch ? 1.0 : 1.15;
  renderer.shadowMap.enabled = !app.touch;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
}

function setupScene() {
  scene = new THREE.Scene();
  scene.background = new THREE.Color('#9fd0ff');
  scene.fog = app.touch ? null : new THREE.FogExp2('#cfe2f7', 0.0018);

  camera = new THREE.PerspectiveCamera(46, 1, 0.1, 420);
  camera.position.copy(camPos);
  camera.lookAt(camLook);

  stadium = buildStadium(scene, { lowDetail: app.touch });
  if (stadium && stadium.key) {
    stadium.key.castShadow = !app.touch;
    if (!app.touch) stadium.key.shadow.mapSize.set(512, 512);
  }

  ballMesh = createBallVisual();
  ballMesh.position.set(0, FIELD.ballRadius, 0);
  scene.add(ballMesh);

  playerGroup = new THREE.Group();
  scene.add(playerGroup);

  userMarker = createUserMarker();
  userMarker.group.visible = false;
  scene.add(userMarker.group);

  passMarker = createPassMarker();
  scene.add(passMarker.group);
}

// ---------------------------------------------------------------------------
// Kamera
// ---------------------------------------------------------------------------

function computeCameraConfig(w, h) {
  const aspect = w / Math.max(1, h);
  if (aspect >= 1.6) {
    return { fov: 34, y: 15.4, z: 26.5, xFactor: 0.66, zFactor: 0.9, lookY: 0.85 };
  }
  if (aspect >= 1.1) {
    return { fov: 36, y: 16.8, z: 29.5, xFactor: 0.66, zFactor: 0.9, lookY: 0.85 };
  }
  const t = clamp((1.1 - aspect) / 0.64, 0, 1);
  return {
    fov: 36 + 4 * t,
    y: 17.4 + 5.6 * t,
    z: 31 + 10 * t,
    xFactor: 0.68 + 0.12 * t,
    zFactor: 0.9 - 0.08 * t,
    lookY: 0.85 + 0.6 * t,
  };
}

function resize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setPixelRatio(app.touch ? 1 : Math.min(window.devicePixelRatio || 1, 1.25));
  renderer.setSize(w, h, false);
  camera.aspect = w / Math.max(1, h);
  app.camCfg = computeCameraConfig(w, h);
  camera.updateProjectionMatrix();
}

function snapCameraToMatch() {
  const cfg = app.camCfg;
  const sim = app.sim;
  if (!sim) return;
  const b = sim.ball;
  camPos.set(clamp(b.x * cfg.xFactor, -FIELD.halfX + 2, FIELD.halfX - 2), cfg.y, cfg.z);
  camLook.set(camPos.x, cfg.lookY, clamp(b.z * cfg.zFactor, -21, 21));
  if (Math.abs(camera.fov - cfg.fov) > 0.01) {
    camera.fov = cfg.fov;
    camera.updateProjectionMatrix();
  }
  camera.position.copy(camPos);
  camera.lookAt(camLook);
}

function updateMenuCamera(dt) {
  app.menuT += dt;
  const a = Math.sin(app.menuT * 0.11) * 0.5;
  const px = Math.sin(a) * 37;
  const pz = 13 + Math.cos(a) * 25;
  const py = 13.2 + Math.sin(app.menuT * 0.17) * 1.2;
  const k = 1 - Math.exp(-1.8 * dt);
  camPos.lerp(tmpV.set(px, py, pz), k);
  camLook.lerp(tmpV2.set(0, 1.4, 0), k * 1.2);
  if (Math.abs(camera.fov - app.menuFov) > 0.01) {
    camera.fov = app.menuFov;
    camera.updateProjectionMatrix();
  }
  camera.position.copy(camPos);
  camera.lookAt(camLook);

  // Menyuda to'p markazda turadi
  ballMesh.position.set(0, FIELD.ballRadius, 0);
  ballMesh.rotation.y += dt * 0.6;
  userMarker.group.visible = false;
  passMarker.group.visible = false;
}

function updateMatchCamera(dt, snap = false) {
  const sim = app.sim;
  if (!sim) return;
  if (sim.state === 'goal' && app.goalCam) {
    const gc = app.goalCam;
    const k = snap ? 1 : 1 - Math.exp(-2.2 * dt);
    camPos.x += (gc.x - camPos.x) * k;
    camPos.y += (gc.y - camPos.y) * k;
    camPos.z += (gc.z - camPos.z) * k;
    if (Math.abs(camera.fov - gc.fov) > 0.01) {
      camera.fov = gc.fov;
      camera.updateProjectionMatrix();
    }
    camera.position.copy(camPos);
    camera.lookAt(gc.lookX, gc.lookY, gc.lookZ);
    return;
  }
  app.goalCam = null;
  const cfg = app.camCfg;
  const b = sim.ball;
  const leadX = b.x + clamp(b.vx * 0.12, -2.4, 2.4);
  const targetX = clamp(leadX * cfg.xFactor, -FIELD.halfX + 1, FIELD.halfX - 1);
  const kPos = snap ? 1 : 1 - Math.exp(-3.8 * dt);
  camPos.x += (targetX - camPos.x) * kPos;
  camPos.y += (cfg.y - camPos.y) * kPos;
  camPos.z += (cfg.z - camPos.z) * kPos;

  const lookTX = camPos.x + clamp(b.vx * 0.05, -1.2, 1.2);
  const lookTZ = clamp(b.z * cfg.zFactor + clamp(b.vz * 0.04, -0.8, 0.8), -21, 21);
  const kLook = snap ? 1 : 1 - Math.exp(-5.0 * dt);
  camLook.x += (lookTX - camLook.x) * kLook;
  camLook.y += (cfg.lookY - camLook.y) * kLook;
  camLook.z += (lookTZ - camLook.z) * kLook;

  if (Math.abs(camera.fov - cfg.fov) > 0.01) {
    camera.fov = cfg.fov;
    camera.updateProjectionMatrix();
  }
  camera.position.copy(camPos);
  camera.lookAt(camLook);
  if (app.shake > 0.001) {
    camera.position.x += (Math.random() - 0.5) * app.shake;
    camera.position.y += (Math.random() - 0.5) * app.shake * 0.6;
    app.shake *= Math.exp(-7 * dt);
  }
}

function addShake(amount) {
  app.shake = Math.min(0.55, Math.max(app.shake, amount));
}

// ---------------------------------------------------------------------------
// UI: boshlash ekrani
// ---------------------------------------------------------------------------

function opponentFor(teamId) {
  const idx = TEAMS.findIndex((t) => t.id === teamId);
  return TEAMS[(idx + 1) % TEAMS.length];
}

function renderTeamGrid() {
  const grid = $('teamGrid');
  grid.innerHTML = TEAMS.map((t) => `
    <button type="button" class="team-card${t.id === app.selectedTeam ? ' active' : ''}" data-team="${t.id}"
      style="--c1:${t.primary};--c2:${t.secondary};" aria-pressed="${t.id === app.selectedTeam}">
      <span class="jersey style-${t.style}"><span>9</span></span>
      <span class="team-info"><strong>${t.name}</strong><span>${t.city}</span></span>
      <span class="team-check">✓</span>
    </button>`).join('');
  $('opponentNote').textContent = `Raqib: ${opponentFor(app.selectedTeam).name}`;
}

function selectTeam(teamId) {
  if (!TEAMS.some((t) => t.id === teamId)) return;
  app.selectedTeam = teamId;
  for (const el of document.querySelectorAll('.team-card')) {
    const on = el.dataset.team === teamId;
    el.classList.toggle('active', on);
    el.setAttribute('aria-pressed', String(on));
  }
  $('opponentNote').textContent = `Raqib: ${opponentFor(teamId).name}`;
  sounds.ui();
}

function setupUI() {
  renderTeamGrid();

  $('teamGrid').addEventListener('click', (e) => {
    const card = e.target.closest('.team-card');
    if (card) selectTeam(card.dataset.team);
  });

  $('difficultySeg').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-diff]');
    if (!btn) return;
    app.difficulty = btn.dataset.diff;
    for (const b of $('difficultySeg').querySelectorAll('.seg-btn')) b.classList.toggle('active', b === btn);
    sounds.ui();
  });

  $('durationSeg').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-dur]');
    if (!btn) return;
    app.halfDuration = Number(btn.dataset.dur) || 90;
    for (const b of $('durationSeg').querySelectorAll('.seg-btn')) b.classList.toggle('active', b === btn);
    sounds.ui();
  });

  $('startBtn').addEventListener('click', () => {
    sounds.unlock();
    sounds.ui();
    startMatch();
  });
  $('secondHalfBtn').addEventListener('click', () => {
    if (!app.sim) return;
    sounds.unlock();
    sounds.ui();
    const ok = app.sim.startSecondHalf();
    if (ok) {
      $('halfOverlay').classList.add('hidden');
      resetInputs(true);
      hideGoalOverlay();
      snapCameraToMatch();
      sounds.whistle('short');
      showToast('2-taym boshlandi!');
    }
  });
  $('replayBtn').addEventListener('click', () => {
    sounds.unlock();
    sounds.ui();
    startMatch();
  });
  $('menuBtn').addEventListener('click', () => {
    sounds.ui();
    goMenu();
  });

  // Ovoz tugmasi
  $('soundBtn').addEventListener('click', (e) => {
    e.stopPropagation();
    sounds.unlock();
    sounds.setMuted(!sounds.muted);
    const btn = $('soundBtn');
    btn.textContent = sounds.muted ? '🔇' : '🔊';
    btn.classList.toggle('off', sounds.muted);
  });

  document.addEventListener('pointerdown', () => sounds.unlock(), { passive: true });
  document.addEventListener('keydown', () => sounds.unlock(), { passive: true });
  $('app').addEventListener('contextmenu', (e) => e.preventDefault());

  setupJoystick();
  setupActionButtons();
  setupKeyboard();

  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', () => setTimeout(resize, 220));
  window.addEventListener('blur', () => resetInputs(false));
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) resetInputs(false);
  });
}

// ---------------------------------------------------------------------------
// Match hayotiy tsikli
// ---------------------------------------------------------------------------

function startMatch() {
  const homeTeam = getTeam(app.selectedTeam);
  const awayTeam = opponentFor(app.selectedTeam);
  const duration = [60, 90, 120].includes(app.halfDuration) ? app.halfDuration : 90;
  const difficulty = DIFFICULTIES[app.difficulty] ? app.difficulty : 'normal';

  app.sim = new Match({ homeTeam, awayTeam, difficulty, halfDuration: duration, rng: Math.random });
  app.hudCache = {};
  app.lastResult = null;
  app.shake = 0;
  app.menuT = 0;
  app.stats = { pass: 0, shot: 0, goal: 0, tackle: 0, save: 0, out: 0, slide: 0, halftime: 0, fulltime: 0 };

  rebuildPlayerModels();
  hideGoalOverlay();
  if (app.goalTimer) { clearTimeout(app.goalTimer); app.goalTimer = null; }

  $('startScreen').classList.add('hidden');
  $('halfOverlay').classList.add('hidden');
  $('fullOverlay').classList.add('hidden');
  $('controls').classList.remove('hidden');
  $('hud').classList.remove('hidden');
  $('powerWrap').classList.remove('show');
  $('toast').classList.remove('show');

  const homeDot = $('homeDot');
  const awayDot = $('awayDot');
  homeDot.style.setProperty('--dot', homeTeam.primary);
  awayDot.style.setProperty('--dot', awayTeam.primary);
  $('homeName').textContent = homeTeam.name.toUpperCase();
  $('awayName').textContent = awayTeam.name.toUpperCase();

  // Overlay matnlariga jamoa nomlari
  $('halfHomeName').textContent = homeTeam.name;
  $('halfAwayName').textContent = awayTeam.name;
  $('fullHomeName').textContent = homeTeam.name;
  $('fullAwayName').textContent = awayTeam.name;

  app.view = 'match';
  input.keys.clear();
  input.passQueued = false;
  input.tackleQueued = false;
  if (app.sim) app.sim.drainEvents();
  snapCameraToMatch();
  updateHud(true);
  showToast('1-taym boshlandi! Omad, ' + homeTeam.names[4] + '!');
}

function goMenu() {
  clearPlayerModels();
  app.sim = null;
  app.view = 'menu';
  app.menuT = 0;
  app.lastResult = null;
  hideGoalOverlay();
  resetInputs(true);
  $('hud').classList.add('hidden');
  $('controls').classList.add('hidden');
  $('halfOverlay').classList.add('hidden');
  $('fullOverlay').classList.add('hidden');
  $('startScreen').classList.remove('hidden');
  $('powerWrap').classList.remove('show');
  $('toast').classList.remove('show');
  $('teamGrid').querySelectorAll('.team-card').forEach((el) => {
    const on = el.dataset.team === app.selectedTeam;
    el.classList.toggle('active', on);
    el.setAttribute('aria-pressed', String(on));
  });
  $('opponentNote').textContent = `Raqib: ${opponentFor(app.selectedTeam).name}`;
}

function rebuildPlayerModels() {
  clearPlayerModels();
  const sim = app.sim;
  for (const p of sim.players) {
    const team = sim.teams[p.team];
    const m = createPlayerVisual(p, team);
    playerGroup.add(m.root);
    app.models.set(p.id, m);
  }
}

function clearPlayerModels() {
  for (const m of app.models.values()) {
    playerGroup.remove(m.root);
    m.root.traverse((o) => {
      if (o.isMesh) {
        if (o.geometry && !o.geometry.userData?.cached) o.geometry.dispose();
        if (o.material) {
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          for (const mt of mats) mt.dispose();
        }
      }
    });
  }
  app.models.clear();
}

// ---------------------------------------------------------------------------
// Kiritish: joystick, tugmalar, klaviatura
// ---------------------------------------------------------------------------

function stickUpdate(e) {
  const base = $('stickBase');
  const knob = $('stickKnob');
  const r = input.stickRect || base.getBoundingClientRect();
  const cx = r.left + r.width / 2;
  const cy = r.top + r.height / 2;
  let dx = e.clientX - cx;
  let dy = e.clientY - cy;
  const maxR = r.width * 0.34;
  const d = Math.hypot(dx, dy);
  if (d > maxR) { dx = (dx / d) * maxR; dy = (dy / d) * maxR; }
  let nx = dx / maxR;
  let nz = dy / maxR;
  const m = Math.hypot(nx, nz);
  if (m < 0.14) {
    nx = 0; nz = 0; dx = 0; dy = 0;
  } else {
    const scaled = Math.min(1, (m - 0.06) / 0.94);
    nx = (nx / m) * scaled;
    nz = (nz / m) * scaled;
    dx = (dx / m) * scaled;
    dy = (dy / m) * scaled;
  }
  input.stickAx = nx;
  input.stickAz = nz;
  knob.style.transform = `translate(calc(-50% + ${dx.toFixed(1)}px), calc(-50% + ${dy.toFixed(1)}px))`;
}

function setupJoystick() {
  const zone = $('stickZone');
  const knob = $('stickKnob');

  zone.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (input.stickPointerId !== null) return;
    input.stickPointerId = e.pointerId;
    try { zone.setPointerCapture(e.pointerId); } catch (_) { /* jim */ }
    input.stickRect = $('stickBase').getBoundingClientRect();
    sounds.unlock();
    stickUpdate(e);
  });
  zone.addEventListener('pointermove', (e) => {
    if (e.pointerId !== input.stickPointerId) return;
    e.preventDefault();
    stickUpdate(e);
  });
  const end = (e) => {
    if (e.pointerId !== input.stickPointerId) return;
    input.stickRect = null;
    input.stickPointerId = null;
    input.stickAx = 0;
    input.stickAz = 0;
    knob.style.transform = 'translate(-50%, -50%)';
  };
  zone.addEventListener('pointerup', end);
  zone.addEventListener('pointercancel', end);
  zone.addEventListener('lostpointercapture', end);
}

function bindHoldButton(el, onDown, onUp) {
  el.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
    sounds.unlock();
    try { el.setPointerCapture(e.pointerId); } catch (_) { /* jim */ }
    el.classList.add('pressed');
    onDown(e);
  });
  const up = (e) => {
    if (e) { e.preventDefault(); }
    el.classList.remove('pressed');
    onUp(e);
  };
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
  el.addEventListener('lostpointercapture', up);
  el.addEventListener('contextmenu', (e) => e.preventDefault());
}

function setupActionButtons() {
  bindHoldButton($('btnSprint'), () => { input.touchSprint = true; }, () => { input.touchSprint = false; });
  bindHoldButton($('btnShoot'), () => { input.touchShoot = true; }, () => { input.touchShoot = false; });
  bindHoldButton($('btnPass'), () => {
    if (app.view === 'match' && app.sim && app.sim.state === 'playing') input.passQueued = true;
  }, () => {});
}

function setupKeyboard() {
  const handled = new Set([
    'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
    'KeyJ', 'KeyK', 'KeyL', 'ShiftLeft', 'ShiftRight',
  ]);
  window.addEventListener('keydown', (e) => {
    if (!handled.has(e.code)) return;
    // Faqat o'yin paytida klaviatura harakatlarini ushlaymiz; menyuda tab ishlashi mumkin
    if (app.view !== 'match') return;
    e.preventDefault();
    if (e.repeat) return;
    sounds.unlock();
    input.keys.add(e.code);
    if (e.code === 'KeyJ') {
      if (app.sim && app.sim.state === 'playing') input.passQueued = true;
    } else if (e.code === 'KeyL') {
      input.keySprint = true;
    } else if (e.code === 'KeyK') {
      input.keyShoot = true;
    } else if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
      input.keySprint = true;
    }
  });
  window.addEventListener('keyup', (e) => {
    if (!handled.has(e.code)) return;
    input.keys.delete(e.code);
    if (e.code === 'KeyK') input.keyShoot = false;
    if (e.code === 'KeyL') input.keySprint = false;
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') input.keySprint = false;
  });
}

function resetInputs(resetStick = true) {
  input.keys.clear();
  input.keySprint = false;
  input.keyShoot = false;
  input.touchSprint = false;
  input.touchShoot = false;
  input.passQueued = false;
  input.tackleQueued = false;
  if (resetStick) {
    input.stickRect = null;
    input.stickPointerId = null;
    input.stickAx = 0;
    input.stickAz = 0;
    const knob = $('stickKnob');
    if (knob) knob.style.transform = 'translate(-50%, -50%)';
  }
  document.querySelectorAll('.act.pressed').forEach((el) => el.classList.remove('pressed'));
  if (app.sim) {
    app.sim.input.ax = 0;
    app.sim.input.az = 0;
    app.sim.input.sprint = false;
    app.sim.input.shootDown = false;
    app.sim.input.passPressed = false;
    app.sim.input.tacklePressed = false;
  }
}

function syncSimInput() {
  const sim = app.sim;
  if (!sim) return;
  const k = input.keys;
  let kx = 0, kz = 0;
  if (k.has('KeyA') || k.has('ArrowLeft')) kx -= 1;
  if (k.has('KeyD') || k.has('ArrowRight')) kx += 1;
  if (k.has('KeyW') || k.has('ArrowUp')) kz -= 1;
  if (k.has('KeyS') || k.has('ArrowDown')) kz += 1;
  const km = Math.hypot(kx, kz);
  if (km > 1) { kx /= km; kz /= km; }

  let ax = kx, az = kz;
  if (input.stickPointerId !== null) {
    // Sensor va klaviatura birga ishlatilsa ham qulay
    ax = clamp(input.stickAx + kx, -1, 1);
    az = clamp(input.stickAz + kz, -1, 1);
    const m = Math.hypot(ax, az);
    if (m > 1) { ax /= m; az /= m; }
  }
  sim.input.ax = app.view === 'match' && sim.state === 'playing' ? ax : 0;
  sim.input.az = app.view === 'match' && sim.state === 'playing' ? az : 0;
  sim.input.sprint = !!(input.keySprint || input.touchSprint);
  sim.input.shootDown = !!(input.keyShoot || input.touchShoot);
  sim.input.passPressed = false;
  sim.input.tacklePressed = false;
  if (sim.state === 'playing') {
    if (input.passQueued) { sim.input.passPressed = true; input.passQueued = false; }
    if (input.tackleQueued) { sim.input.tacklePressed = true; input.tackleQueued = false; }
  } else {
    input.passQueued = false;
    input.tackleQueued = false;
  }
}

// ---------------------------------------------------------------------------
// HUD va hodisalar
// ---------------------------------------------------------------------------

function setText(id, val, cacheKey) {
  const c = app.hudCache;
  if (c[cacheKey] === val) return;
  c[cacheKey] = val;
  const el = $(id);
  if (el) el.textContent = val;
}

function updateHud() {
  const sim = app.sim;
  if (!sim) return;
  setText('scoreHome', String(sim.score[0]), 'sh');
  setText('scoreAway', String(sim.score[1]), 'sa');
  setText('clock', sim.getClockText(), 'clock');
  setText('halfLabel', sim.half === 1 ? '1-TAYM' : '2-TAYM', 'half');

  const charging = sim.state === 'playing' && sim.ball.owner === sim.activeUser && sim.input.shootDown;
  const powerWrap = $('powerWrap');
  if (powerWrap) powerWrap.classList.toggle('show', charging && sim.userCharge > 0.005);
  const fill = $('powerFill');
  if (fill) fill.style.width = `${Math.round((charging ? sim.userCharge : 0) * 100)}%`;
  const shootBtn = $('btnShoot');
  if (shootBtn) shootBtn.classList.toggle('charging', charging);
  const sprintBtn = $('btnSprint');
  if (sprintBtn) {
    sprintBtn.classList.toggle('charging', !!(input.keySprint || input.touchSprint) && sim.state === 'playing');
    const owner = sim.ball.owner;
    const pressing = !!(sim.state === 'playing' && owner && owner.team !== 0);
    sprintBtn.classList.toggle('press', pressing);
    const label = sprintBtn.querySelector('.act-label');
    if (label) label.textContent = pressing ? 'PRESS' : 'SPRINT';
  }
}

function showToast(text) {
  const el = $('toast');
  if (!el) return;
  el.textContent = text;
  el.classList.add('show');
  if (app.toastTimer) clearTimeout(app.toastTimer);
  app.toastTimer = setTimeout(() => el.classList.remove('show'), 1900);
}

function hideGoalOverlay() {
  const el = $('goalOverlay');
  if (el) el.classList.add('hidden');
  if (app.goalTimer) { clearTimeout(app.goalTimer); app.goalTimer = null; }
}

function handleGoal(g) {
  const el = $('goalOverlay');
  const sub = $('goalSub');
  if (!el || !sub) return;
  const minute = Math.max(1, g.minute || 1);
  sub.textContent = `${g.scorer || 'Gol'}${g.ownGoal ? ' (avtogol)' : ''} · ${g.teamName} · ${minute}'`;
  el.classList.remove('hidden');
  // Animatsiyani qayta boshlash
  const gt = el.querySelector('.goal-text');
  if (gt) { gt.style.animation = 'none'; void gt.offsetWidth; gt.style.animation = ''; }
  if (app.goalTimer) clearTimeout(app.goalTimer);
  app.goalTimer = setTimeout(() => {
    el.classList.add('hidden');
    app.goalTimer = null;
  }, 2380);
  addShake(0.3);
  const side = g.team === 0 ? 1 : -1;
  app.goalCam = {
    x: side * FIELD.halfX + side * 8,
    y: 7,
    z: 0,
    fov: 24,
    lookX: side * FIELD.halfX - side * 2,
    lookY: 1.2,
    lookZ: 0,
  };
  sounds.goal();
}

function handleHalftime(e) {
  const sim = app.sim;
  if (!sim) return;
  hideGoalOverlay();
  resetInputs(true);
  $('halfScoreH').textContent = String(sim.score[0]);
  $('halfScoreA').textContent = String(sim.score[1]);
  $('halfHomeName').textContent = sim.homeTeam.name;
  $('halfAwayName').textContent = sim.awayTeam.name;
  let text = "Ikkinchi taym oldidan kuchingizni yig'ing.";
  if (sim.score[0] > sim.score[1]) text = "Siz oldindasiz! Ikkinchi taymda hisobni saqlab qoling.";
  else if (sim.score[0] < sim.score[1]) text = "O'yin hali tugamadi. Ikkinchi taymda qaytib keling!";
  else text = "Hisob teng. Ikkinchi taymda g'olibni aniqlang.";
  $('halfText').textContent = text;
  $('powerWrap').classList.remove('show');
  $('halfOverlay').classList.remove('hidden');
}

function handleFulltime(e) {
  const sim = app.sim;
  if (!sim) return;
  hideGoalOverlay();
  resetInputs(true);
  const result = sim.getResult();
  app.lastResult = result;
  const title = $('resultTitle');
  let titleText = 'Durang';
  let sub = "Halol va qiziqarli kurash bo'ldi.";
  let cls = 'draw';
  if (result === 'win') {
    titleText = "Siz g'olib bo'ldingiz!";
    sub = "Ajoyib o'yin! Jamoa g'alaba bilan qaytdi.";
    cls = 'win';
  } else if (result === 'lose') {
    titleText = "Mag'lub bo'ldingiz!";
    sub = "Keyingi safar albatta g'olib bo'lasiz.";
    cls = 'lose';
  }
  title.textContent = titleText;
  title.className = `modal-title result-title ${cls}`;
  $('resultSub').textContent = sub;
  $('fullScoreH').textContent = String(sim.score[0]);
  $('fullScoreA').textContent = String(sim.score[1]);
  $('fullHomeName').textContent = sim.homeTeam.name;
  $('fullAwayName').textContent = sim.awayTeam.name;
  $('powerWrap').classList.remove('show');
  $('fullOverlay').classList.remove('hidden');
  const simRef = sim;
  setTimeout(() => {
    if (app.sim !== simRef || simRef.state !== 'fulltime') return;
    if (result === 'win') sounds.win();
    else if (result === 'lose') sounds.lose();
  }, 700);
}

function handleEvents(events) {
  for (const e of events) {
    if (app.stats && Object.prototype.hasOwnProperty.call(app.stats, e.type)) app.stats[e.type] += 1;
    switch (e.type) {
      case 'goal': handleGoal(e); break;
      case 'halftime': handleHalftime(e); break;
      case 'fulltime': handleFulltime(e); break;
      case 'kickoff': hideGoalOverlay(); break;
      case 'shot': sounds.kick(e.power || 0.8); addShake(0.05 + (e.power || 0.5) * 0.07); break;
      case 'kick': sounds.kick(e.power || 0.7); break;
      case 'pass': sounds.pass(); break;
      case 'tackle': sounds.tackle(); break;
      case 'slide': sounds.slide(); break;
      case 'save': sounds.save(); addShake(0.05); break;
      case 'post': sounds.post(); addShake(0.2); break;
      case 'whistle': sounds.whistle(e.kind || 'short'); break;
      case 'out': showToast(e.text || "To'p maydon tashqarisida"); break;
      default: break;
    }
  }
}

// ---------------------------------------------------------------------------
// Vizual yangilanish
// ---------------------------------------------------------------------------

function updateMatchVisuals(dt, time) {
  const sim = app.sim;
  if (!sim) return;
  const active = sim.activeUser;
  const ball = sim.ball;

  for (const p of sim.players) {
    const m = app.models.get(p.id);
    if (!m) continue;
    updatePlayerVisual(m, p, ball, time, dt, p === active);
  }

  // To'p
  ballMesh.position.set(ball.x, ball.y, ball.z);
  const bSpeed = Math.hypot(ball.vx, ball.vz);
  if (bSpeed > 0.05 && !(ball.owner && ball.owner.isGK)) {
    spinAxis.set(ball.vz, 0, -ball.vx).normalize();
    ballMesh.rotateOnWorldAxis(spinAxis, (bSpeed * dt) / FIELD.ballRadius);
  }

  const inPlay = sim.state === 'playing';

  // Foydalanuvchi belgisi
  if (active && (inPlay || sim.state === 'goal')) {
    userMarker.group.visible = true;
    userMarker.group.position.set(active.x, 0, active.z);
    const pulse = 1 + 0.075 * Math.sin(time * 7);
    userMarker.ring.scale.set(pulse, pulse, 1);
    userMarker.tri.position.y = 2.42 + 0.06 * Math.sin(time * 5.5);
    userMarker.tri.rotation.y = time * 1.8;
    const col = sim.activeUser && active.slideTimer > 0 ? '#ffe14a' : '#22d3ee';
    userMarker.ring.material.color.set(col);
    userMarker.tri.material.color.set(col);
  } else {
    userMarker.group.visible = false;
  }

  // Pas maqsadi belgisi
  if (inPlay && active && ball.owner === active) {
    const mate = sim.findUserPassTarget(active, sim.input.ax, sim.input.az);
    if (mate) {
      passMarker.group.visible = true;
      passMarker.group.position.set(mate.x, 0, mate.z);
      passMarker.cone.position.y = 2.62 + 0.08 * Math.sin(time * 6);
      passMarker.cone.rotation.y = time * 2.2;
      const p = 1 + 0.08 * Math.sin(time * 7);
      passMarker.ring.scale.set(p, p, 1);
    } else {
      passMarker.group.visible = false;
    }
  } else {
    passMarker.group.visible = false;
  }
}

// ---------------------------------------------------------------------------
// Asosiy tsikl
// ---------------------------------------------------------------------------

let lastTime = 0;
let simAcc = 0;
const SIM_STEP = 1 / 60;

function loop(now) {
  requestAnimationFrame(loop);
  const t = now / 1000;
  const raw = Math.min(0.05, Math.max(0.0005, lastTime ? t - lastTime : SIM_STEP));
  lastTime = t;

  if (app.view === 'match' && app.sim) {
    const sim = app.sim;
    // Doimiy 60 Hz qadam: sekin qurilmada ham o'yin vaqti to'g'ri ketadi
    simAcc = Math.min(simAcc + raw, 0.08);
    let steps = 0;
    let events = null;
    while (simAcc >= SIM_STEP && steps < 4) {
      if (steps === 0) syncSimInput();
      sim.step(SIM_STEP);
      simAcc -= SIM_STEP;
      steps++;
      const ev = sim.drainEvents();
      if (ev.length) { if (!events) events = []; events.push(...ev); }
      if (simAcc < SIM_STEP) break;
    }
    if (events && events.length) handleEvents(events);
    updateMatchVisuals(raw, t);
    app.hudTimer = (app.hudTimer || 0) + raw;
    if (app.hudTimer >= 0.1) {
      updateHud();
      app.hudTimer = 0;
    }
    updateMatchCamera(raw, false);
  } else {
    simAcc = 0;
    updateMenuCamera(raw);
  }

  renderer.render(scene, camera);
}

// ---------------------------------------------------------------------------
// Ishga tushirish va test uchun ochiq API
// ---------------------------------------------------------------------------

window.__SWER__ = {
  app,
  sounds,
  startMatch,
  goMenu,
  get sim() { return app.sim; },
  get renderer() { return renderer; },
  get camera() { return camera; },
  startWith(opts = {}) {
    if (opts.team) app.selectedTeam = opts.team;
    if (opts.difficulty) app.difficulty = opts.difficulty;
    if (opts.duration) app.halfDuration = opts.duration;
    renderTeamGrid();
    startMatch();
  },
};

boot();
