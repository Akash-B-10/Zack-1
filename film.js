import * as THREE from 'three';
import { WORDS, CHUNKS, ENV, AUDIO_DUR, LINES } from './data.js';

// How a Broken Bone Heals — 3D Medical Short (1080x1920, 30 fps)
// Bright light-blue studio style, realistic skin & bone textures, macro biological close-ups

const W = 720, H = 1280, PI = Math.PI, V3 = THREE.Vector3;
let T = 0;

const out = document.getElementById('out');
const octx = out.getContext('2d');

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setSize(W * 1.5, H * 1.5);
renderer.setPixelRatio(1);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.setClearColor(0x000000, 0);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(34, W / H, 0.05, 100);

// ---------- deterministic math helpers ----------
const hash = n => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123; return x - Math.floor(x); };
const cl = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const ss = x => { const t = cl(x); return t * t * (3 - 2 * t); };
const lerp = (a, b, k) => a + (b - a) * k;
const envAt = t => ENV[Math.min(ENV.length - 1, Math.max(0, Math.round(t * 30)))] || 0;

// ---------- studio lighting ----------
const hemi = new THREE.HemisphereLight(0xf2f9ff, 0xc8b5a6, 1.35);
scene.add(hemi);

const keyLight = new THREE.DirectionalLight(0xffffff, 1.9);
keyLight.position.set(4.2, 6.0, 5.5);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(1024, 1024);
keyLight.shadow.camera.near = 1;
keyLight.shadow.camera.far = 20;
keyLight.shadow.camera.left = -4;
keyLight.shadow.camera.right = 4;
keyLight.shadow.camera.top = 5;
keyLight.shadow.camera.bottom = -5;
keyLight.shadow.bias = -0.0008;
scene.add(keyLight);

const fillLight = new THREE.DirectionalLight(0xcfe9ff, 0.85);
fillLight.position.set(-4.5, 2.0, 3.0);
scene.add(fillLight);

const rimLight = new THREE.DirectionalLight(0xdbf0ff, 1.1);
rimLight.position.set(-1.5, 4.0, -5.5);
scene.add(rimLight);

// ---------- procedural realistic textures ----------
function makeTex(w, h, drawFn, isColor = true) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  drawFn(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (isColor) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// Skin albedo + pores + fine hairs
const skinMap = makeTex(512, 512, (g, w, h) => {
  const gr = g.createLinearGradient(0, 0, w, h);
  gr.addColorStop(0, '#e8b698');
  gr.addColorStop(0.5, '#e2ab8a');
  gr.addColorStop(1, '#d89d7c');
  g.fillStyle = gr;
  g.fillRect(0, 0, w, h);
  // Subtle warmth mottling
  for (let i = 0; i < 400; i++) {
    const x = hash(i * 3.1) * w, y = hash(i * 7.3) * h, r = 6 + hash(i * 11.7) * 18;
    g.fillStyle = i % 2 ? 'rgba(215,130,105,0.06)' : 'rgba(255,222,200,0.06)';
    g.beginPath(); g.arc(x, y, r, 0, 2 * PI); g.fill();
  }
  // Skin pores
  for (let i = 0; i < 2400; i++) {
    const x = hash(i * 13.7) * w, y = hash(i * 19.3) * h;
    g.fillStyle = 'rgba(135,78,56,0.16)';
    g.beginPath(); g.arc(x, y, 0.9 + hash(i) * 0.9, 0, 2 * PI); g.fill();
  }
  // Fine arm/leg hairs
  g.strokeStyle = 'rgba(75,52,38,0.22)';
  g.lineWidth = 0.9;
  for (let i = 0; i < 360; i++) {
    const x = hash(i * 29.1) * w, y = hash(i * 31.7) * h;
    const len = 5 + hash(i * 5.3) * 8;
    const ang = -0.35 + (hash(i * 9.9) - 0.5) * 0.25;
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(x + Math.cos(ang) * len * 0.5, y + Math.sin(ang) * len * 0.5 - 1.5, x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    g.stroke();
  }
});

const skinBump = makeTex(256, 256, (g, w, h) => {
  g.fillStyle = '#808080';
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < 1800; i++) {
    const x = hash(i * 13.7) * w, y = hash(i * 19.3) * h;
    g.fillStyle = '#505050';
    g.beginPath(); g.arc(x, y, 1.0, 0, 2 * PI); g.fill();
  }
}, false);

// Muscle tissue fiber texture
const muscleMap = makeTex(256, 256, (g, w, h) => {
  g.fillStyle = '#c45055';
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < 140; i++) {
    const x = hash(i * 4.3) * w;
    g.strokeStyle = i % 3 === 0 ? 'rgba(245,180,175,0.22)' : 'rgba(135,30,38,0.28)';
    g.lineWidth = 1.5 + hash(i) * 3;
    g.beginPath(); g.moveTo(x, 0); g.lineTo(x + (hash(i * 2.1) - 0.5) * 14, h); g.stroke();
  }
});

// Bone cortical ivory texture
const boneMap = makeTex(512, 512, (g, w, h) => {
  g.fillStyle = '#f2ead7';
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < 450; i++) {
    const x = hash(i * 8.1) * w, y = hash(i * 17.2) * h;
    g.fillStyle = i % 2 ? 'rgba(210,192,162,0.18)' : 'rgba(255,252,244,0.22)';
    g.fillRect(x, y, 2 + hash(i) * 4, 18 + hash(i * 2.3) * 40);
  }
  for (let i = 0; i < 900; i++) {
    const x = hash(i * 23.4) * w, y = hash(i * 41.1) * h;
    g.fillStyle = 'rgba(180,160,130,0.14)';
    g.beginPath(); g.arc(x, y, 0.8 + hash(i) * 1.4, 0, 2 * PI); g.fill();
  }
});

