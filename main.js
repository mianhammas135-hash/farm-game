import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Sky } from 'three/addons/objects/Sky.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// ---------- Easy-to-tweak settings ----------
const SETTINGS = {
  exposure: 0.5,
  sunIntensity: 3.9,
  skyLight: 2.6,
  sunElevation: 38,
  sunAzimuth: 140,
  fenceHalfW: 20,
  fenceHalfD: 15,
  treeCount: 45,
  bushCount: 45,
};

const isMobile = matchMedia('(pointer: coarse)').matches;
const GRASS_TUFTS = isMobile ? 4500 : 9000;

// ---------- Helpers ----------
function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = mulberry32(12345);
const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const Y_AXIS = new THREE.Vector3(0, 1, 0);

function heightAt(x, z) {
  const n = Math.sin(x * 0.04 + 1) * Math.cos(z * 0.05)
          + 0.5 * Math.sin(x * 0.1 + z * 0.08 + 2)
          + 0.25 * Math.sin(x * 0.23 - z * 0.19);
  const d = Math.hypot(x, z);
  return n * smooth(22, 70, d) * 3.5;
}

function newCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}

function finishTexture(c, repeat) {
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  if (repeat) tex.repeat.set(repeat, repeat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// ---------- Renderer ----------
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
} catch (e) {
  const err = document.getElementById('error');
  err.style.display = 'flex';
  err.textContent = 'Sorry, WebGL is not available in this browser.';
  throw e;
}
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = SETTINGS.exposure;
document.body.appendChild(renderer.domElement);

// ---------- Scene, camera ----------
const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0xb4d0ea, 0.0016);

const camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.5, 20000);
camera.position.set(30, 10, 38);

// ---------- Sky + sun ----------
const sky = new Sky();
sky.scale.setScalar(10000);
scene.add(sky);

const sunDir = new THREE.Vector3().setFromSphericalCoords(
  1,
  THREE.MathUtils.degToRad(90 - SETTINGS.sunElevation),
  THREE.MathUtils.degToRad(SETTINGS.sunAzimuth)
);
const u = sky.material.uniforms;
u.turbidity.value = 2;
u.rayleigh.value = 3;
u.mieCoefficient.value = 0.003;
u.mieDirectionalG.value = 0.8;
u.sunPosition.value.copy(sunDir);

// ---------- Clouds ----------
{
  const [c, g] = newCanvas(256, 128);
  for (let i = 0; i < 30; i++) {
    const x = 50 + Math.random() * 156, y = 50 + Math.random() * 40;
    const r = 18 + Math.random() * 30;
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, 'rgba(255,255,255,0.55)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  const cloudTex = new THREE.CanvasTexture(c);
  cloudTex.colorSpace = THREE.SRGBColorSpace;
  const cloudMat = new THREE.SpriteMaterial({
    map: cloudTex, transparent: true, opacity: 0.9, depthWrite: false, fog: false, toneMapped: false,
    color: 0xf2f5fa,
  });
  for (let i = 0; i < 16; i++) {
    const s = new THREE.Sprite(cloudMat);
    const a = rand() * Math.PI * 2, d = 700 + rand() * 900;
    s.position.set(Math.cos(a) * d, 250 + rand() * 350, Math.sin(a) * d);
    const w = 450 + rand() * 500;
    s.scale.set(w, w * 0.4, 1);
    scene.add(s);
  }
}

// ---------- Lights ----------
scene.add(new THREE.HemisphereLight(0xbfdfff, 0x587a3a, SETTINGS.skyLight));

const sun = new THREE.DirectionalLight(0xfff1d6, SETTINGS.sunIntensity);
sun.position.copy(sunDir).multiplyScalar(120);
sun.castShadow = true;
sun.shadow.mapSize.set(isMobile ? 1024 : 2048, isMobile ? 1024 : 2048);
const sc = sun.shadow.camera;
sc.left = -65; sc.right = 65; sc.top = 65; sc.bottom = -65;
sc.near = 10; sc.far = 300;
sun.shadow.bias = -0.0005;
sun.shadow.normalBias = 0.05;
scene.add(sun);

// ---------- Ground ----------
function makeGrassTexture() {
  const size = 512;
  const [c, g] = newCanvas(size, size);
  g.fillStyle = '#5f9a38';
  g.fillRect(0, 0, size, size);
  for (let i = 0; i < 11000; i++) {
    const x = Math.random() * size, y = Math.random() * size;
    const h = 75 + Math.random() * 40, s = 35 + Math.random() * 30, l = 20 + Math.random() * 25;
    g.strokeStyle = `hsl(${h} ${s}% ${l}%)`;
    g.lineWidth = 1 + Math.random();
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + (Math.random() - 0.5) * 3, y - 3 - Math.random() * 7);
    g.stroke();
  }
  const tex = finishTexture(c, 170);
  tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return tex;
}

