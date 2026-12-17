// SWER Football — 3D o'yinchilar: geometriya birlashtirish, animatsiya, to'p
import * as THREE from 'three';
import { FIELD } from './sim.js';

const TAU = Math.PI * 2;

function makeCanvasTexture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeJerseyTexture(team, lowDetail = false) {
  const primary = team.primary;
  const secondary = team.secondary;
  const accent = team.accent || secondary;
  return makeCanvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = primary;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = secondary;
    ctx.globalAlpha = 0.92;
    ctx.fillRect(0, 0, w, 34);
    ctx.fillRect(0, h - 40, w, 40);
    ctx.globalAlpha = 1;
    if (team.style === 'stripes') {
      const stripeW = 22;
      ctx.fillStyle = secondary;
      ctx.globalAlpha = 0.95;
      for (let x = -stripeW; x < w + stripeW; x += stripeW * 2) {
        ctx.fillRect(x, 34, stripeW, h - 74);
      }
      ctx.globalAlpha = 1;
    } else if (team.style === 'hoops') {
      const hoopH = 22;
      ctx.fillStyle = secondary;
      ctx.globalAlpha = 0.95;
      for (let y = 34; y < h - 40; y += hoopH * 2) {
        ctx.fillRect(0, y, w, hoopH);
      }
      ctx.globalAlpha = 1;
    } else if (team.style === 'halves') {
      ctx.fillStyle = secondary;
      ctx.fillRect(0, 34, w / 2, h - 74);
    } else if (team.style === 'blocks') {
      ctx.fillStyle = secondary;
      ctx.fillRect(0, 34, w, 54);
      ctx.fillStyle = accent;
      ctx.fillRect(0, h - 74, w, 34);
    }
    ctx.fillStyle = 'rgba(0,0,0,0.14)';
    ctx.fillRect(w / 2 - 1.5, 34, 3, h - 74);
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 96px "Arial Black", Impact, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(0,0,0,0.5)';
    ctx.shadowBlur = 6;
    ctx.fillText('9', w / 2, h / 2 + 18);
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 3;
    ctx.strokeText('9', w / 2, h / 2 + 18);
    ctx.font = '700 22px Arial, sans-serif';
    ctx.fillStyle = secondary === '#ffffff' ? primary : '#ffffff';
    ctx.fillText(team.short || team.id.toUpperCase(), w / 2, 20);
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    for (let i = 0; i < 40; i++) {
      ctx.fillRect(Math.random() * w, 34 + Math.random() * (h - 74), 1.5, 1.5);
    }
  });
}

function makeBallTexture() {
  return makeCanvasTexture(512, 256, (ctx, w, h) => {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    const pent = (cx, cy, r, rot = 0) => {
      ctx.beginPath();
      for (let i = 0; i < 5; i++) {
        const a = rot + (i * TAU) / 5 - Math.PI / 2;
        const x = cx + Math.cos(a) * r;
        const y = cy + Math.sin(a) * r;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fillStyle = '#0f172a';
      ctx.fill();
    };
    const r = 36;
    pent(w * 0.2, h * 0.35, r);
    pent(w * 0.5, h * 0.62, r);
    pent(w * 0.78, h * 0.3, r);
    pent(w * 0.32, h * 0.78, r);
    pent(w * 0.7, h * 0.8, r);
    ctx.strokeStyle = 'rgba(0,0,0,0.28)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(w * 0.2, h * 0.35); ctx.lineTo(w * 0.5, h * 0.62);
    ctx.moveTo(w * 0.5, h * 0.62); ctx.lineTo(w * 0.78, h * 0.3);
    ctx.moveTo(w * 0.78, h * 0.3); ctx.lineTo(w * 0.7, h * 0.8);
    ctx.moveTo(w * 0.7, h * 0.8); ctx.lineTo(w * 0.32, h * 0.78);
    ctx.moveTo(w * 0.32, h * 0.78); ctx.lineTo(w * 0.2, h * 0.35);
    ctx.stroke();
    ctx.globalAlpha = 0.08;
    ctx.fillStyle = '#000000';
    for (let i = 0; i < 200; i++) ctx.fillRect(Math.random() * w, Math.random() * h, 2, 2);
    ctx.globalAlpha = 1;
  });
}

function makeSkinTexture(tone) {
  return makeCanvasTexture(64, 64, (ctx, w, h) => {
    ctx.fillStyle = tone;
    ctx.fillRect(0, 0, w, h);
    ctx.globalAlpha = 0.18;
    for (let i = 0; i < 80; i++) {
      ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.12)';
      ctx.fillRect(Math.random() * w, Math.random() * h, 1.5, 1.5);
    }
    ctx.globalAlpha = 1;
  });
}

