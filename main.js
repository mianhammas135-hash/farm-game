import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Sky } from 'three/addons/objects/Sky.js';

// ---------- Easy-to-tweak settings ----------
const SETTINGS = {
  exposure: 0.6,
  sunIntensity: 3.2,
  skyLight: 1.0,
  sunElevation: 38,
  sunAzimuth: 140,
  fenceHalfW: 15,
  fenceHalfD: 12,
  treeCount: 45,
};

const isMobile = matchMedia('(pointer: coarse)').matches;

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

function heightAt(x, z) {
  const n = Math.sin(x * 0.04 + 1) * Math.cos(z * 0.05)
          + 0.5 * Math.sin(x * 0.1 + z * 0.08 + 2)
          + 0.25 * Math.sin(x * 0.23 - z * 0.19);
  const d = Math.hypot(x, z);
  return n * smooth(22, 70, d) * 3.5;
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
scene.fog = new THREE.FogExp2(0xcfe3f5, 0.0045);

const camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.5, 20000);
camera.position.set(28, 14, 32);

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
u.turbidity.value = 4;
u.rayleigh.value = 2;
u.mieCoefficient.value = 0.005;
u.mieDirectionalG.value = 0.8;
u.sunPosition.value.copy(sunDir);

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
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  g.fillStyle = '#5f9a38';
  g.fillRect(0, 0, size, size);
  for (let i = 0; i < 9000; i++) {
    const x = Math.random() * size, y = Math.random() * size;
    const h = 80 + Math.random() * 35, s = 35 + Math.random() * 25, l = 24 + Math.random() * 20;
    g.strokeStyle = `hsl(${h} ${s}% ${l}%)`;
    g.lineWidth = 1 + Math.random();
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + (Math.random() - 0.5) * 3, y - 3 - Math.random() * 6);
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(170, 170);
  tex.colorSpace = THREE.SRGBColorSpace;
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

// ---------- Trees ----------
const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b4a2b, roughness: 1 });
const leafMats = [0x3f7d34, 0x4a8a3a, 0x376b2e].map(
  c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.9 })
);
const pineMat = new THREE.MeshStandardMaterial({ color: 0x2d5a3a, roughness: 0.9 });

const trunkGeo = new THREE.CylinderGeometry(0.25, 0.4, 3, 8);
const blobGeoL = new THREE.IcosahedronGeometry(1.8, 2);
const blobGeoM = new THREE.IcosahedronGeometry(1.4, 2);
const pineTrunkGeo = new THREE.CylinderGeometry(0.2, 0.35, 2.2, 8);
const cone1 = new THREE.ConeGeometry(2.2, 3.2, 10);
const cone2 = new THREE.ConeGeometry(1.7, 2.8, 10);
const cone3 = new THREE.ConeGeometry(1.2, 2.5, 10);

function addMesh(parent, geo, mat, x, y, z) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

function makeLeafyTree() {
  const t = new THREE.Group();
  const leaf = leafMats[Math.floor(rand() * leafMats.length)];
  addMesh(t, trunkGeo, trunkMat, 0, 1.5, 0);
  addMesh(t, blobGeoL, leaf, 0, 4.4, 0);
  addMesh(t, blobGeoM, leaf, 1.1, 3.6, 0.5);
  addMesh(t, blobGeoM, leaf, -1.0, 3.7, -0.6);
  addMesh(t, blobGeoM, leaf, 0.1, 5.4, -0.2);
  return t;
}

function makePineTree() {
  const t = new THREE.Group();
  addMesh(t, pineTrunkGeo, trunkMat, 0, 1.1, 0);
  addMesh(t, cone1, pineMat, 0, 3.4, 0);
  addMesh(t, cone2, pineMat, 0, 5.1, 0);
  addMesh(t, cone3, pineMat, 0, 6.7, 0);
  return t;
}

{
  const placed = [];
  const fenceR = 22;
  let attempts = 0;
  while (placed.length < SETTINGS.treeCount && attempts++ < 2000) {
    const a = rand() * Math.PI * 2;
    const r = fenceR + Math.pow(rand(), 1.3) * 55;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (placed.some(p => Math.hypot(p.x - x, p.z - z) < 6)) continue;
    placed.push({ x, z });

    const tree = rand() < 0.65 ? makeLeafyTree() : makePineTree();
    tree.position.set(x, heightAt(x, z) - 0.1, z);
    tree.rotation.y = rand() * Math.PI * 2;
    tree.scale.setScalar(0.8 + rand() * 0.7);
    scene.add(tree);
  }
}

// ---------- Wooden fence ----------
{
  const woodMats = [0x8b5e34, 0x7d5430, 0x96693c].map(
    c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.95 })
  );
  const postGeo = new THREE.BoxGeometry(0.2, 1.3, 0.2);
  const railGeo = new THREE.BoxGeometry(1, 0.1, 0.06);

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
        const post = new THREE.Mesh(postGeo, woodMats[Math.floor(rand() * 3)]);
        post.position.set(px, 0.6, pz);
        post.scale.y = 0.95 + rand() * 0.15;
        post.rotation.y = rand() * 0.2;
        post.castShadow = post.receiveShadow = true;
        fence.add(post);
      }

      if (!inGap(mx, mz)) {
        const segLen = len / n;
        for (const h of [0.42, 0.9]) {
          const rail = new THREE.Mesh(railGeo, woodMats[Math.floor(rand() * 3)]);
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
controls.target.set(0, 1.5, 0);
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
