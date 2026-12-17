// SWER Football — 3D o'yinchilar: geometriya birlashtirish, animatsiya, to'p
import * as THREE from 'three';
import { FIELD } from './sim.js';

const TAU = Math.PI * 2;
const LOW_DETAIL = (typeof window !== 'undefined' && window.matchMedia) ? window.matchMedia('(hover: none), (pointer: coarse)').matches : false;

function makeCanvasTexture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 2;
  return tex;
}

function makeJerseyTexture(t) {
  const primary = t.primary;
  const secondary = t.secondary;
  const accent = t.accent || secondary;
  return makeCanvasTexture(192, 192, (ctx, w, h) => {
    ctx.fillStyle = primary;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = secondary;
    ctx.globalAlpha = 0.92;
    ctx.fillRect(0, 0, w, 26);
    ctx.fillRect(0, h - 30, w, 30);
    ctx.globalAlpha = 1;
    if (t.style === 'stripes') {
      const stripeW = 16;
      ctx.fillStyle = secondary;
      ctx.globalAlpha = 0.95;
      for (let x = -stripeW; x < w + stripeW; x += stripeW * 2) {
        ctx.fillRect(x, 26, stripeW, h - 56);
      }
      ctx.globalAlpha = 1;
    } else if (t.style === 'hoops') {
      const hoopH = 16;
      ctx.fillStyle = secondary;
      ctx.globalAlpha = 0.95;
      for (let y = 26; y < h - 30; y += hoopH * 2) {
        ctx.fillRect(0, y, w, hoopH);
      }
      ctx.globalAlpha = 1;
    } else if (t.style === 'halves') {
      ctx.fillStyle = secondary;
      ctx.fillRect(0, 26, w / 2, h - 56);
    } else if (t.style === 'blocks') {
      ctx.fillStyle = secondary;
      ctx.fillRect(0, 26, w, 40);
      ctx.fillStyle = accent;
      ctx.fillRect(0, h - 56, w, 26);
    }
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 72px "Arial Black", Impact, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(0,0,0,0.5)';
    ctx.shadowBlur = 4;
    ctx.fillText('9', w / 2, h / 2 + 14);
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 2;
    ctx.strokeText('9', w / 2, h / 2 + 14);
    ctx.font = '700 16px Arial, sans-serif';
    ctx.fillStyle = secondary === '#ffffff' ? primary : '#ffffff';
    ctx.fillText(t.short || t.id.toUpperCase(), w / 2, 14);
  });
}

function makeBallTexture() {
  return makeCanvasTexture(256, 128, (ctx, w, h) => {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    const pent = (cx, cy, r) => {
      ctx.beginPath();
      for (let i = 0; i < 5; i++) {
        const a = (i * TAU) / 5 - Math.PI / 2;
        const x = cx + Math.cos(a) * r;
        const y = cy + Math.sin(a) * r;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fillStyle = '#0f172a';
      ctx.fill();
    };
    const r = 22;
    pent(w * 0.2, h * 0.35, r);
    pent(w * 0.5, h * 0.62, r);
    pent(w * 0.78, h * 0.3, r);
    pent(w * 0.32, h * 0.78, r);
    pent(w * 0.7, h * 0.8, r);
    ctx.strokeStyle = 'rgba(0,0,0,0.28)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(w * 0.2, h * 0.35); ctx.lineTo(w * 0.5, h * 0.62);
    ctx.moveTo(w * 0.5, h * 0.62); ctx.lineTo(w * 0.78, h * 0.3);
    ctx.moveTo(w * 0.78, h * 0.3); ctx.lineTo(w * 0.7, h * 0.8);
    ctx.moveTo(w * 0.7, h * 0.8); ctx.lineTo(w * 0.32, h * 0.78);
    ctx.moveTo(w * 0.32, h * 0.78); ctx.lineTo(w * 0.2, h * 0.35);
    ctx.stroke();
  });
}

function makeSkinTexture(tone) {
  return makeCanvasTexture(32, 32, (ctx, w, h) => {
    ctx.fillStyle = tone;
    ctx.fillRect(0, 0, w, h);
    ctx.globalAlpha = 0.18;
    for (let i = 0; i < 30; i++) {
      ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.12)';
      ctx.fillRect(Math.random() * w, Math.random() * h, 1.5, 1.5);
    }
    ctx.globalAlpha = 1;
  });
}

