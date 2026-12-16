// SWER Football — 3D o'yinchi modellari, to'p va belgilar
import * as THREE from 'three';
import { mergeGeometries } from '../vendor/BufferGeometryUtils.js';
import { makeCanvasTexture } from './stadium.js';
import { FIELD } from './sim.js';

const SKIN_TONES = ['#f3c7a0', '#e3a97d', '#c98b62', '#a56a44', '#7d4e32', '#f6d3b3'];
const HAIR_COLORS = ['#160f0b', '#22150d', '#0d0d10', '#3a2415', '#1a1310'];
const kitCache = new Map();
const numberCache = new Map();

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function lerp(a, b, t) { return a + (b - a) * t; }

function makeKitTexture(team) {
  const key = team.id + ':' + team.primary;
  if (kitCache.has(key)) return kitCache.get(key);
  const tex = makeCanvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = team.primary;
    ctx.fillRect(0, 0, w, h);
    if (team.style === 'stripes') {
      ctx.fillStyle = team.secondary;
      for (const [x, sw] of [[24, 20], [88, 20], [152, 20], [216, 20]]) {
        ctx.globalAlpha = 0.92;
        ctx.fillRect(x, 0, sw, h);
      }
      ctx.globalAlpha = 1;
    } else if (team.style === 'sash') {
      ctx.save();
      ctx.translate(w / 2, h / 2);
      ctx.rotate(-0.62);
      ctx.fillStyle = team.secondary;
      ctx.globalAlpha = 0.92;
      ctx.fillRect(-w, -30, w * 2, 60);
      ctx.fillStyle = team.accent;
      ctx.globalAlpha = 0.9;
      ctx.fillRect(-w, 30, w * 2, 10);
      ctx.restore();
      ctx.globalAlpha = 1;
    } else if (team.style === 'hoops') {
      ctx.fillStyle = team.secondary;
      ctx.globalAlpha = 0.9;
      for (let y = 26; y < h; y += 72) ctx.fillRect(0, y, w, 26);
      ctx.globalAlpha = 1;
    }
    const shade = ctx.createLinearGradient(0, 0, 0, h);
    shade.addColorStop(0, 'rgba(255,255,255,0.16)');
    shade.addColorStop(0.45, 'rgba(255,255,255,0)');
    shade.addColorStop(1, 'rgba(0,0,0,0.28)');
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(0,0,0,0.1)';
    for (let y = 0; y < h; y += 6) ctx.fillRect(0, y, w, 1.5);
  });
  kitCache.set(key, tex);
  return tex;
}

function makeNumberTexture(team, number, isGk) {
  const key = `${team.id}:${number}:${isGk ? 'gk' : 'out'}`;
  if (numberCache.has(key)) return numberCache.get(key);
  const ink = isGk ? '#06121f' : '#ffffff';
  const outline = isGk ? '#ffffff' : '#0b1220';
  const tex = makeCanvasTexture(128, 128, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 82px "Arial Black", Impact, Arial, sans-serif';
    ctx.lineWidth = 10;
    ctx.strokeStyle = outline;
    ctx.lineJoin = 'round';
    ctx.strokeText(String(number), w / 2, h / 2 + 4);
    ctx.fillStyle = ink;
    ctx.fillText(String(number), w / 2, h / 2 + 4);
  });
  numberCache.set(key, tex);
  return tex;
}