const SKIN_TONES = ['#f1c27d', '#d4a06a', '#b87a4a', '#8d5524', '#6b3d1f', '#c99268'];
const HAIR_TONES = ['#1a1a1a', '#2b1b0e', '#5a3825', '#8b5a2b', '#bfa06a', '#d6b37a'];

export function createPlayerVisual(p, team) {
  const group = new THREE.Group();
  const isGK = p.role === 'GK';
  const primary = isGK ? team.gkPrimary : team.primary;
  const secondary = isGK ? team.gkSecondary : team.secondary;
  const accent = isGK ? (team.gkAccent || team.accent) : (team.accent || team.secondary);
  const t = { primary, secondary, accent, style: team.style, short: team.short, id: team.id };
  const jerseyTex = makeJerseyTexture(t);
  const skinTone = SKIN_TONES[Math.abs(hash(p.id)) % SKIN_TONES.length];
  const hairTone = HAIR_TONES[Math.abs(hash(p.id + 'h')) % HAIR_TONES.length];

  const jerseyMat = new THREE.MeshStandardMaterial({ map: jerseyTex, roughness: 0.78, metalness: 0.04 });
  const shortsMat = new THREE.MeshStandardMaterial({ color: secondary, roughness: 0.85, metalness: 0.02 });
  const sockMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9 });
  const shoeMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.6, metalness: 0.15 });
  const skinMat = new THREE.MeshStandardMaterial({ map: makeSkinTexture(skinTone), roughness: 0.85, metalness: 0.0 });
  const hairMat = new THREE.MeshStandardMaterial({ color: hairTone, roughness: 0.95 });

  const root = new THREE.Group();
  const body = new THREE.Group();
  body.name = 'body';
  root.add(body);

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.78, 0.34), jerseyMat);
  torso.position.set(0, 1.18, 0);
  torso.castShadow = true;
  body.add(torso);

  const chest = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.16, 0.36), jerseyMat);
  chest.position.set(0, 1.42, 0.02);
  body.add(chest);

  const shorts = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.24, 0.4), shortsMat);
  shorts.position.set(0, 0.68, 0);
  shorts.castShadow = true;
  body.add(shorts);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.16, 8), skinMat);
  neck.position.set(0, 1.62, 0);
  body.add(neck);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.26, 14, 12), skinMat);
  head.position.set(0, 1.96, 0);
  head.castShadow = true;
  body.add(head);

  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.27, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.62), hairMat);
  hair.position.set(0, 2.0, 0.02);
  body.add(hair);

  const earL = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 6), skinMat);
  earL.position.set(-0.27, 1.96, 0);
  body.add(earL);
  const earR = earL.clone();
  earR.position.x = 0.27;
  body.add(earR);

  const eyeMat = new THREE.MeshStandardMaterial({ color: '#1a1a1a', roughness: 0.3 });
  const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.03, 6, 6), eyeMat);
  eyeL.position.set(-0.09, 2.0, 0.2);
  body.add(eyeL);
  const eyeR = eyeL.clone();
  eyeR.position.x = 0.09;
  body.add(eyeR);

  const makeArm = (side) => {
    const arm = new THREE.Group();
    const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.46, 8), jerseyMat);
    upper.position.set(0, -0.23, 0);
    arm.add(upper);
    const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.4, 8), skinMat);
    forearm.position.set(0, -0.68, 0);
    arm.add(forearm);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 6), skinMat);
    hand.position.set(0, -0.92, 0);
    arm.add(hand);
    arm.position.set(side * 0.4, 1.36, 0);
    return arm;
  };
  const armL = makeArm(-1);
  const armR = makeArm(1);
  body.add(armL, armR);

  const makeLeg = (side) => {
    const leg = new THREE.Group();
    const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.13, 0.46, 8), shortsMat);
    thigh.position.set(0, -0.23, 0);
    leg.add(thigh);
    const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.1, 0.44, 8), sockMat);
    shin.position.set(0, -0.68, 0);
    leg.add(shin);
    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.12, 0.36), shoeMat);
    shoe.position.set(0, -0.96, 0.06);
    leg.add(shoe);
    leg.position.set(side * 0.16, 0.4, 0);
    return leg;
  };
  const legL = makeLeg(-1);
  const legR = makeLeg(1);
  body.add(legL, legR);

  // GK qo'lqop rangi
  if (isGK) {
    const gloveMat = new THREE.MeshStandardMaterial({ color: accent, roughness: 0.6 });
    for (const arm of [armL, armR]) {
      const glove = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), gloveMat);
      glove.position.set(0, -0.96, 0);
      arm.add(glove);
    }
  }

  root.castShadow = true;
  root.traverse((o) => { if (o.isMesh) o.castShadow = true; });

  const visual = {
    root, body, armL, armR, legL, legR, torso, head,
    jerseyMat, skinMat, hairMat,
    lastRunPhase: 0,
    kickTimer: 0,
  };
  group.add(root);
  return { root: group, visual };
}