{
  const geo = new THREE.PlaneGeometry(800, 800, 200, 200);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    pos.setY(i, heightAt(x, z));
    const v = 0.82 + 0.2 * (0.5 + 0.5 * Math.sin(x * 0.09) * Math.cos(z * 0.07 + 1.3))
                   + 0.08 * Math.sin(x * 0.31 + z * 0.27);
    colors[i * 3] = v * 1.02;
    colors[i * 3 + 1] = v;
    colors[i * 3 + 2] = v * 0.9;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({
    map: makeGrassTexture(), vertexColors: true, roughness: 1, metalness: 0,
  });
  const ground = new THREE.Mesh(geo, mat);
  ground.receiveShadow = true;
  scene.add(ground);
}

// ---------- 3D grass tufts ----------
{
  const [c, g] = newCanvas(128, 128);
  for (let i = 0; i < 50; i++) {
    const x0 = 64 + (Math.random() - 0.5) * 80;
    const tipx = x0 + (Math.random() - 0.5) * 55;
    const h = 45 + Math.random() * 80;
    const hue = 80 + Math.random() * 35, l = 24 + Math.random() * 22;
    const grad = g.createLinearGradient(0, 128, 0, 128 - h);
    grad.addColorStop(0, `hsl(${hue} 50% ${l * 0.6}%)`);
    grad.addColorStop(1, `hsl(${hue} 55% ${l + 12}%)`);
    g.fillStyle = grad;
    g.beginPath();
    g.moveTo(x0 - 3, 128);
    g.quadraticCurveTo(x0, 128 - h * 0.6, tipx, 128 - h);
    g.quadraticCurveTo(x0 + 1, 128 - h * 0.5, x0 + 3, 128);
    g.fill();
  }
  const tuftTex = finishTexture(c, 0);
  tuftTex.wrapS = tuftTex.wrapT = THREE.ClampToEdgeWrapping;

  const parts = [];
  for (let k = 0; k < 2; k++) {
    for (let f = 0; f < 2; f++) {
      const p = new THREE.PlaneGeometry(1.1, 0.9);
      if (f) p.rotateY(Math.PI);
      if (k) p.rotateY(Math.PI / 2);
      p.translate(0, 0.45, 0);
      const n = p.attributes.normal;
      for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0);
      parts.push(p);
    }
  }
  const tuftGeo = mergeGeometries(parts);
  const tuftMat = new THREE.MeshStandardMaterial({
    map: tuftTex, alphaTest: 0.4, alphaToCoverage: true, roughness: 1,
  });
  const inst = new THREE.InstancedMesh(tuftGeo, tuftMat, GRASS_TUFTS);
  inst.receiveShadow = true;
  const m = new THREE.Matrix4(), q = new THREE.Quaternion();
  const s = new THREE.Vector3(), p = new THREE.Vector3(), col = new THREE.Color();
  for (let i = 0; i < GRASS_TUFTS; i++) {
    const a = rand() * Math.PI * 2, r = Math.sqrt(rand()) * 45;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    p.set(x, heightAt(x, z), z);
    q.setFromAxisAngle(Y_AXIS, rand() * Math.PI * 2);
    const sc2 = 0.8 + rand() * 0.9;
    s.set(sc2, sc2 * (0.8 + rand() * 0.6), sc2);
    m.compose(p, q, s);
    inst.setMatrixAt(i, m);
    const v = 0.7 + rand() * 0.3;
    col.setRGB(v, v * (0.95 + rand() * 0.1), v * 0.8);
    inst.setColorAt(i, col);
  }
  scene.add(inst);
}