const SKIN_TONES = ['#f1c27d', '#d4a06a', '#b87a4a', '#8d5524', '#6b3d1f', '#c99268'];
const HAIR_TONES = ['#1a1a1a', '#2b1b0e', '#5a3825', '#8b5a2b', '#bfa06a', '#d6b37a'];

const jerseyCache = new Map();
function getJerseyTexture(team, isGK) {
  const key = `${team.id}-${isGK ? 'gk' : 'pl'}`;
  if (jerseyCache.has(key)) return jerseyCache.get(key);
  const primary = isGK ? team.gkPrimary : team.primary;
  const secondary = isGK ? team.gkSecondary : team.secondary;
  const accent = isGK ? (team.gkAccent || team.accent) : (team.accent || team.secondary);
  const t = { primary, secondary, accent, style: team.style, short: team.short, id: team.id };
  const tex = makeJerseyTexture(t);
  jerseyCache.set(key, tex);
  return tex;
}

const skinCache = new Map();
function getSkinTextureCached(tone) {
  if (skinCache.has(tone)) return skinCache.get(tone);
  const tex = makeSkinTexture(tone);
  skinCache.set(tone, tex);
  return tex;
}

function hash(s) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = ((h << 5) - h + s.charCodeAt(i)) | 0;
  return h;
}

// Geometry cache
const GEO = {};
function G(key, factory) {
  if (!GEO[key]) {
    const g = factory();
    if (g && g.userData) g.userData.cached = true;
    GEO[key] = g;
  }
  return GEO[key];
}