function hash(s) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = ((h << 5) - h + s.charCodeAt(i)) | 0;
  return h;
}

export function updatePlayerVisual(m, p, ball, time, dt, isActive) {
  const v = m.visual;
  const root = v.root;
  root.position.set(p.x, 0, p.z);

  const isRunning = p.state === 'run' || p.state === 'chase' || p.state === 'support' || p.state === 'press';
  const isSliding = p.state === 'slide';
  const isGK = p.role === 'GK';

  // Yuz yo'nalishi
  let faceAngle = p.facing || 0;
  if (p.vx || p.vz) faceAngle = Math.atan2(p.vx, p.vz);
  else if (ball) faceAngle = Math.atan2(ball.x - p.x, ball.z - p.z);
  const targetRot = faceAngle;
  const curRot = root.rotation.y;
  let diff = targetRot - curRot;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  root.rotation.y = curRot + diff * Math.min(1, dt * 12);

  const speed = Math.hypot(p.vx || 0, p.vz || 0);
  const runSpeed = Math.min(1, speed / 6.5);

  if (isSliding) {
    v.body.rotation.x = -0.95;
    v.body.position.y = 0.4;
    v.armL.rotation.x = -1.6;
    v.armR.rotation.x = -1.6;
    v.legL.rotation.x = 0.6;
    v.legR.rotation.x = 0.6;
  } else {
    v.body.position.y = 0;
    v.body.rotation.x = isRunning ? -0.08 * runSpeed : 0;
    const phase = time * (8 + runSpeed * 6) + (p.id.charCodeAt(0) % 7) * 0.7;
    const swing = isRunning ? Math.sin(phase) * 0.9 * (0.4 + 0.6 * runSpeed) : 0;
    const swing2 = isRunning ? Math.sin(phase + Math.PI) * 0.9 * (0.4 + 0.6 * runSpeed) : 0;
    const knee = isRunning ? Math.max(0, Math.sin(phase)) * 0.6 : 0;
    v.armL.rotation.x = swing;
    v.armR.rotation.x = swing2;
    v.armL.rotation.z = isRunning ? 0.12 : 0;
    v.armR.rotation.z = isRunning ? -0.12 : 0;
    v.legL.rotation.x = swing2 + knee;
    v.legR.rotation.x = swing + (isRunning ? Math.max(0, Math.sin(phase + Math.PI)) * 0.6 : 0);
    // To'p tepish harakati
    if (p.kickTimer && p.kickTimer > 0) {
      const kt = 1 - p.kickTimer / 0.28;
      const kick = Math.sin(kt * Math.PI) * 1.1;
      v.legR.rotation.x = -0.9 + kick;
      v.body.rotation.x = -0.12;
      v.armL.rotation.x = 0.4;
      v.armR.rotation.x = -0.3;
    }
  }

  // GK stance
  if (isGK && !isSliding) {
    v.armL.rotation.x = -0.5;
    v.armR.rotation.x = -0.5;
    v.armL.rotation.z = -0.35;
    v.armR.rotation.z = 0.35;
    v.legL.rotation.x = 0.15;
    v.legR.rotation.x = 0.15;
  }

  // Boshning egilishi
  v.head.rotation.x = isRunning ? -0.05 * runSpeed : 0;

  // Faol o'yinchi belgisi
  if (isActive) {
    // yorqinroq
  }
}

export function createBallVisual() {
  const group = new THREE.Group();
  const geo = new THREE.SphereGeometry(FIELD.ballRadius, 20, 16);
  const mat = new THREE.MeshStandardMaterial({ map: makeBallTexture(), roughness: 0.45, metalness: 0.05 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  group.add(mesh);
  // Yumshoq soya
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(FIELD.ballRadius * 1.9, 16),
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
    new THREE.RingGeometry(0.62, 0.82, 28),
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
    new THREE.RingGeometry(0.5, 0.72, 24),
    new THREE.MeshBasicMaterial({ color: '#facc15', transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.07;
  group.add(ring);
  const cone = new THREE.Mesh(
    new THREE.ConeGeometry(0.16, 0.3, 3),
    new THREE.MeshBasicMaterial({ color: '#facc15', transparent: true, opacity: 0.9 })
  );
  cone.position.y = 2.6;
  group.add(cone);
  return { group, ring, cone };
}