const boneBump = makeTex(256, 256, (g, w, h) => {
  g.fillStyle = '#808080';
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < 900; i++) {
    const x = hash(i * 23.4) * w, y = hash(i * 41.1) * h;
    g.fillStyle = i % 2 ? '#989898' : '#686868';
    g.fillRect(x, y, 2, 10 + hash(i) * 16);
  }
}, false);

// Spongy marrow / trabecular fracture face texture
const marrowMap = makeTex(256, 256, (g, w, h) => {
  g.fillStyle = '#a6383b';
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < 650; i++) {
    const x = hash(i * 6.7) * w, y = hash(i * 11.1) * h, r = 2 + hash(i) * 5;
    g.fillStyle = i % 3 === 0 ? '#d8b798' : '#781d22';
    g.beginPath(); g.arc(x, y, r, 0, 2 * PI); g.fill();
  }
});

// ---------- main anatomical assembly ----------
const rig = new THREE.Group();
scene.add(rig);

// 1. Limb Skin Shell (with cutaway arc open toward +Z so camera sees inside clearly)
// Lathe profile of a human lower leg / forearm
function buildLimbGeometry(radiusScale, thetaStart, thetaLength, segs = 48) {
  const pts = [];
  for (let i = 0; i <= 28; i++) {
    const v = i / 28; // 0 bottom -> 1 top
    const y = lerp(-4.2, 4.2, v);
    // Natural anatomical taper (wider at top calf/forearm, sleeker near ankle/wrist)
    const r = (0.98 + 0.24 * Math.sin(v * PI * 0.95) + 0.16 * v) * radiusScale;
    pts.push(new THREE.Vector2(r, y));
  }
  return new THREE.LatheGeometry(pts, segs, thetaStart, thetaLength);
}

// Back/side cutaway shell (leaves a 125-degree front window facing camera)
const skinMat = new THREE.MeshStandardMaterial({
  map: skinMap, bumpMap: skinBump, bumpScale: 0.015,
  roughness: 0.58, metalness: 0.02, side: THREE.DoubleSide, transparent: true, opacity: 1.0
});
// In Three.js LatheGeometry, theta=0 is +X, PI/2 is -Z, PI is -X, 1.5*PI is +Z.
// Leaving a clean opening centered around +Z (theta = 1.5*PI -> from 1.15*PI to 1.85*PI is open):
const skinShellGeo = buildLimbGeometry(1.0, 1.86 * PI, 1.28 * PI, 48);
const skinShell = new THREE.Mesh(skinShellGeo, skinMat);
skinShell.castShadow = true;
skinShell.receiveShadow = true;
rig.add(skinShell);

// Front translucent cover (closes smoothly at the start and end!)
const skinFrontMat = new THREE.MeshStandardMaterial({
  map: skinMap, bumpMap: skinBump, bumpScale: 0.015,
  roughness: 0.55, metalness: 0.02, transparent: true, opacity: 0.0, depthWrite: false
});
const skinFrontGeo = buildLimbGeometry(1.004, 1.13 * PI, 0.74 * PI, 32);
const skinFront = new THREE.Mesh(skinFrontGeo, skinFrontMat);
rig.add(skinFront);

// Inner muscle / subcutaneous cutaway layer
const muscleMat = new THREE.MeshStandardMaterial({
  map: muscleMap, roughness: 0.65, metalness: 0.04, side: THREE.DoubleSide, transparent: true, opacity: 0.92
});
const muscleGeo = buildLimbGeometry(0.92, 1.88 * PI, 1.24 * PI, 42);
const muscleShell = new THREE.Mesh(muscleGeo, muscleMat);
muscleShell.receiveShadow = true;
rig.add(muscleShell);

// 2. Two-Part Long Bone (Upper & Lower Halves meeting at y = 0 with jagged fracture edge)
const boneMat = new THREE.MeshStandardMaterial({
  map: boneMap, bumpMap: boneBump, bumpScale: 0.02,
  roughness: 0.42, metalness: 0.04
});
const marrowMat = new THREE.MeshStandardMaterial({
  map: marrowMap, roughness: 0.72, metalness: 0.02
});

function buildBoneHalf(isUpper) {
  const grp = new THREE.Group();
  const dir = isUpper ? 1 : -1;
  // Shaft profile from fracture (y=0) to flared epiphysis (y=+-3.9)
  const pts = [];
  for (let i = 0; i <= 24; i++) {
    const v = i / 24;
    const y = dir * lerp(0.0, 3.9, v);
    let r = 0.36;
    if (v > 0.68) {
      const e = (v - 0.68) / 0.32;
      r = 0.36 + 0.28 * Math.sin(e * PI * 0.85);
    } else {
      r = 0.35 + 0.03 * Math.sin(v * PI);
    }
    pts.push(new THREE.Vector2(r, y));
  }
  const geo = new THREE.LatheGeometry(pts, 36);
  // Displace vertices near y=0 to create a realistic jagged oblique fracture line!
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const distFromBreak = Math.abs(y);
    if (distFromBreak < 0.35) {
      const ang = Math.atan2(z, x);
      const jag = 0.14 * Math.sin(ang * 3.0 + 0.4) + 0.08 * Math.cos(ang * 5.0 - 0.7) + 0.05 * Math.sin(ang * 2.0);
      const w = 1.0 - distFromBreak / 0.35;
      pos.setY(i, y + jag * w);
    }
  }
  geo.computeVertexNormals();
  const shaft = new THREE.Mesh(geo, boneMat);
  shaft.castShadow = true;
  shaft.receiveShadow = true;
  grp.add(shaft);

  // Inner spongy marrow cap at the fracture face
  const capGeo = new THREE.CircleGeometry(0.355, 32);
  capGeo.rotateX(isUpper ? PI / 2 : -PI / 2);
  const cpos = capGeo.attributes.position;
  for (let i = 0; i < cpos.count; i++) {
    const x = cpos.getX(i), z = cpos.getZ(i);
    const r = Math.hypot(x, z);
    const ang = Math.atan2(z, x);
    const jag = 0.14 * Math.sin(ang * 3.0 + 0.4) + 0.08 * Math.cos(ang * 5.0 - 0.7) + 0.05 * Math.sin(ang * 2.0);
    cpos.setY(i, jag * cl(r / 0.355));
  }
  capGeo.computeVertexNormals();
  const cap = new THREE.Mesh(capGeo, marrowMat);
  grp.add(cap);

  return grp;
}