export function createPlayerVisual(p, team) {
  const group = new THREE.Group(); // outer container (world position)
  const body = new THREE.Group(); // inner body (rotation/pitch)
  group.add(body);

  const isGK = p.role === 'GK';
  const primary = isGK ? team.gkPrimary : team.primary;
  const secondary = isGK ? team.gkSecondary : team.secondary;
  const accent = isGK ? (team.gkAccent || team.accent) : (team.accent || team.secondary);
  const t = { primary, secondary, accent, style: team.style, short: team.short, id: team.id };

  const jerseyTex = getJerseyTexture(team, isGK);
  const skinTone = SKIN_TONES[Math.abs(hash(p.id)) % SKIN_TONES.length];
  const hairTone = HAIR_TONES[Math.abs(hash(p.id + 'h')) % HAIR_TONES.length];

  const jerseyMat = new THREE.MeshStandardMaterial({ map: jerseyTex, roughness: 0.78, metalness: 0.04 });
  const shortsMat = new THREE.MeshStandardMaterial({ color: secondary, roughness: 0.85, metalness: 0.02 });
  const sockMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9 });
  const shoeMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.6, metalness: 0.15 });
  const skinMat = new THREE.MeshStandardMaterial({ map: getSkinTextureCached(skinTone), roughness: 0.85, metalness: 0.0 });
  const hairMat = new THREE.MeshStandardMaterial({ color: hairTone, roughness: 0.95 });

  const torso = new THREE.Mesh(G('torso', () => new THREE.BoxGeometry(0.58, 0.76, 0.32)), jerseyMat);
  torso.position.set(0, 1.16, 0);
  torso.castShadow = true;
  body.add(torso);

  const shorts = new THREE.Mesh(G('shorts', () => new THREE.BoxGeometry(0.64, 0.23, 0.38)), shortsMat);
  shorts.position.set(0, 0.68, 0);
  shorts.castShadow = true;
  body.add(shorts);

  const neck = new THREE.Mesh(G('neck', () => new THREE.CylinderGeometry(0.10, 0.12, 0.15, 4)), skinMat);
  neck.position.set(0, 1.60, 0);
  body.add(neck);

  const head = new THREE.Mesh(G('head', () => new THREE.SphereGeometry(0.25, LOW_DETAIL ? 4 : 5, LOW_DETAIL ? 2 : 3)), skinMat);
  head.position.set(0, 1.92, 0);
  head.castShadow = true;
  body.add(head);

  const hair = new THREE.Mesh(G('hair', () => new THREE.SphereGeometry(0.26, LOW_DETAIL ? 4 : 5, LOW_DETAIL ? 2 : 3, 0, Math.PI * 2, 0, Math.PI * 0.6)), hairMat);
  hair.position.set(0, 1.96, 0.02);
  body.add(hair);

  const makeArm = (side) => {
    const arm = new THREE.Group();
    const upper = new THREE.Mesh(G('armUpper', () => new THREE.CylinderGeometry(0.085, 0.105, 0.44, LOW_DETAIL ? 3 : 4)), jerseyMat);
    upper.position.set(0, -0.22, 0);
    arm.add(upper);
    const forearm = new THREE.Mesh(G('armFore', () => new THREE.CylinderGeometry(0.075, 0.085, 0.38, LOW_DETAIL ? 3 : 4)), skinMat);
    forearm.position.set(0, -0.64, 0);
    arm.add(forearm);
    arm.position.set(side * 0.38, 1.34, 0);
    return arm;
  };
  const armL = makeArm(-1);
  const armR = makeArm(1);
  body.add(armL, armR);

  const makeLeg = (side) => {
    const leg = new THREE.Group();
    const thigh = new THREE.Mesh(G('thigh', () => new THREE.CylinderGeometry(0.13, 0.12, 0.44, LOW_DETAIL ? 3 : 4)), shortsMat);
    thigh.position.set(0, -0.22, 0);
    leg.add(thigh);
    const shin = new THREE.Mesh(G('shin', () => new THREE.CylinderGeometry(0.105, 0.095, 0.42, LOW_DETAIL ? 3 : 4)), sockMat);
    shin.position.set(0, -0.66, 0);
    leg.add(shin);
    const shoe = new THREE.Mesh(G('shoe', () => new THREE.BoxGeometry(0.20, 0.11, 0.34)), shoeMat);
    shoe.position.set(0, -0.94, 0.06);
    leg.add(shoe);
    leg.position.set(side * 0.16, 0.38, 0);
    return leg;
  };
  const legL = makeLeg(-1);
  const legR = makeLeg(1);
  body.add(legL, legR);

  if (isGK) {
    const gloveMat = new THREE.MeshStandardMaterial({ color: accent, roughness: 0.6 });
    const gloveGeo =     G('glove', () => new THREE.SphereGeometry(0.1, 4, 2));
    for (const arm of [armL, armR]) {
      const glove = new THREE.Mesh(gloveGeo, gloveMat);
      glove.position.set(0, -0.86, 0);
      arm.add(glove);
    }
  }

  // Fake ground shadow for depth (cheap, mobile-friendly)
  const shadowMesh =     new THREE.Mesh(G('pshadow', () => new THREE.CircleGeometry(0.42, LOW_DETAIL ? 8 : 10)),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.28, depthWrite: false })
  );
  shadowMesh.rotation.x = -Math.PI / 2;
  shadowMesh.position.y = 0.015;
  group.add(shadowMesh);

  const visual = {
    group, body, root: body, armL, armR, legL, legR, head, hair, shadow: shadowMesh,
    lastRunPhase: 0,
    kickTimer: 0,
  };
  return { root: group, visual };
}

