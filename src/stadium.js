// SWER Football — 3D stadion: chim, chiziqlar, darvozalar, tribuna, reklama taxtalari, chiroqlar
import * as THREE from 'three';
import { mergeGeometries } from '../vendor/BufferGeometryUtils.js';
import { FIELD } from './sim.js';

const HX = FIELD.halfX;
const HZ = FIELD.halfZ;
const GW = FIELD.goalHalfWidth;
const GH = FIELD.goalHeight;
const GD = FIELD.goalDepth;

export function makeCanvasTexture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function roundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function makeGrassTexture(lowDetail = false) {
  return makeCanvasTexture(lowDetail ? 512 : 1024, lowDetail ? 512 : 1024, (ctx, w, h) => {
    const bands = 16;
    for (let i = 0; i < bands; i++) {
      const x0 = (i / bands) * w;
      const g = ctx.createLinearGradient(x0, 0, x0 + w / bands, 0);
      if (i % 2 === 0) {
        g.addColorStop(0, '#178f3f');
        g.addColorStop(0.5, '#1b9a45');
        g.addColorStop(1, '#168a3c');
      } else {
        g.addColorStop(0, '#0f7331');
        g.addColorStop(0.5, '#128036');
        g.addColorStop(1, '#0e6e2e');
      }
      ctx.fillStyle = g;
      ctx.fillRect(x0, 0, w / bands + 1, h);
    }
    // Subtle mowing lines across
    ctx.globalAlpha = 0.05;
    ctx.fillStyle = '#ffffff';
    for (let y = 0; y < h; y += 8) ctx.fillRect(0, y, w, 2);
    ctx.globalAlpha = 1;
    // Grass speckles
    for (let i = 0; i < (lowDetail ? 150 : 1500); i++) {
      const x = Math.random() * w;
      const y = Math.random() * h;
      const bright = Math.random() > 0.5;
      ctx.fillStyle = bright ? 'rgba(160,255,180,0.09)' : 'rgba(0,40,10,0.12)';
      ctx.fillRect(x, y, 1 + Math.random() * 2.5, 1 + Math.random() * 2.5);
    }
    // Slight vignette at edges
    const vg = ctx.createLinearGradient(0, 0, 0, h);
    vg.addColorStop(0, 'rgba(0,0,0,0.10)');
    vg.addColorStop(0.12, 'rgba(0,0,0,0)');
    vg.addColorStop(0.88, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,0.10)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, w, h);
  });
}