// ---------- Textures for trees ----------
function makeBarkTexture() {
  const [c, g] = newCanvas(256, 256);
  g.fillStyle = '#5b4733';
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 450; i++) {
    const x = Math.random() * 256, w = 2 + Math.random() * 7;
    const l = 14 + Math.random() * 26;
    g.strokeStyle = `hsl(28 ${18 + Math.random() * 15}% ${l}%)`;
    g.lineWidth = w;
    const phase = Math.random() * 6, amp = 2 + Math.random() * 4;
    for (const ox of [-256, 0, 256]) {
      g.beginPath();
      for (let y = 0; y <= 256; y += 16) {
        const px = x + ox + Math.sin(y * 0.05 + phase) * amp;
        if (y === 0) g.moveTo(px, y); else g.lineTo(px, y);
      }
      g.stroke();
    }
  }
  return finishTexture(c, 0);
}

function makeLeafTexture() {
  const [c, g] = newCanvas(256, 256);
  for (let i = 0; i < 120; i++) {
    const a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * 112;
    const x = 128 + Math.cos(a) * d, y = 128 + Math.sin(a) * d;
    const s = 14 + Math.random() * 10;
    const h = 85 + Math.random() * 30, l = 28 + Math.random() * 22;
    g.save();
    g.translate(x, y);
    g.rotate(Math.random() * Math.PI * 2);
    g.fillStyle = `hsl(${h} 48% ${l}%)`;
    g.beginPath();
    g.moveTo(0, -s);
    g.quadraticCurveTo(s * 0.75, -s * 0.2, 0, s);
    g.quadraticCurveTo(-s * 0.75, -s * 0.2, 0, -s);
    g.fill();
    g.strokeStyle = `hsl(${h} 40% ${l - 9}%)`;
    g.lineWidth = 1;
    g.beginPath(); g.moveTo(0, -s); g.lineTo(0, s); g.stroke();
    g.restore();
  }
  return finishTexture(c, 0);
}

function makeNeedleTexture() {
  const [c, g] = newCanvas(256, 128);
  g.strokeStyle = '#4a3a28';
  g.lineWidth = 3;
  g.beginPath(); g.moveTo(0, 64); g.lineTo(256, 64); g.stroke();
  for (let x = 6; x < 250; x += 3) {
    for (const sign of [-1, 1]) {
      const len = (46 - x * 0.1) * (0.7 + Math.random() * 0.4);
      const h = 120 + Math.random() * 25, l = 16 + Math.random() * 16;
      g.strokeStyle = `hsl(${h} 42% ${l}%)`;
      g.lineWidth = 2.4;
      g.beginPath();
      g.moveTo(x, 64);
      g.lineTo(x + 14 + Math.random() * 6, 64 + sign * len);
      g.stroke();
    }
  }
  const tex = finishTexture(c, 0);
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

const barkTex = makeBarkTexture();
const leafTex = makeLeafTexture();
const needleTex = makeNeedleTexture();
leafTex.wrapS = leafTex.wrapT = THREE.ClampToEdgeWrapping;

const barkMat = new THREE.MeshStandardMaterial({
  map: barkTex, bumpMap: barkTex, bumpScale: 2, roughness: 1,
});
const foliageMats = (tex, tints) => tints.map(c => new THREE.MeshStandardMaterial({
  map: tex, color: c, alphaTest: 0.4, alphaToCoverage: true, roughness: 0.85,
}));
const leafMats = foliageMats(leafTex, [0xffffff, 0xeef5cc, 0xd2e8cf]);
const pineMats = foliageMats(needleTex, [0xffffff, 0xe0efdc, 0xeaf5e2]);

// ---------- Tree building (procedural) ----------
function cylinderBetween(a, b, rBottom, rTop) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const g = new THREE.CylinderGeometry(rTop, rBottom, len, 7, 1);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, uv.getX(i) * Math.max(1, rBottom * 6), uv.getY(i) * Math.max(0.5, len * 0.35));
  }
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(Y_AXIS, dir.normalize()));
  g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  return g;
}