function makeBallTexture() {
  return makeCanvasTexture(512, 256, (ctx, w, h) => {
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, w, h);
    const dark = '#0b1730';
    const accent = '#f7253b';
    const cols = 8, rows = 4;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const cx = (c + (r % 2 ? 0.5 : 0)) * (w / cols) + 20;
        const cy = r * (h / rows) + h / 8 + 6;
        ctx.save();
        ctx.translate(cx % w, cy);
        ctx.rotate((c + r) * 0.6);
        const rad = 21;
        ctx.beginPath();
        for (let k = 0; k < 5; k++) {
          const a = (k / 5) * Math.PI * 2 - Math.PI / 2;
          const x = Math.cos(a) * rad, y = Math.sin(a) * rad;
          if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.fillStyle = dark;
        ctx.fill();
        ctx.strokeStyle = 'rgba(11,23,48,0.35)';
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.restore();
      }
    }
    ctx.strokeStyle = accent;
    ctx.lineWidth = 5;
    ctx.globalAlpha = 0.85;
    for (let i = 0; i < cols; i++) {
      ctx.beginPath();
      ctx.arc((i + 0.5) * (w / cols), h / 2, 58, 0.25, 2.2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    const shade = ctx.createLinearGradient(0, 0, 0, h);
    shade.addColorStop(0, 'rgba(0,0,0,0.12)');
    shade.addColorStop(0.5, 'rgba(255,255,255,0.06)');
    shade.addColorStop(1, 'rgba(0,0,0,0.2)');
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, w, h);
  });
}

// --- Geometriyalarni birlashtirish yordamchilari (draw call kamayadi) ---
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scl = new THREE.Vector3();
const _euler = new THREE.Euler();

function mat4(pos = [0, 0, 0], rot = [0, 0, 0], scl = [1, 1, 1]) {
  _pos.set(pos[0], pos[1], pos[2]);
  _euler.set(rot[0], rot[1], rot[2]);
  _quat.setFromEuler(_euler);
  _scl.set(scl[0], scl[1], scl[2]);
  return new THREE.Matrix4().compose(_pos, _quat, _scl);
}

function mergeParts(parts) {
  const geos = parts.map(([geom, matrix]) => {
    const g = geom.clone();
    if (matrix) g.applyMatrix4(matrix);
    return g;
  });
  const merged = mergeGeometries(geos, false);
  for (const g of geos) g.dispose();
  return merged;
}

function part(geom, material, matrix, castShadow = true, receiveShadow = false) {
  const g = matrix ? geom.clone().applyMatrix4(matrix) : geom;
  const m = new THREE.Mesh(g, material);
  m.castShadow = castShadow;
  m.receiveShadow = receiveShadow;
  return m;
}