const boneUpper = buildBoneHalf(true);
const boneLower = buildBoneHalf(false);
rig.add(boneUpper, boneLower);

// Glowing fracture seam ring (highlights the snap, fades out as bone heals)
const crackRingMat = new THREE.MeshBasicMaterial({ color: 0xff3b30, transparent: true, opacity: 0.0 });
const crackRingGeo = new THREE.TorusGeometry(0.375, 0.024, 12, 40);
crackRingGeo.rotateX(PI / 2);
const crackRing = new THREE.Mesh(crackRingGeo, crackRingMat);
rig.add(crackRing);

// 3. Periosteal Blood Vessels (running along the bone sides)
const vesselsGroup = new THREE.Group();
rig.add(vesselsGroup);
const arteryMat = new THREE.MeshStandardMaterial({ color: 0xd9232e, roughness: 0.35, metalness: 0.08 });
const veinMat = new THREE.MeshStandardMaterial({ color: 0x3b67b8, roughness: 0.4, metalness: 0.06 });

for (let i = 0; i < 6; i++) {
  const ang = -0.7 + i * 0.28;
  const sideSign = i % 2 === 0 ? 1 : -1;
  const mat = i % 3 === 0 ? veinMat : arteryMat;
  // Upper vessel segment
  const ptsUp = [];
  const ptsDn = [];
  for (let s = 0; s <= 12; s++) {
    const t = s / 12;
    const rad = 0.39 + 0.025 * Math.sin(t * 9 + i);
    const a = ang + 0.12 * Math.sin(t * 5 + i);
    ptsUp.push(new V3(Math.sin(a) * rad, lerp(0.14, 3.2, t), Math.cos(a) * rad));
    ptsDn.push(new V3(Math.sin(a) * rad, lerp(-0.14, -3.2, t), Math.cos(a) * rad));
  }
  const cUp = new THREE.CatmullRomCurve3(ptsUp);
  const cDn = new THREE.CatmullRomCurve3(ptsDn);
  vesselsGroup.add(new THREE.Mesh(new THREE.TubeGeometry(cUp, 20, 0.018, 8, false), mat));
  vesselsGroup.add(new THREE.Mesh(new THREE.TubeGeometry(cDn, 20, 0.018, 8, false), mat));
}

// 4. Red Blood Cells (bursting out & flooding the fracture gap)
const bloodGroup = new THREE.Group();
rig.add(bloodGroup);
const rbcGeo = new THREE.SphereGeometry(0.052, 12, 10);
rbcGeo.scale(1.0, 0.48, 1.0); // Biconcave disc shape
const rbcMat = new THREE.MeshStandardMaterial({ color: 0xd61927, roughness: 0.28, metalness: 0.08, emissive: 0x3b0408, emissiveIntensity: 0.35 });
const rbcData = [];
for (let i = 0; i < 85; i++) {
  const m = new THREE.Mesh(rbcGeo, rbcMat);
  const ang = hash(i * 3.7) * 2 * PI;
  const rad = 0.06 + hash(i * 5.9) * 0.48;
  const yOff = (hash(i * 11.3) - 0.5) * 0.65;
  m.rotation.set(hash(i) * PI, hash(i * 2) * PI, hash(i * 3) * PI);
  bloodGroup.add(m);
  rbcData.push({ mesh: m, ang, rad, yOff, spd: 0.6 + hash(i * 7.1) * 1.4, phase: hash(i * 13.3) * 6.28 });
}

// 5. Hematoma Blood Clot (glossy organic crimson bulge)
const hematomaGeo = new THREE.SphereGeometry(0.62, 32, 24);
const hPos = hematomaGeo.attributes.position;
for (let i = 0; i < hPos.count; i++) {
  const x = hPos.getX(i), y = hPos.getY(i), z = hPos.getZ(i);
  const n = 1.0 + 0.09 * Math.sin(x * 7 + y * 5) + 0.07 * Math.cos(z * 8 - y * 6);
  hPos.setXYZ(i, x * n * 0.95, y * n * 1.25, z * n * 0.95);
}
hematomaGeo.computeVertexNormals();
const hematomaMat = new THREE.MeshStandardMaterial({
  color: 0x9e111b, roughness: 0.22, metalness: 0.08,
  emissive: 0x2e0205, emissiveIntensity: 0.3,
  transparent: true, opacity: 0.0, depthWrite: false
});
const hematoma = new THREE.Mesh(hematomaGeo, hematomaMat);
rig.add(hematoma);