const _v = new THREE.Vector3();
function addLeafQuad(list, center, size, crown, r) {
  const q = new THREE.Quaternion().setFromEuler(
    new THREE.Euler(r() * Math.PI, r() * Math.PI * 2, r() * Math.PI)
  );
  for (let f = 0; f < 2; f++) {
    const g = new THREE.PlaneGeometry(size, size);
    if (f) g.rotateY(Math.PI);
    g.applyQuaternion(q);
    g.translate(center.x, center.y, center.z);
    const p = g.attributes.position, n = g.attributes.normal;
    for (let i = 0; i < p.count; i++) {
      _v.set(p.getX(i) - crown.x, p.getY(i) - crown.y, p.getZ(i) - crown.z).normalize();
      _v.y = _v.y * 0.8 + 0.35;
      _v.normalize();
      n.setXYZ(i, _v.x, _v.y, _v.z);
    }
    list.push(g);
  }
}

function buildDeciduous(seed) {
  const r = mulberry32(seed);
  const bark = [], tips = [];
  const grow = (start, dir, len, rad, depth) => {
    const end = start.clone().addScaledVector(dir, len);
    bark.push(cylinderBetween(start, end, rad, rad * 0.68));
    if (depth === 3) { tips.push(end); return; }
    const n = depth === 0 ? 4 : 3;
    for (let i = 0; i < n; i++) {
      const perp = new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).cross(dir).normalize();
      const c = dir.clone().applyAxisAngle(perp, 0.45 + r() * 0.5);
      c.y += 0.35;
      c.normalize();
      if (c.y < 0.15) { c.y = 0.15; c.normalize(); }
      grow(end, c, len * (0.62 + r() * 0.14), rad * 0.58, depth + 1);
    }
    if (depth === 0) {
      const lead = dir.clone();
      lead.x += (r() - 0.5) * 0.3; lead.z += (r() - 0.5) * 0.3;
      grow(end, lead.normalize(), len * 0.7, rad * 0.7, depth + 1);
    }
  };
  const dir0 = new THREE.Vector3((r() - 0.5) * 0.1, 1, (r() - 0.5) * 0.1).normalize();
  grow(new THREE.Vector3(0, -0.2, 0), dir0, 3.6 + r() * 1.2, 0.36, 0);

  const crown = tips.reduce((a, t) => a.add(t), new THREE.Vector3()).divideScalar(tips.length);
  const leaves = [];
  for (const t of tips) {
    for (let k = 0; k < 3; k++) {
      const c = t.clone().add(new THREE.Vector3((r() - 0.5) * 1.2, (r() - 0.5) * 1.0, (r() - 0.5) * 1.2));
      addLeafQuad(leaves, c, 2.6 + r() * 1.2, crown, r);
    }
  }
  return { bark: mergeGeometries(bark), foliage: mergeGeometries(leaves), mats: leafMats };
}

function pineCard(L, flip, vertical, droop, az, y) {
  const g = new THREE.PlaneGeometry(L, L * 0.6);
  if (flip) g.rotateX(Math.PI);
  if (!vertical) g.rotateX(-Math.PI / 2);
  g.translate(L / 2, 0, 0);
  g.rotateZ(-droop);
  g.rotateY(az);
  g.translate(0, y, 0);
  const n = g.attributes.normal;
  for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0);
  return g;
}