export function createPlayerVisual(p, team) {
  const isGk = p.isGK;
  const primary = isGk ? team.gk : team.primary;
  const secondary = isGk ? '#f8fafc' : team.secondary;
  const shortsColor = isGk ? team.gkShorts : team.shorts;
  const socksColor = isGk ? team.gk : team.socks;
  const skin = SKIN_TONES[(p.index + p.team * 2 + (team.id.length % 3)) % SKIN_TONES.length];
  const hair = HAIR_COLORS[(p.index * 2 + p.team + 1) % HAIR_COLORS.length];

  const root = new THREE.Group();
  const rig = new THREE.Group();
  root.add(rig);
  rig.scale.setScalar(0.95);

  const skinMat = new THREE.MeshStandardMaterial({ color: skin, roughness: 0.75 });
  const sockMat = new THREE.MeshStandardMaterial({ color: socksColor, roughness: 0.82 });
  const shortsMat = new THREE.MeshStandardMaterial({ color: shortsColor, roughness: 0.74 });
  const sleeveMat = new THREE.MeshStandardMaterial({ color: primary, roughness: 0.68 });
  const bootMat = new THREE.MeshStandardMaterial({ color: '#0b1020', roughness: 0.42, metalness: 0.15 });
  const hairMat = new THREE.MeshStandardMaterial({ color: hair, roughness: 0.92 });
  const eyeMat = new THREE.MeshBasicMaterial({ color: '#14131a' });
  const torsoMat = new THREE.MeshStandardMaterial({
    map: isGk ? null : makeKitTexture(team),
    color: isGk ? primary : '#ffffff',
    roughness: 0.66,
    metalness: 0.02,
  });
  const numMat = new THREE.MeshBasicMaterial({
    map: makeNumberTexture(team, p.number, isGk),
    transparent: true,
    depthWrite: false,
  });

  // --- Tana (rig'ga nisbatan harakatsiz qismlar birlashtirilgan) ---
  // Ko'ylak
  const torso = part(
    new THREE.CylinderGeometry(0.275, 0.215, 0.56, 14, 1),
    torsoMat,
    mat4([0, 1.29, 0], [0, 0, 0], [1, 1, 0.76]),
    true, true
  );
  rig.add(torso);

  // Shorts
  const shorts = part(
    new THREE.CylinderGeometry(0.238, 0.272, 0.27, 12, 1),
    shortsMat,
    mat4([0, 0.92, 0], [0, 0, 0], [1, 1, 0.82])
  );
  rig.add(shorts);

  // Bosh, bo'yin, quloqlar (teri)
  const skinGeo = mergeParts([
    [new THREE.SphereGeometry(0.185, 18, 14), mat4([0, 1.75, 0.01], [0, 0, 0], [0.95, 1.04, 0.98])],
    [new THREE.CylinderGeometry(0.075, 0.085, 0.12, 10), mat4([0, 1.6, 0])],
    [new THREE.SphereGeometry(0.04, 8, 6), mat4([-0.175, 1.745, 0], [0, 0, 0], [0.55, 1, 0.8])],
    [new THREE.SphereGeometry(0.04, 8, 6), mat4([0.175, 1.745, 0], [0, 0, 0], [0.55, 1, 0.8])],
  ]);
  rig.add(part(skinGeo, skinMat, null, true, false));

  // Soch (yarim sfera)
  const hairMesh = part(
    new THREE.SphereGeometry(0.195, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.58),
    hairMat,
    mat4([0, 1.775, -0.012], [-0.14, 0, 0])
  );
  rig.add(hairMesh);

  // Ko'zlar
  const eyesGeo = mergeParts([
    [new THREE.SphereGeometry(0.021, 8, 6), mat4([-0.065, 1.765, 0.178])],
    [new THREE.SphereGeometry(0.021, 8, 6), mat4([0.065, 1.765, 0.178])],
  ]);
  rig.add(part(eyesGeo, eyeMat, null, false));

  // Raqamlar (old va orqa) — bitta mesh
  const numGeo = mergeParts([
    [new THREE.PlaneGeometry(0.3, 0.3), mat4([0, 1.3, 0.205])],
    [new THREE.PlaneGeometry(0.3, 0.3), mat4([0, 1.32, -0.205], [0, Math.PI, 0])],
  ]);
  rig.add(part(numGeo, numMat, null, false));

  // --- Qo'llar ---
  const makeArm = (sx) => {
    const arm = new THREE.Group();
    arm.position.set(sx * 0.315, 1.5, 0);
    const sleeve = part(
      new THREE.CylinderGeometry(0.076, 0.086, 0.24, 10),
      sleeveMat,
      mat4([0, -0.12, 0])
    );
    arm.add(sleeve);
    const armSkinGeo = mergeParts([
      [new THREE.CylinderGeometry(0.062, 0.052, 0.3, 10), mat4([0, -0.39, 0])],
      [new THREE.SphereGeometry(0.072, 10, 8), mat4([0, -0.565, 0], [0, 0, 0], [0.9, 1.1, 0.95])],
    ]);
    arm.add(part(armSkinGeo, skinMat, null));
    arm.rotation.z = sx * 0.15;
    arm.rotation.x = 0.08;
    return arm;
  };
  const armL = makeArm(-1);
  const armR = makeArm(1);
  rig.add(armL, armR);

  // --- Oyoqlar ---
  const makeLeg = (sx) => {
    const leg = new THREE.Group();
    leg.position.set(sx * 0.135, 0.86, 0);
    const thigh = part(
      new THREE.CylinderGeometry(0.105, 0.088, 0.36, 10),
      skinMat,
      mat4([0, -0.18, 0])
    );
    leg.add(thigh);
    const lower = new THREE.Group();
    lower.position.y = -0.36;
    const sock = part(
      new THREE.CylinderGeometry(0.084, 0.071, 0.34, 10),
      sockMat,
      mat4([0, -0.17, 0])
    );
    lower.add(sock);
    // Buqoq + toy (bitta mesh)
    const bootGeo = mergeParts([
      [new THREE.BoxGeometry(0.155, 0.11, 0.3), mat4([0, -0.38, 0.065])],
      [new THREE.SphereGeometry(0.08, 10, 8), mat4([0, -0.385, 0.2], [0, 0, 0], [0.95, 0.62, 1.05])],
    ]);
    lower.add(part(bootGeo, bootMat, null));
    leg.add(lower);
    return { leg, lower };
  };
  const L = makeLeg(-1);
  const R = makeLeg(1);
  rig.add(L.leg, R.leg);

  return {
    root, rig, armL, armR,
    legL: L.leg, legR: R.leg,
    lowerL: L.lower, lowerR: R.lower,
    bob: 0,
  };
}