// 6. Fibrin Fiber Web (golden-ivory sticky threads crisscrossing the fracture)
const fibrinGroup = new THREE.Group();
rig.add(fibrinGroup);
const fibrinMat = new THREE.MeshStandardMaterial({
  color: 0xf7e3a8, roughness: 0.45, metalness: 0.05,
  emissive: 0x5c4a18, emissiveIntensity: 0.25, transparent: true, opacity: 0.0
});
for (let i = 0; i < 28; i++) {
  const a1 = hash(i * 4.1) * 2 * PI;
  const a2 = a1 + (hash(i * 9.3) - 0.5) * 1.8;
  const r1 = 0.34 + hash(i * 2.7) * 0.16;
  const r2 = 0.34 + hash(i * 6.1) * 0.16;
  const p0 = new V3(Math.sin(a1) * r1, 0.22 + hash(i * 1.3) * 0.35, Math.cos(a1) * r1);
  const p1 = new V3(Math.sin((a1 + a2) * 0.5) * (r1 + 0.12), (hash(i * 5.1) - 0.5) * 0.15, Math.cos((a1 + a2) * 0.5) * (r1 + 0.12));
  const p2 = new V3(Math.sin(a2) * r2, -0.22 - hash(i * 8.7) * 0.35, Math.cos(a2) * r2);
  const curve = new THREE.CatmullRomCurve3([p0, p1, p2]);
  fibrinGroup.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 14, 0.011, 6, false), fibrinMat));
}

// 7. Dead Bone Splinters + Macrophage Cleanup Cells
const splintersGroup = new THREE.Group();
rig.add(splintersGroup);
const splinterGeo = new THREE.DodecahedronGeometry(0.055, 0);
const splinterMat = new THREE.MeshStandardMaterial({ color: 0xd9cdb6, roughness: 0.75 });
const splinters = [];
for (let i = 0; i < 22; i++) {
  const m = new THREE.Mesh(splinterGeo, splinterMat);
  const ang = -1.1 + hash(i * 5.3) * 2.2;
  const rad = 0.32 + hash(i * 3.1) * 0.26;
  const y = (hash(i * 8.9) - 0.5) * 0.42;
  m.position.set(Math.sin(ang) * rad, y, Math.cos(ang) * rad);
  m.scale.set(1.2, 0.6, 0.8);
  m.rotation.set(hash(i) * 5, hash(i * 2) * 5, hash(i * 3) * 5);
  splintersGroup.add(m);
  splinters.push({ mesh: m, basePos: m.position.clone(), clearAt: 0.15 + hash(i * 12.1) * 0.7 });
}

const macroGroup = new THREE.Group();
rig.add(macroGroup);
const macroGeo = new THREE.IcosahedronGeometry(0.082, 2);
const mPos = macroGeo.attributes.position;
for (let i = 0; i < mPos.count; i++) {
  const x = mPos.getX(i), y = mPos.getY(i), z = mPos.getZ(i);
  const bump = 1.0 + 0.18 * Math.sin(x * 38) * Math.cos(y * 38);
  mPos.setXYZ(i, x * bump, y * bump, z * bump);
}
macroGeo.computeVertexNormals();
const macroMat = new THREE.MeshStandardMaterial({
  color: 0x6fd4ff, roughness: 0.32, metalness: 0.05,
  emissive: 0x166899, emissiveIntensity: 0.35
});
const macros = [];
for (let i = 0; i < 16; i++) {
  const m = new THREE.Mesh(macroGeo, macroMat);
  macroGroup.add(m);
  macros.push({
    mesh: m,
    ang0: -1.1 + hash(i * 7.7) * 2.2,
    rad: 0.46 + hash(i * 4.3) * 0.22,
    y0: (hash(i * 9.1) - 0.5) * 0.7,
    spd: 0.7 + hash(i * 2.9) * 0.9,
    phase: hash(i * 15.1) * 6.28
  });
}

// 8. Sprouting New Capillaries (bridging the gap during cleanup)
const capGroup = new THREE.Group();
rig.add(capGroup);
const capMat = new THREE.MeshStandardMaterial({
  color: 0xff3042, roughness: 0.32, emissive: 0x5c0810, emissiveIntensity: 0.3
});
const capMeshes = [];
for (let i = 0; i < 14; i++) {
  const ang = -0.95 + (i / 13) * 1.9;
  const r = 0.41 + (i % 2) * 0.06;
  const p0 = new V3(Math.sin(ang) * r, -0.45, Math.cos(ang) * r);
  const p1 = new V3(Math.sin(ang + 0.12) * (r + 0.07), -0.1, Math.cos(ang + 0.12) * (r + 0.07));
  const p2 = new V3(Math.sin(ang - 0.08) * (r + 0.05), 0.15, Math.cos(ang - 0.08) * (r + 0.05));
  const p3 = new V3(Math.sin(ang) * r, 0.45, Math.cos(ang) * r);
  const curve = new THREE.CatmullRomCurve3([p0, p1, p2, p3]);
  const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 18, 0.013, 6, false), capMat);
  capGroup.add(mesh);
  capMeshes.push(mesh);
}

// 9. Soft Cartilage Callus & Hard Bony Callus Collar (morphs smoothly!)
const callusGeo = new THREE.SphereGeometry(0.60, 40, 28);
const cVerts = callusGeo.attributes.position;
for (let i = 0; i < cVerts.count; i++) {
  const x = cVerts.getX(i), y = cVerts.getY(i), z = cVerts.getZ(i);
  const organic = 1.0 + 0.04 * Math.sin(x * 9 + z * 9) + 0.03 * Math.cos(y * 7);
  cVerts.setXYZ(i, x * organic, y * 1.65 * organic, z * organic);
}
callusGeo.computeVertexNormals();

const softCallusMat = new THREE.MeshStandardMaterial({
  color: 0xa8dcf7, roughness: 0.25, metalness: 0.05,
  emissive: 0x1c6b94, emissiveIntensity: 0.22,
  transparent: true, opacity: 0.0, depthWrite: false
});
const softCallus = new THREE.Mesh(callusGeo, softCallusMat);
rig.add(softCallus);