export function updatePlayerVisual(m, p, ball, time, dt, isActive) {
  const v = m.visual;
  const body = v.root; // inner body group
  const outer = v.group; // outer container
  outer.position.set(p.x, 0, p.z);

  const isRunning = p.state === 'run' || p.state === 'chase' || p.state === 'support' || p.state === 'press';
  const isSliding = p.state === 'slide';
  const isGK = p.role === 'GK';

  let faceAngle = p.facing || 0;
  if (p.vx || p.vz) faceAngle = Math.atan2(p.vx, p.vz);
  else if (ball) faceAngle = Math.atan2(ball.x - p.x, ball.z - p.z);
  const targetRot = faceAngle;
  const curRot = body.rotation.y;
  let diff = targetRot - curRot;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  body.rotation.y = curRot + diff * Math.min(1, dt * 12);

  const speed = Math.hypot(p.vx || 0, p.vz || 0);
  const runSpeed = Math.min(1, speed / 6.5);

  if (isSliding) {
    body.rotation.x = -0.95;
    body.position.y = 0.4;
    v.armL.rotation.x = -1.6;
    v.armR.rotation.x = -1.6;
    v.legL.rotation.x = 0.6;
    v.legR.rotation.x = 0.6;
  } else {
    body.position.y = 0;
    body.rotation.x = isRunning ? -0.08 * runSpeed : 0;
    const phase = time * (8 + runSpeed * 6) + (String(p.id).charCodeAt(0) % 7) * 0.7;
    const swing = isRunning ? Math.sin(phase) * 0.9 * (0.4 + 0.6 * runSpeed) : 0;
    const swing2 = isRunning ? Math.sin(phase + Math.PI) * 0.9 * (0.4 + 0.6 * runSpeed) : 0;
    const knee = isRunning ? Math.max(0, Math.sin(phase)) * 0.6 : 0;
    v.armL.rotation.x = swing;
    v.armR.rotation.x = swing2;
    v.armL.rotation.z = isRunning ? 0.12 : 0;
    v.armR.rotation.z = isRunning ? -0.12 : 0;
    v.legL.rotation.x = swing2 + knee;
    v.legR.rotation.x = swing + (isRunning ? Math.max(0, Math.sin(phase + Math.PI)) * 0.6 : 0);
    if (p.kickTimer && p.kickTimer > 0) {
      const kt = 1 - p.kickTimer / 0.28;
      const kick = Math.sin(kt * Math.PI) * 1.1;
      v.legR.rotation.x = -0.9 + kick;
      body.rotation.x = -0.12;
      v.armL.rotation.x = 0.4;
      v.armR.rotation.x = -0.3;
    }
  }

  if (isGK && !isSliding) {
    v.armL.rotation.x = -0.5;
    v.armR.rotation.x = -0.5;
    v.armL.rotation.z = -0.35;
    v.armR.rotation.z = 0.35;
    v.legL.rotation.x = 0.15;
    v.legR.rotation.x = 0.15;
  }

  v.head.rotation.x = isRunning ? -0.05 * runSpeed : 0;

  // Shadow scale slightly with speed
  if (v.shadow) {
    const s = 1 + runSpeed * 0.15;
    v.shadow.scale.set(s, s, 1);
  }
}

export function createBallVisual() {
  const group = new THREE.Group();
  const geo = new THREE.SphereGeometry(FIELD.ballRadius, LOW_DETAIL ? 8 : 10, LOW_DETAIL ? 5 : 6);
  const mat = new THREE.MeshStandardMaterial({ map: makeBallTexture(), roughness: 0.45, metalness: 0.05 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  group.add(mesh);
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(FIELD.ballRadius * 1.9, LOW_DETAIL ? 6 : 8),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = -FIELD.ballRadius + 0.005;
  group.add(shadow);
  group.userData.shadow = shadow;
  return group;
}

export function createUserMarker() {
  const group = new THREE.Group();
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.62, 0.82, 16),
    new THREE.MeshBasicMaterial({ color: '#22d3ee', transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.06;
  group.add(ring);
  const tri = new THREE.Mesh(
    new THREE.ConeGeometry(0.18, 0.34, 3),
    new THREE.MeshBasicMaterial({ color: '#22d3ee', transparent: true, opacity: 0.95 })
  );
  tri.position.y = 2.4;
  group.add(tri);
  return { group, ring, tri };
}

export function createPassMarker() {
  const group = new THREE.Group();
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.5, 0.72, 16),
    new THREE.MeshBasicMaterial({ color: '#facc15', transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.07;
  group.add(ring);
  const cone = new THREE.Mesh(
    new THREE.ConeGeometry(0.16, 0.3, 3),
    new THREE.MeshStandardMaterial({ color: '#facc15', transparent: true, opacity: 0.9 })
  );
  cone.position.y = 2.6;
  group.add(cone);
  return { group, ring, cone };
}