function buildPine(seed) {
  const r = mulberry32(seed);
  const H = 9 + r() * 3;
  const bark = [cylinderBetween(new THREE.Vector3(0, -0.2, 0), new THREE.Vector3(0, H, 0), 0.32, 0.04)];
  const cards = [];
  const whorls = 15, count = 7;
  for (let i = 0; i < whorls; i++) {
    const t = i / (whorls - 1);
    const y = 1.6 + t * (H - 2.2);
    const L = 3.2 * (1 - t) + 0.7;
    const off = r() * Math.PI * 2;
    for (let k = 0; k < count; k++) {
      const az = off + (k / count) * Math.PI * 2 + (r() - 0.5) * 0.4;
      const droop = 0.35 + 0.25 * (1 - t) + (r() - 0.5) * 0.1;
      for (const vertical of [false, true]) {
        for (const flip of [false, true]) {
          cards.push(pineCard(L, flip, vertical, droop, az, y));
        }
      }
    }
  }
  return { bark: mergeGeometries(bark), foliage: mergeGeometries(cards), mats: pineMats };
}

function buildBush(seed) {
  const r = mulberry32(seed);
  const list = [];
  const crown = new THREE.Vector3(0, 0.6, 0);
  for (let i = 0; i < 16; i++) {
    const a = r() * Math.PI * 2, d = Math.sqrt(r());
    const c = new THREE.Vector3(Math.cos(a) * d * 1.1, 0.5 + r() * 0.9, Math.sin(a) * d * 1.1);
    addLeafQuad(list, c, 1.3 + r() * 0.6, crown, r);
  }
  return { bark: null, foliage: mergeGeometries(list), mats: leafMats };
}

function instantiate(variant) {
  const g = new THREE.Group();
  if (variant.bark) {
    const b = new THREE.Mesh(variant.bark, barkMat);
    b.castShadow = true; b.receiveShadow = true;
    g.add(b);
  }
  const l = new THREE.Mesh(variant.foliage, variant.mats[Math.floor(rand() * variant.mats.length)]);
  l.castShadow = true; l.receiveShadow = true;
  g.add(l);
  return g;
}

{
  const leafyVariants = [101, 102, 103, 104].map(buildDeciduous);
  const pineVariants = [201, 202, 203].map(buildPine);
  const bushVariants = [301, 302, 303].map(buildBush);

  const placed = [];
  const fenceR = 30;
  let attempts = 0;
  while (placed.length < SETTINGS.treeCount && attempts++ < 3000) {
    const a = rand() * Math.PI * 2;
    const r = fenceR + Math.pow(rand(), 1.3) * 55;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (placed.some(p => Math.hypot(p.x - x, p.z - z) < 7)) continue;
    placed.push({ x, z });

    const pool = rand() < 0.65 ? leafyVariants : pineVariants;
    const tree = instantiate(pool[Math.floor(rand() * pool.length)]);
    tree.position.set(x, heightAt(x, z) - 0.05, z);
    tree.rotation.y = rand() * Math.PI * 2;
    tree.scale.setScalar(0.85 + rand() * 0.5);
    scene.add(tree);
  }

  for (let i = 0; i < SETTINGS.bushCount; i++) {
    const a = rand() * Math.PI * 2;
    const r = 28 + rand() * 50;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    const bush = instantiate(bushVariants[Math.floor(rand() * bushVariants.length)]);
    bush.position.set(x, heightAt(x, z) - 0.1, z);
    bush.rotation.y = rand() * Math.PI * 2;
    bush.scale.setScalar(0.8 + rand() * 0.9);
    scene.add(bush);
  }
}

