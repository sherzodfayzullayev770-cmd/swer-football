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
  const geos = parts.map(([geom, matrix]) =>