function makeBoardTexture(text, c1, c2, dark = '#050b18') {
  return makeCanvasTexture(512, 96, (ctx, w, h) => {
    const bg = ctx.createLinearGradient(0, 0, w, 0);
    bg.addColorStop(0, dark);
    bg.addColorStop(0.5, '#0c1a33');
    bg.addColorStop(1, dark);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    // LED diagonal accents
    ctx.globalAlpha = 0.18;
    for (let i = -h; i < w; i += 42) {
      ctx.fillStyle = i % 84 === 0 ? c1 : c2;
      ctx.beginPath();
      ctx.moveTo(i, h);
      ctx.lineTo(i + 18, h);
      ctx.lineTo(i + 18 + h, 0);
      ctx.lineTo(i + h, 0);
      ctx.closePath();
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    // LED pixel lines
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    for (let y = 0; y < h; y += 6) ctx.fillRect(0, y, w, 1.5);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    let size = 54;
    ctx.font = `900 ${size}px "Arial Black", Impact, Arial, sans-serif`;
    while (ctx.measureText(text).width > w - 46 && size > 24) {
      size -= 2;
      ctx.font = `900 ${size}px "Arial Black", Impact, Arial, sans-serif`;
    }
    const grad = ctx.createLinearGradient(0, 10, 0, h - 10);
    grad.addColorStop(0, c2);
    grad.addColorStop(0.5, '#ffffff');
    grad.addColorStop(1, c1);
    ctx.shadowColor = c1;
    ctx.shadowBlur = 16;
    ctx.fillStyle = grad;
    ctx.fillText(text, w / 2, h / 2 + 3);
    ctx.shadowBlur = 0;
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.strokeText(text, w / 2, h / 2 + 3);
  });
}

function makeGlowTexture() {
  const tex = makeCanvasTexture(128, 128, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(255,250,225,1)');
    g.addColorStop(0.25, 'rgba(255,244,200,0.75)');
    g.addColorStop(0.55, 'rgba(160,210,255,0.25)');
    g.addColorStop(1, 'rgba(80,140,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildStadium(scene, opts = {}) {
  const lowDetail = !!opts.lowDetail;
  const root = new THREE.Group();
  root.name = 'stadium';
  scene.add(root);

  // ---------- Sky dome ----------
  const skyGeo = new THREE.SphereGeometry(240, lowDetail ? 4 : 16, lowDetail ? 2 : 8);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      topColor: { value: new THREE.Color('#4fa3ff') },
      midColor: { value: new THREE.Color('#9fd0ff') },
      horizonColor: { value: new THREE.Color('#dfe9f7') },
    },
    vertexShader: `varying vec3 vPos; void main(){ vPos = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      uniform vec3 topColor; uniform vec3 midColor; uniform vec3 horizonColor;
      varying vec3 vPos;
      void main(){
        float h = normalize(vPos).y;
        vec3 col = mix(horizonColor, midColor, smoothstep(-0.02, 0.22, h));
        col = mix(col, topColor, smoothstep(0.18, 0.72, h));
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const sky = new THREE.Mesh(skyGeo, skyMat);
  sky.renderOrder = -10;
  root.add(sky);

  // Stars (mobile'da o'chirilgan)
  if (!lowDetail) {
    const n = 120;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const th = Math.random() * Math.PI * 2;
      const ph = Math.acos(0.18 + Math.random() * 0.8);
      const r = 210;
      pos[i * 3] = r * Math.sin(ph) * Math.cos(th);
      pos[i * 3 + 1] = r * Math.cos(ph) + 15;
      pos[i * 3 + 2] = r * Math.sin(ph) * Math.sin(th);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({ color: 0xbfdcff, size: 0.9, transparent: true, opacity: 0.45, fog: false, depthWrite: false, sizeAttenuation: true });
    const stars = new THREE.Points(geo, mat);
    root.add(stars);
  }

  // ---------- Ground around the pitch ----------
  const surround = new THREE.Mesh(
    new THREE.PlaneGeometry(190, 140),
    new THREE.MeshStandardMaterial({ color: '#0a162b', roughness: 0.95, metalness: 0.05 })
  );
  surround.rotation.x = -Math.PI / 2;
  surround.position.y = -0.09;
  surround.receiveShadow = true;
  root.add(surround);

  // Inner apron (dark track around the grass)
  const apron = new THREE.Mesh(
    new THREE.PlaneGeometry(96, 68),
    new THREE.MeshStandardMaterial({ color: '#12233f', roughness: 0.9 })
  );
  apron.rotation.x = -Math.PI / 2;
  apron.position.y = -0.05;
  apron.receiveShadow = true;
  root.add(apron);

  // ---------- Pitch ----------
  const grassTex = makeGrassTexture(lowDetail);
  grassTex.wrapS = THREE.ClampToEdgeWrapping;
  grassTex.wrapT = THREE.ClampToEdgeWrapping;
  const grass = new THREE.Mesh(
    new THREE.PlaneGeometry(HX * 2, HZ * 2),
    new THREE.MeshStandardMaterial({ map: grassTex, roughness: 0.96, metalness: 0.0 })
  );
  grass.rotation.x = -Math.PI / 2;
  grass.position.y = 0;
  grass.receiveShadow = true;
  root.add(grass);

  // ---------- Pitch lines ----------
  const lineMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.55, emissive: '#ffffff', emissiveIntensity: 0.16 });
  const lineGeos = [];
  const LW = 0.16;
  const lineBox = (x1, z1, x2, z2, width = LW, y = 0.022) => {
    const dx = x2 - x1, dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    if (len < 0.001) return;
    const g = new THREE.BoxGeometry(len, 0.03, width);
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3((x1 + x2) / 2, y, (z1 + z2) / 2),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -Math.atan2(dz, dx), 0)),
      new THREE.Vector3(1, 1, 1)
    );
    g.applyMatrix4(m);
    lineGeos.push(g);
  };
  // Outer boundary
  lineBox(-HX, -HZ, HX, -HZ);
  lineBox(-HX, HZ, HX, HZ);
  lineBox(-HX, -HZ, -HX, HZ);
  lineBox(HX, -HZ, HX, HZ);
  // Halfway line
  lineBox(0, -HZ, 0, HZ);

  const spot = (x, z, r = 0.2) => {
    const g = new THREE.CircleGeometry(r, 20);
    g.rotateX(-Math.PI / 2);
    g.translate(x, 0.04, z);
    lineGeos.push(g);
  };
  const ring = (x, z, r0, r1, seg = 64, start = 0, len = Math.PI * 2) => {
    const g = new THREE.RingGeometry(r0, r1, seg, 1, start, len);
    g.rotateX(-Math.PI / 2);
    g.translate(x, 0.04, z);
    lineGeos.push(g);
  };
  spot(0, 0, 0.24);
  ring(0, 0, FIELD.centerCircle - 0.08, FIELD.centerCircle + 0.08, lowDetail ? 32 : 48);

  for (const side of [-1, 1]) {
    const gx = side * HX;
    const bx = gx - side * FIELD.boxDepth; // penalty box line
    const sx = gx - side * FIELD.sixDepth; // six-yard line
    lineBox(bx, -FIELD.boxHalfWidth, bx, FIELD.boxHalfWidth);
    lineBox(gx, -FIELD.boxHalfWidth, bx, -FIELD.boxHalfWidth);
    lineBox(gx, FIELD.boxHalfWidth, bx, FIELD.boxHalfWidth);
    lineBox(sx, -FIELD.sixHalfWidth, sx, FIELD.sixHalfWidth);
    lineBox(gx, -FIELD.sixHalfWidth, sx, -FIELD.sixHalfWidth);
    lineBox(gx, FIELD.sixHalfWidth, sx, FIELD.sixHalfWidth);
    const px = gx - side * FIELD.penaltySpot;
    spot(px, 0, 0.2);
    // Penalty arc (outside the box)
    if (side > 0) ring(px, 0, 5.82, 5.98, lowDetail ? 16 : 24, -1.08, 2.16);
    else ring(px, 0, 5.82, 5.98, lowDetail ? 16 : 24, Math.PI - 1.08, 2.16);
  }

  // Corner arcs
  const cornerDefs = [
    [-HX, -HZ, 0], [HX, -HZ, Math.PI / 2], [HX, HZ, Math.PI], [-HX, HZ, -Math.PI / 2],
  ];
  for (const [cx, cz, start] of cornerDefs) {
    // quarter ring facing inward
    let a0 = start;
    if (cx < 0 && cz < 0) a0 = 0;
    else if (cx > 0 && cz < 0) a0 = Math.PI / 2;
    else if (cx > 0 && cz > 0) a0 = Math.PI;
    else a0 = Math.PI * 1.5;
    const g = new THREE.RingGeometry(0.82, 0.95, lowDetail ? 8 : 12, 1, a0, Math.PI / 2);
    g.rotateX(-Math.PI / 2);
    g.translate(cx, 0.04, cz);
    lineGeos.push(g);
  }
  {
    const merged = mergeGeometries(lineGeos, false);
    for (const g of lineGeos) g.dispose();
    const linesMesh = new THREE.Mesh(merged, lineMat);
    linesMesh.receiveShadow = true;
    root.add(linesMesh);
  }

  // ---------- Goals ----------
  const postMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.25, metalness: 0.35, emissive: '#cfe6ff', emissiveIntensity: 0.12 });
  const backMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.5, metalness: 0.2 });
  const netMat = new THREE.LineBasicMaterial({ color: '#e2f1ff', transparent: true, opacity: 0.6, depthWrite: false });

  const postGeos = [];
  const backGeos = [];
  const addBar = (geos, x1, y1, z1, x2, y2, z2, radius = 0.11) => {
    const a = new THREE.Vector3(x1, y1, z1);
    const b = new THREE.Vector3(x2, y2, z2);
    const len = a.distanceTo(b);
    const geo = new THREE.CylinderGeometry(radius, radius, len, lowDetail ? 6 : 8);
    const pos = a.clone().add(b).multiplyScalar(0.5);
    const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
    const m = new THREE.Matrix4().compose(pos, quat, new THREE.Vector3(1, 1, 1));
    geo.applyMatrix4(m);
    geos.push(geo);
  };

  for (const side of [-1, 1]) {
    const gx = side * HX;
    const bx = gx + side * GD;
    const backTop = GH * 0.72;
    // Front frame
    addBar(postGeos, gx, 0, -GW, gx, GH, -GW, 0.12);
    addBar(postGeos, gx, 0, GW, gx, GH, GW, 0.12);
    addBar(postGeos, gx, GH, -GW - 0.1, gx, GH, GW + 0.1, 0.12);
    // Back frame
    addBar(backGeos, bx, 0, -GW, bx, backTop, -GW, 0.07);
    addBar(backGeos, bx, 0, GW, bx, backTop, GW, 0.07);
    addBar(backGeos, bx, backTop, -GW, bx, backTop, GW, 0.07);
    addBar(backGeos, gx, 0.05, -GW, bx, 0.05, -GW, 0.06);
    addBar(backGeos, gx, 0.05, GW, bx, 0.05, GW, 0.06);
    addBar(backGeos, bx, 0.05, -GW, bx, 0.05, GW, 0.06);
    // Net grid
    const pts = [];
    const seg = (x1, y1, z1, x2, y2, z2) => pts.push(x1, y1, z1, x2, y2, z2);
    const zStep = 0.46;
    const yStep = 0.34;
    // back net
    for (let z = -GW; z <= GW + 0.001; z += zStep) seg(bx, 0.05, z, bx, backTop, z);
    for (let y = 0.05; y <= backTop + 0.001; y += yStep) seg(bx, y, -GW, bx, y, GW);
    // roof net
    for (let z = -GW; z <= GW + 0.001; z += zStep) {
      seg(gx, GH, z, bx, backTop, z);
    }
    const roofSteps = 7;
    for (let i = 0; i <= roofSteps; i++) {
      const t = i / roofSteps;
      const x = gx + (bx - gx) * t;
      const y = GH + (backTop - GH) * t;
      seg(x, y, -GW, x, y, GW);
    }
    // side nets
    for (const z of [-GW, GW]) {
      for (let i = 0; i <= roofSteps; i++) {
        const t = i / roofSteps;
        const x = gx + (bx - gx) * t;
        const topY = GH + (backTop - GH) * t;
        seg(x, 0.05, z, x, topY, z);
      }
      for (let y = 0.05; y <= GH + 0.001; y += yStep) {
        const t = Math.min(1, Math.max(0, (y - backTop) / (GH - backTop)));
        const xTop = y > backTop ? gx + (bx - gx) * (1 - (y - backTop) / (GH - backTop)) : bx;
        seg(gx, y, z, xTop, y, z);
      }
    }
    const netGeo = new THREE.BufferGeometry();
    netGeo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    root.add(new THREE.LineSegments(netGeo, netMat));
  }
  for (const [geos, mat, cast] of [[postGeos, postMat, !lowDetail], [backGeos, backMat, !lowDetail]]) {
    if (!geos.length) continue;
    const merged = mergeGeometries(geos, false);
    for (const g of geos) g.dispose();
    const mesh = new THREE.Mesh(merged, mat);
    mesh.castShadow = cast;
    root.add(mesh);
  }

  // ---------- Advertising boards ----------
  const boardDefs = [
    ['SWER FOOTBALL', '#22d3ee', '#f7253b'],
    ['SHERZOD FC', '#ffd23f', '#f7253b'],
    ['TOSHKENT', '#7dd3fc', '#2563eb'],
    ['BUXORO', '#facc15', '#10b981'],
    ['SAMARQAND', '#c4b5fd', '#7c3aed'],
    ['GOOL!', '#fb923c', '#f43f5e'],
  ];
  const boardH = 1.05;
  const boardY = 0.58;
  const boardZ = HZ + 2.7;
  const backingGeos = [];
  for (let i = 0; i < 6; i++) {
    const [text, c1, c2] = boardDefs[i];
    const tex = makeBoardTexture(text, c1, c2);
    const mat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false });
    const w = 10.4;
    for (const side of [-1, 1]) {
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(w, boardH), mat);
      plane.position.set(-26 + i * 10.4, boardY, side * boardZ);
      plane.rotation.y = side > 0 ? Math.PI : 0;
      root.add(plane);
      const g = new THREE.BoxGeometry(w + 0.15, boardH + 0.12, 0.25);
      g.translate(-26 + i * 10.4, boardY, side * (boardZ + 0.16));
      backingGeos.push(g);
    }
  }
  {
    const merged = mergeGeometries(backingGeos, false);
    for (const g of backingGeos) g.dispose();
    const backings = new THREE.Mesh(merged, new THREE.MeshStandardMaterial({ color: '#081120', roughness: 0.7 }));
    root.add(backings);
  }
  // Boards behind goals
  const goalBoardDefs = [
    ['SWER ARENA', '#67e8f9', '#0ea5e9'],
    ['FAIR PLAY', '#fde047', '#f59e0b'],
  ];
  for (const [text, c1, c2] of goalBoardDefs) {
    const mat = new THREE.MeshBasicMaterial({ map: makeBoardTexture(text, c1, c2), toneMapped: false });
    for (const side of [-1, 1]) {
      for (const zc of [-7, 7]) {
        const plane = new THREE.Mesh(new THREE.PlaneGeometry(11.4, boardH), mat);
        plane.position.set(side * (HX + 5.6), boardY, zc);
        plane.rotation.y = side > 0 ? -Math.PI / 2 : Math.PI / 2;
        root.add(plane);
      }
    }
  }

  // ---------- Stands ----------
  const stepMatA = new THREE.MeshStandardMaterial({ color: '#182a47', roughness: 0.9 });
  const stepMatB = new THREE.MeshStandardMaterial({ color: '#0f1e36', roughness: 0.9 });
  const frontWallMat = new THREE.MeshStandardMaterial({ color: '#0b1528', roughness: 0.85, metalness: 0.1 });

  const fanPalette = ['#f7253b', '#ffd23f', '#ffffff', '#1f7aff', '#7dd3fc', '#7c3aed', '#22d3ee', '#f97316', '#e11d48', '#facc15', '#e2e8f0', '#0ea5e9', '#fb7185', '#a3e635'];
  const standDefs = [
    // { origin, along: 'x'|'z', dir: vector step back, width, rows, depth, stepH, facing }
    { axis: 'x', centerX: 0, startZ: -(HZ + 5.4), back: -1, width: 90, rows: 8, depth: 1.5, stepH: 0.62, frontZ: -(HZ + 5.4) },
    { axis: 'z', centerZ: 0, startX: -(HX + 6.2), back: -1, width: 54, rows: 7, depth: 1.45, stepH: 0.64 },
    { axis: 'z', centerZ: 0, startX: HX + 6.2, back: 1, width: 54, rows: 7, depth: 1.45, stepH: 0.64 },
  ];

  // Compute fan positions first
  const fanSpots = [];
  for (const st of standDefs) {
    const __rows = lowDetail ? Math.max(3, st.rows - 4) : st.rows;
    for (let r = 0; r < __rows; r++) {
      const topY = (r + 1) * st.stepH;
      const count = Math.floor(st.width / 0.92);
      for (let k = 0; k < count; k++) {
        if (Math.random() < (lowDetail ? 0.95 : 0.18)) continue;
        const along = -st.width / 2 + 0.55 + k * 0.92 + (Math.random() - 0.5) * 0.18;
        const backOff = r * st.depth + st.depth * 0.52 + (Math.random() - 0.5) * 0.2;
        if (st.axis === 'x') {
          fanSpots.push({ x: along, y: topY + 0.42, z: st.startZ + st.back * backOff });
        } else {
          fanSpots.push({ x: st.startX + st.back * backOff, y: topY + 0.42, z: along });
        }
      }
    }
  }

  const stepGeosA = [], stepGeosB = [], wallGeos = [];
  const wallH = 1.5;
  for (const st of standDefs) {
    const __rows = lowDetail ? Math.max(3, st.rows - 4) : st.rows;
    for (let r = 0; r < __rows; r++) {
      const h = (r + 1) * st.stepH;
      let geo, pos;
      if (st.axis === 'x') {
        geo = new THREE.BoxGeometry(st.width, h, st.depth + 0.08);
        pos = [st.centerX, h / 2, st.startZ + st.back * (r * st.depth + st.depth / 2)];
      } else {
        geo = new THREE.BoxGeometry(st.depth + 0.08, h, st.width);
        pos = [st.startX + st.back * (r * st.depth + st.depth / 2), h / 2, st.centerZ];
      }
      geo.translate(pos[0], pos[1], pos[2]);
      (r % 2 === 0 ? stepGeosA : stepGeosB).push(geo);
    }
    if (st.axis === 'x') {
      const g = new THREE.BoxGeometry(st.width + 2, wallH, 0.45);
      g.translate(st.centerX, wallH / 2, st.startZ + 0.25);
      wallGeos.push(g);
    } else {
      const g = new THREE.BoxGeometry(0.45, wallH, st.width + 2);
      g.translate(st.startX - st.back * 0.25, wallH / 2, st.centerZ);
      wallGeos.push(g);
    }
  }
  for (const [geos, mat] of [[stepGeosA, stepMatA], [stepGeosB, stepMatB], [wallGeos, frontWallMat]]) {
    if (!geos.length) continue;
    const merged = mergeGeometries(geos, false);
    for (const g of geos) g.dispose();
    const mesh = new THREE.Mesh(merged, mat);
    mesh.receiveShadow = true;
    root.add(mesh);
  }

  // Spectators via InstancedMesh
  {
    const fanGeo = new THREE.SphereGeometry(0.3, lowDetail ? 3 : 5, lowDetail ? 2 : 4);
    const fanMat = new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0.0 });
    const fans = new THREE.InstancedMesh(fanGeo, fanMat, fanSpots.length);
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    for (let i = 0; i < fanSpots.length; i++) {
      const f = fanSpots[i];
      dummy.position.set(f.x, f.y, f.z);
      const s = 0.85 + Math.random() * 0.38;
      dummy.scale.set(s * 0.7, s * 1.28, s * 0.7);
      dummy.rotation.set(0, Math.random() * Math.PI, (Math.random() - 0.5) * 0.12);
      dummy.updateMatrix();
      fans.setMatrixAt(i, dummy.matrix);
      color.set(fanPalette[Math.floor(Math.random() * fanPalette.length)]);
      // slight brightness variance
      color.offsetHSL((Math.random() - 0.5) * 0.03, 0, (Math.random() - 0.5) * 0.12);
      fans.setColorAt(i, color);
    }
    fans.instanceMatrix.needsUpdate = true;
    if (fans.instanceColor) fans.instanceColor.needsUpdate = true;
    root.add(fans);
  }

  // Far stand roof + glowing strip + big stadium sign
  {
    const roof = new THREE.Mesh(
      new THREE.BoxGeometry(94, 0.5, 10),
      new THREE.MeshStandardMaterial({ color: '#0b1730', roughness: 0.7, metalness: 0.2 })
    );
    roof.position.set(0, 8.9, -(HZ + 5.4) - 11.5);
    roof.rotation.x = 0.06;
    root.add(roof);
    // Roof support pillars
    const pillarMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.6, metalness: 0.4 });
    const pillarGeos = [];
    for (const px of [-38, -19, 0, 19, 38]) {
      const g = new THREE.BoxGeometry(0.35, 8.9, 0.35);
      g.translate(px, 4.45, -(HZ + 5.4) - 1.2);
      pillarGeos.push(g);
    }
    const pillarMesh = new THREE.Mesh(mergeGeometries(pillarGeos, false), pillarMat);
    pillarGeos.forEach((g) => g.dispose());
    root.add(pillarMesh);
    const strip = new THREE.Mesh(
      new THREE.PlaneGeometry(86, 0.35),
      new THREE.MeshBasicMaterial({ color: '#e0f2fe', toneMapped: false })
    );
    strip.position.set(0, 8.4, -(HZ + 5.4) - 6.6);
    strip.rotation.x = 0.35;
    root.add(strip);

    const signTex = makeCanvasTexture(1024, 160, (ctx, w, h) => {
      ctx.fillStyle = '#050b18';
      roundedRect(ctx, 4, 4, w - 8, h - 8, 26);
      ctx.fillStyle = '#050b18';
      ctx.fill();
      ctx.lineWidth = 5;
      ctx.strokeStyle = 'rgba(34,211,238,0.55)';
      roundedRect(ctx, 8, 8, w - 16, h - 16, 24);
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '900 104px "Arial Black", Impact, Arial, sans-serif';
      const g = ctx.createLinearGradient(0, 20, 0, h - 20);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.45, '#67e8f9');
      g.addColorStop(1, '#f7253b');
      ctx.shadowColor = '#22d3ee';
      ctx.shadowBlur = 26;
      ctx.fillStyle = g;
      ctx.fillText('SWER FOOTBALL', w / 2, h / 2 + 6);
      ctx.shadowBlur = 0;
    });
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(24, 3.75),
      new THREE.MeshBasicMaterial({ map: signTex, toneMapped: false, transparent: true })
    );
    sign.position.set(0, 6.75, -(HZ + 5.4) - 0.9);
    root.add(sign);

    // Team banners on stand rails
    const bannerDefs = [
      ['SHERZOD FC', '#f7253b', -26], ['TOSHKENT', '#1f7aff', 26],
    ];
    for (const [txt, col, x] of bannerDefs) {
      const tex = makeCanvasTexture(512, 512, (ctx, w, h) => {
        ctx.fillStyle = col;
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = 'rgba(0,0,0,0.25)';
        ctx.fillRect(0, 0, w, 26);
        ctx.fillRect(0, h - 26, w, 26);
        ctx.save();
        ctx.translate(w / 2, h / 2);
        ctx.rotate(-Math.PI / 2);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = '900 76px "Arial Black", Impact, Arial, sans-serif';
        ctx.fillStyle = '#ffffff';
        ctx.fillText(txt, 0, 6);
        ctx.restore();
      });
      const ban = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 5.0), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85 }));
      ban.position.set(x, 3.4, -(HZ + 5.4) + 0.08);
      root.add(ban);
    }
  }

  // ---------- Corner flags ----------
  {
    const poleMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.4, metalness: 0.2 });
    const flagMat = new THREE.MeshStandardMaterial({ color: '#f7253b', roughness: 0.7, side: THREE.DoubleSide });
    const poleGeos = [], flagGeos = [];
    const corners = [[-HX, -HZ], [HX, -HZ], [HX, HZ], [-HX, HZ]];
    for (const [cx, cz] of corners) {
      const pole = new THREE.CylinderGeometry(0.035, 0.035, 1.35, 6);
      pole.translate(cx, 0.675, cz);
      poleGeos.push(pole);
      const flag = new THREE.PlaneGeometry(0.55, 0.32);
      const fx = cx === 0 ? 0 : (cx > 0 ? -0.28 : 0.28);
      const fz = cz === 0 ? 0 : (cz > 0 ? -0.28 : 0.28);
      flag.translate(cx + fx, 1.18, cz + fz);
      flagGeos.push(flag);
    }
    const poleMesh = new THREE.Mesh(mergeGeometries(poleGeos, false), poleMat);
    poleGeos.forEach((g) => g.dispose());
    const flagMesh = new THREE.Mesh(mergeGeometries(flagGeos, false), flagMat);
    flagGeos.forEach((g) => g.dispose());
    root.add(poleMesh, flagMesh);
  }

  // ---------- Floodlight towers ----------
  const glowTex = makeGlowTexture();
  const towerMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.55, metalness: 0.5 });
  const lampMat = new THREE.MeshBasicMaterial({ color: '#fff8dc', toneMapped: false });
  const towers = [
    [-(HX + 12), -(HZ + 13)], [HX + 12, -(HZ + 13)],
    [-(HX + 13), HZ + 14], [HX + 13, HZ + 14],
  ];
  const poleGeos = [], frameGeos = [], lampGeos = [];
  const frameMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.6, metalness: 0.4 });
  for (const [tx, tz] of towers) {
    const poleGeo = new THREE.CylinderGeometry(0.3, 0.5, 24, 8);
    poleGeo.translate(tx, 12, tz);
    poleGeos.push(poleGeo);
    const panel = new THREE.Object3D();
    panel.position.set(tx, 24.2, tz);
    panel.lookAt(0, 1, 0);
    panel.updateMatrix();
    const frameGeo = new THREE.BoxGeometry(5.6, 2.6, 0.5).applyMatrix4(panel.matrix);
    frameGeos.push(frameGeo);
    const lampRows = lowDetail ? 1 : 2;
    const lampCols = lowDetail ? 3 : 5;
    for (let r = 0; r < lampRows; r++) {
      for (let c = 0; c < lampCols; c++) {
        const lampGeo = new THREE.PlaneGeometry(0.85, 0.85);
        lampGeo.translate(-1.575 + c * 1.05, -0.58 + r * 1.16, 0.27);
        lampGeo.applyMatrix4(panel.matrix);
        lampGeos.push(lampGeo);
      }
    }
    const glowMat = new THREE.SpriteMaterial({ map: glowTex, color: 0xfff3cc, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    const glow = new THREE.Sprite(glowMat);
    glow.scale.set(16, 12, 1);
    glow.position.set(0, 0, 0.8).applyMatrix4(panel.matrix);
    root.add(glow);
  }
  for (const [geos, mat] of [[poleGeos, towerMat], [frameGeos, frameMat], [lampGeos, lampMat]]) {
    const merged = mergeGeometries(geos, false);
    for (const g of geos) g.dispose();
    const mesh = new THREE.Mesh(merged, mat);
    root.add(mesh);
  }

  // ---------- Lights ----------
  const hemi = new THREE.HemisphereLight('#bfe3ff', '#2b5a2b', lowDetail ? 1.15 : 1.35);
  scene.add(hemi);

  const key = new THREE.DirectionalLight('#fff2d6', lowDetail ? 1.7 : 2.2);
  key.position.set(20, 40, 16);
  key.target.position.set(0, 0, 0);
  key.castShadow = !lowDetail;
  key.shadow.mapSize.set(512, 512);
  key.shadow.camera.left = -44;
  key.shadow.camera.right = 44;
  key.shadow.camera.top = 32;
  key.shadow.camera.bottom = -32;
  key.shadow.camera.near = 2;
  key.shadow.camera.far = 100;
  key.shadow.bias = -0.0005;
  key.shadow.normalBias = 0.035;
  scene.add(key);
  scene.add(key.target);

  const fill = new THREE.DirectionalLight('#9fd6ff', lowDetail ? 0.65 : 0.9);
  fill.position.set(-24, 24, -16);
  scene.add(fill);

  if (!lowDetail) {
    const rim = new THREE.DirectionalLight('#ffcf9a', 0.5);
    rim.position.set(0, 12, -30);
    scene.add(rim);
  }

  if (lowDetail) {
    root.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
  }
  return { root, key, hemi, fill };
}