const hardCallusMat = new THREE.MeshStandardMaterial({
  map: boneMap, bumpMap: boneBump, bumpScale: 0.025,
  color: 0xf7efe0, roughness: 0.45, metalness: 0.04,
  transparent: true, opacity: 0.0
});
const hardCallus = new THREE.Mesh(callusGeo, hardCallusMat);
hardCallus.castShadow = true;
hardCallus.receiveShadow = true;
rig.add(hardCallus);

// 10. Osteoblasts & Calcium Mineralization Crystals (golden-white glow)
const osteoGroup = new THREE.Group();
rig.add(osteoGroup);
const osteoGeo = new THREE.OctahedronGeometry(0.048, 1);
const osteoMat = new THREE.MeshStandardMaterial({
  color: 0xffe07d, roughness: 0.25, metalness: 0.15,
  emissive: 0xffb300, emissiveIntensity: 0.65
});
const osteos = [];
for (let i = 0; i < 42; i++) {
  const m = new THREE.Mesh(osteoGeo, osteoMat);
  osteoGroup.add(m);
  osteos.push({
    mesh: m,
    ang: hash(i * 6.3) * 2 * PI,
    y: (hash(i * 10.7) - 0.5) * 1.45,
    rad: 0.52 + hash(i * 3.9) * 0.18,
    spd: 0.6 + hash(i * 8.1) * 1.1,
    phase: hash(i * 14.3) * 6.28
  });
}

// 11. Healed Strength Shimmer Ring (sweeps vertically on final reveal)
const healGlowMat = new THREE.MeshBasicMaterial({
  color: 0x7ae3ff, transparent: true, opacity: 0.0, side: THREE.DoubleSide
});
const healGlowGeo = new THREE.CylinderGeometry(0.44, 0.44, 0.35, 32, 1, true);
const healGlow = new THREE.Mesh(healGlowGeo, healGlowMat);
rig.add(healGlow);

// ---------- camera & studio background helpers ----------
function setCam(pos, look, fov = 34, shakeAmp = 0) {
  let sx = 0, sy = 0, sz = 0;
  if (shakeAmp > 0) {
    sx = (hash(T * 97.3) - 0.5) * shakeAmp;
    sy = (hash(T * 83.1 + 3) - 0.5) * shakeAmp;
    sz = (hash(T * 71.7 + 7) - 0.5) * shakeAmp;
  }
  camera.position.set(pos[0] + sx, pos[1] + sy, pos[2] + sz);
  camera.lookAt(look[0], look[1], look[2]);
  if (camera.fov !== fov) {
    camera.fov = fov;
    camera.updateProjectionMatrix();
  }
}

function drawStudioBackdrop() {
  const g = octx;
  const gr = g.createRadialGradient(W * 0.5, H * 0.42, 60, W * 0.5, H * 0.48, H * 0.72);
  gr.addColorStop(0, '#e3f4ff');
  gr.addColorStop(0.45, '#b6ddf8');
  gr.addColorStop(1, '#79b8e6');
  g.fillStyle = gr;
  g.fillRect(0, 0, W, H);
  // Subtle clean studio bokeh circles
  g.fillStyle = 'rgba(255,255,255,0.12)';
  for (let i = 0; i < 6; i++) {
    const x = W * (0.15 + hash(i * 4.7) * 0.7);
    const y = H * (0.12 + hash(i * 9.1) * 0.72);
    const r = 45 + hash(i * 2.3) * 85;
    g.beginPath(); g.arc(x, y, r, 0, 2 * PI); g.fill();
  }
}

function vignette() {
  const g = octx;
  const gr = g.createRadialGradient(W / 2, H * 0.46, H * 0.34, W / 2, H * 0.46, H * 0.78);
  gr.addColorStop(0, 'rgba(0,0,0,0)');
  gr.addColorStop(1, 'rgba(15,45,75,0.22)');
  g.fillStyle = gr;
  g.fillRect(0, 0, W, H);
}

function stageBadge(label, accent = '#0a6ebd') {
  const g = octx;
  g.save();
  g.font = '900 28px InterB, Arial Black, sans-serif';
  const tw = g.measureText(label).width;
  const padX = 28, bh = 54, bw = tw + padX * 2;
  const x = (W - bw) / 2, y = 96;
  // Pill background
  g.fillStyle = 'rgba(16, 30, 48, 0.78)';
  g.beginPath();
  g.roundRect(x, y, bw, bh, 27);
  g.fill();
  g.strokeStyle = accent;
  g.lineWidth = 3.5;
  g.stroke();
  // Text
  g.fillStyle = '#ffffff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(label, W / 2, y + bh / 2 + 1);
  g.restore();
}

function flash(alpha, rgb = '255,255,255') {
  if (alpha <= 0) return;
  octx.fillStyle = `rgba(${rgb},${cl(alpha)})`;
  octx.fillRect(0, 0, W, H);
}

// ---------- YouTube Shorts dynamic word captions ----------
function caption(t) {
  let ci = -1;
  for (let i = 0; i < CHUNKS.length; i++) if (CHUNKS[i][0] <= t + 0.02) ci = i;
  if (ci < 0) return;
  const [c0, c1, idx] = CHUNKS[ci];
  if (t > c1 + 0.6 && (ci + 1 >= CHUNKS.length || CHUNKS[ci + 1][0] > t + 0.6)) return;
  const words = idx.map(i => WORDS[i]);
  let act = 0;
  words.forEach((w, i) => { if (w[0] <= t) act = i; });
  let px = 60;
  const g = octx;
  const meas = () => {
    g.font = `900 ${px}px InterB, Arial Black, sans-serif`;
    return words.map(w => g.measureText(w[2].toUpperCase()).width);
  };
  let ws = meas(), gap = 30;
  let tot = ws.reduce((a, b) => a + b, 0) + gap * (ws.length - 1);
  while (tot > W - 72 && px > 28) {
    px -= 4; ws = meas();
    tot = ws.reduce((a, b) => a + b, 0) + gap * (ws.length - 1);
  }
  let x = (W - tot) / 2;
  const y = 965;
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  words.forEach((w, i) => {
    const s = i === act ? 1.08 : 1.0;
    g.save();
    g.translate(x + ws[i] / 2, y);
    g.scale(s, s);
    g.textAlign = 'center';
    g.lineWidth = 15;
    g.strokeStyle = '#101824';
    g.strokeText(w[2].toUpperCase(), 0, 0);
    g.fillStyle = i === act ? '#ffd426' : '#ffffff';
    g.fillText(w[2].toUpperCase(), 0, 0);
    g.restore();
    x += ws[i] + gap;
  });
}