export function createBallVisual() {
  const geo = new THREE.SphereGeometry(FIELD.ballRadius, 24, 16);
  const mat = new THREE.MeshStandardMaterial({ map: makeBallTexture(), roughness: 0.38, metalness: 0.05 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  return mesh;
}

export function createUserMarker() {
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.52, 0.72, 32),
    new THREE.MeshBasicMaterial({ color: '#22d3ee', transparent: true, opacity: 0.92, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.05;
  ring.renderOrder = 3;
  const tri = new THREE.Mesh(
    new THREE.ConeGeometry(0.14, 0.26, 4),
    new THREE.MeshBasicMaterial({ color: '#67e8f9', toneMapped: false })
  );
  tri.rotation.x = Math.PI;
  tri.position.y = 2.35;
  const group = new THREE.Group();
  group.add(ring, tri);
  return { group, ring, tri };
}

export function createPassMarker() {
  const cone = new THREE.Mesh(
    new THREE.ConeGeometry(0.16, 0.32, 4),
    new THREE.MeshBasicMaterial({ color: '#ffe14a', toneMapped: false })
  );
  cone.rotation.x = Math.PI;
  cone.position.y = 2.55;
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.42, 0.54, 24),
    new THREE.MeshBasicMaterial({ color: '#ffe14a', transparent: true, opacity: 0.65, side: THREE.DoubleSide, depthWrite: false })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.06;
  const group = new THREE.Group();
  group.add(cone, ring);
  group.visible = false;
  return { group, cone, ring };
}

/**
 * O'yinchi modelini sim holatiga qarab animatsiya qiladi.
 */
export function updatePlayerVisual(m, p, ball, time, dt, isUser) {
  const sp = p.animSpeed || 0;
  const phase = p.animTime || 0;
  const moving = clamp(sp / 7.2, 0, 1.25);
  const amp = Math.min(1.05, moving);

  m.root.position.x = p.x;
  m.root.position.z = p.z;
  m.root.position.y = 0;

  const targetYaw = Math.atan2(p.dirX, p.dirZ);
  let diff = targetYaw - m.root.rotation.y;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  m.root.rotation.y += diff * Math.min(1, 12 * dt);

  // Tanani egish: yugurishda oldinga, slide da orqaga, darvozabon tashlanishi
  let leanX = 0.1 * amp;
  let leanZ = 0;
  if (p.slideTimer > 0) {
    const k = Math.min(1, p.slideTimer / 0.36);
    leanX = -1.05 - (1 - k) * 0.25;
    leanZ = 0.08;
  } else if (p.isGK && Math.abs(p.vz) > 1.4) {
    leanZ = -Math.sign(p.vz) * 0.62 * clamp(Math.abs(p.vz) / 5, 0.2, 1);
    leanX = 0.06;
  } else if (p.stunTimer > 0.05) {
    leanX = -0.18;
  }
  m.rig.rotation.x = lerp(m.rig.rotation.x, leanX, Math.min(1, 10 * dt));
  m.rig.rotation.z = lerp(m.rig.rotation.z, leanZ, Math.min(1, 9 * dt));

  const bobTarget = p.slideTimer > 0 ? 0.22 : Math.abs(Math.sin(phase)) * 0.055 * amp + (p.isGK ? 0.03 : 0);
  m.bob = lerp(m.bob, bobTarget, Math.min(1, 14 * dt));
  m.rig.position.y = m.bob;

  // Oyoqlar
  let legLx = Math.sin(phase) * 0.92 * amp;
  let legRx = -Math.sin(phase) * 0.92 * amp;
  let kneeL = Math.max(0, Math.sin(phase)) * 1.05 * amp;
  let kneeR = Math.max(0, -Math.sin(phase)) * 1.05 * amp;

  if (p.slideTimer > 0) {
    legLx = -0.55; legRx = -0.95; kneeL = 0.15; kneeR = 0.25;
  } else if (p.kickTimer > 0) {
    const kt = 1 - clamp(p.kickTimer / 0.3, 0, 1);
    const swing = Math.sin(Math.min(1, kt * 1.15) * Math.PI);
    legRx = -1.45 * swing;
    kneeR = 0.25 + 0.45 * (1 - swing);
    legLx = 0.28 * swing;
    kneeL = 0.2 * swing;
  } else if (p.isGK) {
    legLx = -0.14 + Math.sin(phase * 0.6) * 0.06 * amp;
    legRx = -0.14 - Math.sin(phase * 0.6) * 0.06 * amp;
    kneeL = 0.32; kneeR = 0.32;
    if (p.gkDiving && Math.abs(p.vz) < 1.4) {
      legLx = -0.5; legRx = 0.3; kneeL = 0.2; kneeR = 0.5;
    }
  }
  m.legL.rotation.x = lerp(m.legL.rotation.x, legLx, Math.min(1, 18 * dt));
  m.legR.rotation.x = lerp(m.legR.rotation.x, legRx, Math.min(1, 18 * dt));
  m.lowerL.rotation.x = lerp(m.lowerL.rotation.x, kneeL, Math.min(1, 18 * dt));
  m.lowerR.rotation.x = lerp(m.lowerR.rotation.x, kneeR, Math.min(1, 18 * dt));

  // Qo'llar
  let armLx = Math.sin(phase) * 0.78 * amp;
  let armRx = -Math.sin(phase) * 0.78 * amp;
  let armLz = -0.15;
  let armRz = 0.15;
  if (p.slideTimer > 0) {
    armLx = -0.7; armRx = -0.5; armLz = -0.55; armRz = 0.55;
  } else if (p.kickTimer > 0) {
    const kt = 1 - clamp(p.kickTimer / 0.3, 0, 1);
    const swing = Math.sin(Math.min(1, kt * 1.15) * Math.PI);
    armLx = -0.8 * swing; armRx = 0.7 * swing; armLz = -0.5 * swing; armRz = 0.5 * swing;
  } else if (p.isGK) {
    const reach = p.gkDiving ? 1.9 : 0.85;
    armLx = -reach; armRx = -reach;
    armLz = -0.65; armRz = 0.65;
  } else if (p === ball.owner && isUser) {
    armLz = -0.28; armRz = 0.28;
  }
  m.armL.rotation.x = lerp(m.armL.rotation.x, armLx, Math.min(1, 14 * dt));
  m.armR.rotation.x = lerp(m.armR.rotation.x, armRx, Math.min(1, 14 * dt));
  m.armL.rotation.z = lerp(m.armL.rotation.z, armLz, Math.min(1, 12 * dt));
  m.armR.rotation.z = lerp(m.armR.rotation.z, armRz, Math.min(1, 12 * dt));
}