// ---------- Wooden fence ----------
{
  const [c, g] = newCanvas(256, 256);
  g.fillStyle = '#8d6e4c';
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 260; i++) {
    const x = Math.random() * 256;
    const l = 25 + Math.random() * 35;
    g.strokeStyle = `hsla(30, ${20 + Math.random() * 20}%, ${l}%, ${0.25 + Math.random() * 0.4})`;
    g.lineWidth = 1 + Math.random() * 3;
    g.beginPath();
    g.moveTo(x, 0);
    g.bezierCurveTo(x + (Math.random() - 0.5) * 12, 80, x + (Math.random() - 0.5) * 12, 170, x + (Math.random() - 0.5) * 6, 256);
    g.stroke();
  }
  const postTex = finishTexture(c, 0);
  const railTex = postTex.clone();
  railTex.center.set(0.5, 0.5);
  railTex.rotation = Math.PI / 2;
  railTex.needsUpdate = true;

  const tints = [0xffffff, 0xe0d0bc, 0xc9b49a];
  const postMats = tints.map(t => new THREE.MeshStandardMaterial({ map: postTex, color: t, roughness: 0.95 }));
  const railMats = tints.map(t => new THREE.MeshStandardMaterial({ map: railTex, color: t, roughness: 0.95 }));
  const postGeo = new THREE.BoxGeometry(0.28, 1.6, 0.28);
  const railGeo = new THREE.BoxGeometry(1, 0.14, 0.08);

  const W = SETTINGS.fenceHalfW, D = SETTINGS.fenceHalfD;
  const corners = [[-W, -D], [W, -D], [W, D], [-W, D]];
  const inGap = (x, z) => z > D - 0.1 && Math.abs(x) < 2.4;
  const fence = new THREE.Group();

  for (let s = 0; s < 4; s++) {
    const [x1, z1] = corners[s];
    const [x2, z2] = corners[(s + 1) % 4];
    const dx = x2 - x1, dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    const n = Math.round(len / 2.5);
    const angle = -Math.atan2(dz, dx);

    for (let i = 0; i < n; i++) {
      const px = x1 + (dx * i) / n, pz = z1 + (dz * i) / n;
      const mx = x1 + (dx * (i + 0.5)) / n, mz = z1 + (dz * (i + 0.5)) / n;

      if (!(inGap(px, pz) && Math.abs(px) < 1)) {
        const post = new THREE.Mesh(postGeo, postMats[Math.floor(rand() * 3)]);
        post.position.set(px, 0.75, pz);
        post.scale.y = 0.95 + rand() * 0.15;
        post.rotation.y = rand() * 0.2;
        post.castShadow = post.receiveShadow = true;
        fence.add(post);
      }

      if (!inGap(mx, mz)) {
        const segLen = len / n;
        for (const h of [0.5, 1.1]) {
          const rail = new THREE.Mesh(railGeo, railMats[Math.floor(rand() * 3)]);
          rail.scale.x = segLen;
          rail.position.set(mx, h, mz);
          rail.rotation.y = angle;
          rail.castShadow = rail.receiveShadow = true;
          fence.add(rail);
        }
      }
    }
  }
  scene.add(fence);
}

// ---------- Camera controls ----------
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 7, 0);
controls.enableDamping = true;
controls.dampingFactor = 0.07;
controls.minDistance = 4;
controls.maxDistance = 70;
controls.maxPolarAngle = 1.45;
controls.screenSpacePanning = false;
controls.rotateSpeed = 0.6;
controls.update();

const MAX_PAN = 45;

// ---------- Resize ----------
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// ---------- Hint fades out ----------
const hint = document.getElementById('hint');
setTimeout(() => (hint.style.opacity = '0'), 7000);

// ---------- Loop ----------
renderer.setAnimationLoop(() => {
  controls.update();

  const t = controls.target;
  const dist = Math.hypot(t.x, t.z);
  if (dist > MAX_PAN) {
    const k = (dist - MAX_PAN) / dist;
    const dx = t.x * k, dz = t.z * k;
    t.x -= dx; t.z -= dz;
    camera.position.x -= dx; camera.position.z -= dz;
  }

  renderer.render(scene, camera);
});