// ---------- reset state before each frame ----------
function reset() {
  rig.rotation.set(0, 0, 0);
  rig.position.set(0, 0, 0);
  skinShell.visible = true;
  muscleShell.visible = true;
  skinMat.opacity = 1.0;
  muscleMat.opacity = 0.92;
  skinFront.visible = false;
  skinFrontMat.opacity = 0.0;

  boneUpper.position.set(0, 0, 0);
  boneUpper.rotation.set(0, 0, 0);
  boneLower.position.set(0, 0, 0);
  boneLower.rotation.set(0, 0, 0);

  crackRing.visible = false;
  crackRingMat.opacity = 0;

  vesselsGroup.visible = true;
  bloodGroup.visible = false;

  hematoma.visible = false;
  hematomaMat.opacity = 0;
  hematoma.scale.setScalar(1);

  fibrinGroup.visible = false;
  fibrinMat.opacity = 0;

  splintersGroup.visible = false;
  macroGroup.visible = false;
  capGroup.visible = false;

  softCallus.visible = false;
  softCallusMat.opacity = 0;
  softCallus.scale.setScalar(1);

  hardCallus.visible = false;
  hardCallusMat.opacity = 0;
  hardCallus.scale.setScalar(1);

  osteoGroup.visible = false;
  healGlow.visible = false;
  healGlowMat.opacity = 0;
}

// ---------- timeline synced to script.json LINES ----------
const L = (i, fallback) => (LINES && LINES[i] ? LINES[i][0] : fallback);
const S = [];
const shot = (t0, t1, fn) => S.push({ t0, t1, fn });

// SHOT 1 (Lines 0..1): Medium shot -> skin cutaway opens -> bone snaps in half!
shot(0.0, L(1, 4.4), (u, t, k) => {
  const openSkin = ss((k - 0.02) * 3.5);
  skinFront.visible = openSkin < 0.98;
  skinFrontMat.opacity = lerp(0.95, 0.0, openSkin);

  const snapK = ss((k - 0.36) * 5.5);
  boneUpper.position.set(lerp(0, 0.04, snapK), lerp(0, 0.14, snapK), 0);
  boneUpper.rotation.z = lerp(0, -0.055, snapK);
  boneLower.position.set(lerp(0, -0.03, snapK), lerp(0, -0.14, snapK), 0);
  boneLower.rotation.z = lerp(0, 0.045, snapK);

  crackRing.visible = snapK > 0.05;
  crackRingMat.opacity = snapK * (0.75 + 0.25 * Math.sin(t * 14));

  rig.rotation.y = lerp(-0.22, 0.18, ss(k));
  const shake = k > 0.34 && k < 0.56 ? (1 - (k - 0.34) / 0.22) * 0.16 : 0;
  setCam([0, 0.15, lerp(7.8, 6.2, ss(k))], [0, 0, 0], 34, shake);

  return {
    fx: () => {
      if (k > 0.35 && k < 0.48) flash((1 - (k - 0.35) / 0.13) * 0.45, '255,90,75');
      stageBadge('STAGE 1 · BONE FRACTURE', '#ff4d4d');
    }
  };
});

// SHOT 2 (Lines 1..2): Torn blood vessels burst open, flooding the gap with red blood cells
shot(L(1, 4.4), L(2, 8.8), (u, t, k) => {
  boneUpper.position.set(0.04, 0.14, 0); boneUpper.rotation.z = -0.055;
  boneLower.position.set(-0.03, -0.14, 0); boneLower.rotation.z = 0.045;
  crackRing.visible = true; crackRingMat.opacity = lerp(0.65, 0.15, k);

  bloodGroup.visible = true;
  rbcData.forEach((d, i) => {
    const burst = ss(k * 1.4 - (i % 15) * 0.03);
    const r = lerp(0.18, d.rad * 1.15, burst);
    const a = d.ang + t * 0.6 * d.spd;
    const y = d.yOff * burst + Math.sin(t * 2.5 + d.phase) * 0.04;
    d.mesh.position.set(Math.sin(a) * r, y, Math.cos(a) * r);
    d.mesh.scale.setScalar(burst);
  });

  hematoma.visible = k > 0.45;
  hematomaMat.opacity = ss((k - 0.45) * 2.0) * 0.45;
  hematoma.scale.setScalar(lerp(0.65, 0.88, ss((k - 0.45) * 2.0)));

  rig.rotation.y = lerp(0.18, -0.25, ss(k));
  setCam([0, 0.05, lerp(5.4, 3.6, ss(k))], [0, 0, 0], 34);
  return { fx: () => stageBadge('STAGE 1 · INTERNAL BLEEDING', '#e62e3d') };
});

// SHOT 3 (Lines 2..4): Macro close-up — blood thickens into hematoma clot & sticky fibrin fiber web
shot(L(2, 8.8), L(4, 17.5), (u, t, k) => {
  boneUpper.position.set(0.03, 0.12, 0); boneUpper.rotation.z = -0.04;
  boneLower.position.set(-0.02, -0.12, 0); boneLower.rotation.z = 0.035;

  bloodGroup.visible = true;
  rbcData.forEach(d => {
    const a = d.ang + t * 0.25 * d.spd;
    d.mesh.position.set(Math.sin(a) * d.rad * 0.9, d.yOff * 0.85, Math.cos(a) * d.rad * 0.9);
    d.mesh.scale.setScalar(0.95);
  });

  hematoma.visible = true;
  const clotK = ss(k * 1.8);
  hematomaMat.opacity = lerp(0.45, 0.82, clotK);
  const pulse = 1.0 + 0.025 * Math.sin(t * 3.8);
  hematoma.scale.setScalar(lerp(0.88, 1.04, clotK) * pulse);

  fibrinGroup.visible = k > 0.35;
  const fibK = ss((k - 0.35) * 2.2);
  fibrinMat.opacity = fibK * 0.92;
  fibrinGroup.scale.setScalar(lerp(0.75, 1.02, fibK));

  rig.rotation.y = lerp(-0.25, 0.32, ss(k));
  setCam([lerp(-0.15, 0.15, ss(k)), 0.0, lerp(3.4, 2.85, ss(k))], [0, 0, 0], 34);
  return { fx: () => stageBadge('STAGE 2 · HEMATOMA & FIBRIN WEB', '#c92a2a') };
});

// SHOT 4 (Lines 4..6): Macro — immune cleanup cells clear splinters & new capillaries sprout
shot(L(4, 17.5), L(6, 26.2), (u, t, k) => {
  boneUpper.position.set(0.02, 0.10, 0); boneUpper.rotation.z = -0.025;
  boneLower.position.set(-0.015, -0.10, 0); boneLower.rotation.z = 0.02;

  hematoma.visible = true;
  hematomaMat.opacity = lerp(0.62, 0.28, ss(k));
  hematoma.scale.setScalar(lerp(1.02, 0.92, ss(k)));

  fibrinGroup.visible = true;
  fibrinMat.opacity = lerp(0.75, 0.35, ss(k));

  // Dead bone splinters shrinking as macrophages clear them
  splintersGroup.visible = true;
  splinters.forEach(s => {
    const alive = 1.0 - ss((k - s.clearAt) * 5.0);
    s.mesh.visible = alive > 0.02;
    s.mesh.scale.set(1.2 * alive, 0.6 * alive, 0.8 * alive);
    s.mesh.position.copy(s.basePos).add(new V3(0, Math.sin(t * 2 + s.clearAt * 10) * 0.02, 0));
  });

  // Pale-blue immune cleanup cells swarming
  macroGroup.visible = true;
  macros.forEach(m => {
    const a = m.ang0 + Math.sin(t * m.spd + m.phase) * 0.45;
    const r = m.rad + Math.cos(t * 1.4 + m.phase) * 0.08;
    const y = m.y0 + Math.sin(t * 1.8 + m.phase) * 0.14;
    m.mesh.position.set(Math.sin(a) * r, y, Math.cos(a) * r);
    m.mesh.rotation.set(t * 0.6, t * 0.8, 0);
  });

  // New red capillaries sprouting across the gap in second half
  capGroup.visible = k > 0.38;
  const capK = ss((k - 0.38) * 1.9);
  capMeshes.forEach((cm, i) => {
    const ck = ss(capK * 1.4 - (i % 7) * 0.06);
    cm.scale.set(1, Math.max(0.01, ck), 1);
  });

  rig.rotation.y = lerp(0.32, -0.28, ss(k));
  setCam([0, 0.02, lerp(2.9, 3.25, ss(k))], [0, 0, 0], 34);
  return { fx: () => stageBadge('STAGE 2 · CLEANUP & NEW VESSELS', '#1ca3ec') };
});

// SHOT 5 (Lines 6..8): Soft rubbery cartilage callus bridges the broken bone ends
shot(L(6, 26.2), L(8, 34.8), (u, t, k) => {
  const alignK = ss(k);
  boneUpper.position.set(lerp(0.02, 0.0, alignK), lerp(0.10, 0.035, alignK), 0);
  boneUpper.rotation.z = lerp(-0.025, 0, alignK);
  boneLower.position.set(lerp(-0.015, 0.0, alignK), lerp(-0.10, -0.035, alignK), 0);
  boneLower.rotation.z = lerp(0.02, 0, alignK);

  capGroup.visible = true;
  capMeshes.forEach(cm => cm.scale.set(1, 1, 1));

  softCallus.visible = true;
  const grow = ss(k * 1.35);
  softCallusMat.opacity = lerp(0.15, 0.82, grow);
  const breathe = 1.0 + 0.018 * Math.sin(t * 3.2);
  softCallus.scale.set(lerp(0.68, 1.06, grow) * breathe, lerp(0.55, 1.05, grow), lerp(0.68, 1.06, grow) * breathe);

  // Stem cells gently pulsing around the cartilage bridge
  macroGroup.visible = true;
  macros.forEach(m => {
    const a = m.ang0 + t * 0.35 * m.spd;
    m.mesh.position.set(Math.sin(a) * 0.62, m.y0 * 1.1, Math.cos(a) * 0.62);
    m.mesh.scale.setScalar(lerp(0.85, 0.55, k));
  });

  rig.rotation.y = lerp(-0.28, 0.30, ss(k));
  setCam([0, 0.05, lerp(3.4, 4.1, ss(k))], [0, 0, 0], 34);
  return { fx: () => stageBadge('STAGE 3 · SOFT CARTILAGE CALLUS', '#38bdf8') };
});

// SHOT 6 (Lines 8..10): Osteoblasts flood bridge with calcium -> hardens into solid bone collar
shot(L(8, 34.8), L(10, 43.2), (u, t, k) => {
  boneUpper.position.set(0, lerp(0.035, 0.008, ss(k)), 0);
  boneLower.position.set(0, lerp(-0.035, -0.008, ss(k)), 0);

  // Soft callus fades out as hard bony callus solidifies
  softCallus.visible = k < 0.85;
  softCallusMat.opacity = lerp(0.82, 0.0, ss(k * 1.2));
  softCallus.scale.setScalar(1.06);

  hardCallus.visible = true;
  hardCallusMat.opacity = ss(k * 1.25);
  hardCallus.scale.set(lerp(0.92, 1.08, ss(k)), lerp(0.92, 1.06, ss(k)), lerp(0.92, 1.08, ss(k)));

  // Golden-white osteoblast calcium particles swarming & locking into the callus
  osteoGroup.visible = true;
  osteos.forEach((o, i) => {
    const settle = ss(k * 1.4 - (i % 10) * 0.05);
    const a = o.ang + t * (1.2 - settle * 0.8) * o.spd;
    const r = lerp(o.rad + 0.35, 0.62, settle);
    o.mesh.position.set(Math.sin(a) * r, o.y * 0.9, Math.cos(a) * r);
    o.mesh.rotation.set(t * 2, t * 1.5, 0);
    o.mesh.scale.setScalar(lerp(1.0, 0.45, ss((k - 0.65) * 3)));
  });

  rig.rotation.y = lerp(0.30, -0.35, ss(k));
  setCam([0, 0.05, lerp(4.1, 3.8, ss(k))], [0, 0, 0], 34);
  return { fx: () => stageBadge('STAGE 4 · HARD BONE CALLUS', '#f59e0b') };
});

// SHOT 7 (Lines 10..12): Remodeling cells shave away extra bulk until shaft is sleek & smooth
shot(L(10, 43.2), L(12, 50.8), (u, t, k) => {
  boneUpper.position.set(0, 0.004, 0);
  boneLower.position.set(0, -0.004, 0);

  // Hard callus smoothly slims down from bulky collar to flush with the bone shaft!
  const slim = ss(k);
  hardCallus.visible = slim < 0.98;
  hardCallusMat.opacity = lerp(1.0, 0.0, ss((k - 0.65) * 3.0));
  hardCallus.scale.set(lerp(1.08, 0.62, slim), lerp(1.06, 0.95, slim), lerp(1.08, 0.62, slim));

  // Remodeling cells gliding along the shaft surface
  osteoGroup.visible = true;
  osteos.forEach((o, i) => {
    const a = o.ang + t * 0.9 * o.spd;
    const r = lerp(0.64, 0.41, slim);
    o.mesh.position.set(Math.sin(a) * r, o.y * 1.05, Math.cos(a) * r);
    o.mesh.scale.setScalar(lerp(0.65, 0.0, ss((k - 0.6) * 2.5)));
  });

  rig.rotation.y = lerp(-0.35, 0.35, ss(k));
  setCam([0, 0.05, lerp(3.9, 4.9, ss(k))], [0, 0, 0], 34);
  return { fx: () => stageBadge('STAGE 5 · BONE REMODELING', '#10b981') };
});

// SHOT 8 (Lines 12..14): Pull back out to medium studio shot -> shimmer sweep -> completely healed!
shot(L(12, 50.8), 999.0, (u, t, k) => {
  boneUpper.position.set(0, 0, 0);
  boneLower.position.set(0, 0, 0);

  // Clean strength shimmer sweeping upward along the healed bone
  healGlow.visible = k < 0.72;
  healGlow.position.y = lerp(-2.6, 2.8, ss(k * 1.45));
  healGlowMat.opacity = Math.sin(cl(k * 1.45) * PI) * 0.55;

  // Translucent skin cutaway smoothly closes over the healed bone near the end
  const closeSkin = ss((k - 0.52) * 2.4);
  skinFront.visible = closeSkin > 0.01;
  skinFrontMat.opacity = lerp(0.0, 0.88, closeSkin);

  rig.rotation.y = lerp(0.35, -0.15, ss(k));
  setCam([0, 0.15, lerp(5.1, 7.8, ss(k))], [0, 0, 0], 34);
  return { fx: () => stageBadge('COMPLETELY HEALED', '#0ea5e9') };
});

// ---------- export hooks required by film-render.js ----------
const END = AUDIO_DUR;
const DUR = Math.round((AUDIO_DUR + 0.5) * 100) / 100;
window.SHOT_COUNT = S.length;
window.SHOTS = S.map(s => [s.t0, Math.min(s.t1, END)]);
window.DUR = DUR;

function draw(t) {
  T = t;
  octx.setTransform(1.5, 0, 0, 1.5, 0, 0);
  drawStudioBackdrop();
  const tt = Math.min(t, END - 0.01);
  const s = S.find(x => tt >= x.t0 && tt < x.t1) || S[S.length - 1];
  reset();
  const sEnd = Math.min(s.t1, END);
  const u = Math.max(0, tt - s.t0);
  const k = cl(u / Math.max(0.01, sEnd - s.t0));
  const r = s.fn(u, tt, k) || {};
  renderer.render(scene, camera);
  octx.drawImage(renderer.domElement, 0, 0, W, H);
  vignette();
  if (r.fx) r.fx();
  caption(t);
}

window.renderFrame = t => { draw(t); return out.toDataURL('image/jpeg', 0.92); };
window.renderShot = (i, tt) => { const s = S[i - 1]; return window.renderFrame(tt ?? (s.t0 + Math.min(s.t1, END)) / 2); };

document.fonts.load('900 60px InterB').then(() => { window.ready = true; }).catch(() => { window.ready = true; });
