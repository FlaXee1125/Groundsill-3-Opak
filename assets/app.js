// Groundsill GS3 – model 3D interaktif (three.js r160)
// Koordinat model: x = s (searah aliran, 0 = as mercu), y = elevasi − 24,00, z = n (+ kanan aliran)
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Sky } from 'three/addons/objects/Sky.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { createWater } from './water.js';

const Z0 = 24.0;
const $ = (id) => document.getElementById(id);
const fmt = (v, d = 2) => v.toFixed(d).replace('.', ',');
const L = (s, n, z) => new THREE.Vector3(s, z - Z0, n);

// ------------------------------------------------------------ data
async function loadData() {
  if (window.GS3_DATA) return window.GS3_DATA;
  const r = await fetch('data/components.json');
  return r.json();
}
async function loadGLB(loader) {
  try {
    const gltf = await loader.loadAsync('model/gs3_r4.glb');
    return gltf;
  } catch (e) {
    // file:// atau server tanpa .glb -> pakai salinan base64
    await new Promise((res, rej) => {
      const sc = document.createElement('script'); sc.src = 'model/gs3_r4_glb.js'; sc.onload = res; sc.onerror = rej; document.head.appendChild(sc);
    });
    const bin = Uint8Array.from(atob(window.GS3_GLB_B64), (c) => c.charCodeAt(0));
    return await new Promise((res, rej) => loader.parse(bin.buffer, '', res, rej));
  }
}

// ------------------------------------------------------------ tekstur prosedural
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
function valueNoise(w, h, cells, seed) {
  const r = rng(seed), g = [];
  for (let i = 0; i <= cells; i++) { g[i] = []; for (let j = 0; j <= cells; j++) g[i][j] = r(); }
  for (let i = 0; i <= cells; i++) { g[i][cells] = g[i][0]; g[cells][i] = g[0][i]; }
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const fx = x / w * cells, fy = y / h * cells, ix = Math.floor(fx), iy = Math.floor(fy);
    let tx = fx - ix, ty = fy - iy; tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
    const a = g[iy][ix], b = g[iy][ix + 1], c = g[iy + 1][ix], d = g[iy + 1][ix + 1];
    out[y * w + x] = a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
  }
  return out;
}
function fbm(w, h, seed, oct = 5, base = 4) {
  const out = new Float32Array(w * h); let amp = 0.5, tot = 0;
  for (let o = 0; o < oct; o++) { const n = valueNoise(w, h, base << o, seed + o * 101); for (let i = 0; i < out.length; i++) out[i] += n[i] * amp; tot += amp; amp *= 0.5; }
  for (let i = 0; i < out.length; i++) out[i] /= tot;
  return out;
}
function canvasTex(w, h, paint, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d'); const img = ctx.createImageData(w, h);
  paint(img.data, w, h); ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function makeTextures() {
  const N = 512;
  const n1 = fbm(N, N, 11, 6, 4), n2 = fbm(N, N, 29, 4, 16);
  // beton: abu hangat, noda, pori halus, garis bekisting tipis
  const beton = canvasTex(N, N, (d) => {
    const r = rng(7);
    for (let i = 0; i < N * N; i++) {
      const x = i % N, y = (i / N) | 0;
      let v = 0.70 + (n1[i] - 0.5) * 0.22 + (n2[i] - 0.5) * 0.10 + (r() - 0.5) * 0.05;
      if (r() < 0.004) v -= 0.25;                      // pori
      if (y % 128 < 2) v -= 0.06;                      // sambungan bekisting
      const k = Math.max(0, Math.min(1, v));
      d[i * 4] = 182 * k + 30; d[i * 4 + 1] = 178 * k + 28; d[i * 4 + 2] = 168 * k + 26; d[i * 4 + 3] = 255;
    }
  });
  const betonBump = canvasTex(N, N, (d) => {
    const r = rng(9);
    for (let i = 0; i < N * N; i++) { const y = (i / N) | 0; let v = n2[i] * 0.6 + r() * 0.4; if (y % 128 < 2) v = 0.1; const k = v * 255; d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = k; d[i * 4 + 3] = 255; }
  }, false);
  // tanah: coklat dengan bongkah
  const tanah = canvasTex(N, N, (d) => {
    const r = rng(3);
    for (let i = 0; i < N * N; i++) {
      const v = 0.55 + (n1[i] - 0.5) * 0.55 + (n2[i] - 0.5) * 0.25 + (r() - 0.5) * 0.12;
      d[i * 4] = 120 * v + 38; d[i * 4 + 1] = 92 * v + 30; d[i * 4 + 2] = 62 * v + 22; d[i * 4 + 3] = 255;
    }
  });
  const tanahBump = canvasTex(N, N, (d) => { const r = rng(5); for (let i = 0; i < N * N; i++) { const k = (n2[i] * 0.7 + r() * 0.3) * 255; d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = k; d[i * 4 + 3] = 255; } }, false);
  // rumput
  const rumput = canvasTex(N, N, (d) => {
    const r = rng(13);
    for (let i = 0; i < N * N; i++) {
      const v = 0.55 + (n1[i] - 0.5) * 0.5 + (r() - 0.5) * 0.35;
      d[i * 4] = 70 * v + 20; d[i * 4 + 1] = 118 * v + 30; d[i * 4 + 2] = 48 * v + 14; d[i * 4 + 3] = 255;
    }
  });
  // batu (voronoi)
  const P = 70, pts = [], r = rng(21);
  for (let i = 0; i < P; i++) pts.push([r() * N, r() * N, 0.55 + r() * 0.45, r()]);
  const vor = new Float32Array(N * N), edge = new Float32Array(N * N), cid = new Int32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let d1 = 1e9, d2 = 1e9, k = 0;
    for (let j = 0; j < P; j++) {
      for (const ox of [-N, 0, N]) for (const oy of [-N, 0, N]) {
        const dx = x - pts[j][0] - ox, dy = y - pts[j][1] - oy, dd = dx * dx + dy * dy;
        if (dd < d1) { d2 = d1; d1 = dd; k = j; } else if (dd < d2) d2 = dd;
      }
    }
    const i = y * N + x; cid[i] = k; edge[i] = Math.sqrt(d2) - Math.sqrt(d1); vor[i] = Math.sqrt(d1);
  }
  const batu = canvasTex(N, N, (d) => {
    for (let i = 0; i < N * N; i++) {
      const p = pts[cid[i]]; const e = Math.min(1, edge[i] / 7);
      const v = (0.45 + p[2] * 0.45 + (n2[i] - 0.5) * 0.25) * (0.25 + 0.75 * e);
      const warm = p[3];
      d[i * 4] = (150 + 30 * warm) * v; d[i * 4 + 1] = (145 + 18 * warm) * v; d[i * 4 + 2] = (138 + 4 * warm) * v; d[i * 4 + 3] = 255;
    }
  });
  const batuBump = canvasTex(N, N, (d) => { for (let i = 0; i < N * N; i++) { const k = Math.min(1, edge[i] / 10) * 255; d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = k; d[i * 4 + 3] = 255; } }, false);
  // kerikil
  const kerikil = canvasTex(N, N, (d) => {
    const r2 = rng(31);
    for (let i = 0; i < N * N; i++) { const v = 0.5 + (r2() - 0.5) * 0.6 + (n2[i] - 0.5) * 0.3; d[i * 4] = 160 * v + 40; d[i * 4 + 1] = 150 * v + 38; d[i * 4 + 2] = 130 * v + 34; d[i * 4 + 3] = 255; }
  });
  // normal map air
  const W = 256, hN = fbm(W, W, 41, 5, 4);
  const airN = canvasTex(W, W, (d) => {
    for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x, xr = y * W + ((x + 1) % W), yd = ((y + 1) % W) * W + x;
      const dx = (hN[xr] - hN[i]) * 6, dy = (hN[yd] - hN[i]) * 6;
      d[i * 4] = (0.5 - dx * 0.5) * 255; d[i * 4 + 1] = (0.5 - dy * 0.5) * 255; d[i * 4 + 2] = 255; d[i * 4 + 3] = 255;
    }
  }, false);
  return { beton, betonBump, tanah, tanahBump, rumput, batu, batuBump, kerikil, airN };
}

// ------------------------------------------------------------ UV proyeksi kotak (per segitiga)
function boxUV(geo, scale) {
  let g = geo.index ? geo.toNonIndexed() : geo;
  g.computeVertexNormals();
  const p = g.attributes.position, n = g.attributes.normal, uv = new Float32Array(p.count * 2);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), fn = new THREE.Vector3();
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2);
    fn.subVectors(c, b).cross(new THREE.Vector3().subVectors(a, b)).normalize();
    const ax = Math.abs(fn.x), ay = Math.abs(fn.y), az = Math.abs(fn.z);
    for (let k = 0; k < 3; k++) {
      const v = [a, b, c][k]; let u, w;
      if (ay >= ax && ay >= az) { u = v.x; w = v.z; } else if (ax >= az) { u = v.z; w = v.y; } else { u = v.x; w = v.y; }
      uv[(i + k) * 2] = u / scale; uv[(i + k) * 2 + 1] = w / scale;
    }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}
function smoothUV(geo, scale) {   // untuk tanah: indeks dipertahankan, proyeksi atas
  const g = mergeVertices(geo.index ? geo : geo, 1e-3);
  g.computeVertexNormals();
  const p = g.attributes.position, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) { uv[i * 2] = p.getX(i) / scale; uv[i * 2 + 1] = p.getZ(i) / scale; }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

// ------------------------------------------------------------ aplikasi
const state = { comps: [], byId: {}, sel: null, hover: null, clip: null };
let renderer, mainScene, detailScene, mainCam, detailCam, controls, dControls, labelR, sun, sky, tex, waterMat, rumputOn = false;
const objsByComp = {};        // id -> [mesh]
const pickables = [];
let water;
const matBase = {};
const clipPlane = new THREE.Plane(new THREE.Vector3(-1, 0, 0), 0);

function baseMaterials() {
  const t = tex;
  const rep = (tx, r) => { const c = tx.clone(); c.needsUpdate = true; c.repeat.set(r, r); return c; };
  matBase.beton = new THREE.MeshStandardMaterial({ map: t.beton, bumpMap: t.betonBump, bumpScale: 0.6, roughness: 0.88, metalness: 0.0, color: 0xdcd8d0 });
  matBase.rabat = new THREE.MeshStandardMaterial({ map: t.beton, bumpMap: t.betonBump, bumpScale: 0.3, roughness: 0.8, color: 0xf2f0ea });
  matBase.batu = new THREE.MeshStandardMaterial({ map: t.batu, bumpMap: t.batuBump, bumpScale: 2.0, roughness: 0.95, color: 0xffffff });
  matBase.kerikil = new THREE.MeshStandardMaterial({ map: t.kerikil, roughness: 1.0, color: 0xffffff });
  matBase.tanah = new THREE.MeshStandardMaterial({ map: t.tanah, bumpMap: t.tanahBump, bumpScale: 1.2, roughness: 1.0, color: 0xffffff, side: THREE.DoubleSide });
  matBase.rumput = new THREE.MeshStandardMaterial({ map: t.rumput, bumpMap: t.tanahBump, bumpScale: 0.8, roughness: 1.0, color: 0xffffff, side: THREE.DoubleSide });
  matBase.tanah_asli = new THREE.MeshStandardMaterial({ map: t.rumput, roughness: 1.0, color: 0xb8b59a, side: THREE.DoubleSide });
  matBase.skirt = new THREE.MeshStandardMaterial({ map: t.tanah, roughness: 1.0, color: 0x8a6d55, side: THREE.DoubleSide });
  matBase.baja = new THREE.MeshStandardMaterial({ color: 0xb9c0c6, metalness: 0.85, roughness: 0.32 });
  matBase.pvc = new THREE.MeshStandardMaterial({ color: 0x3a3f44, roughness: 0.6 });
  waterMat = new THREE.MeshStandardMaterial({ color: 0x2f6f7f, roughness: 0.06, metalness: 0.1, transparent: true, opacity: 0.72,
    normalMap: t.airN, normalScale: new THREE.Vector2(0.35, 0.35), depthWrite: false, side: THREE.DoubleSide });
  waterMat.normalMap.repeat.set(6, 6);
  matBase.air = waterMat;
}
const TEXSCALE = { beton: 4, rabat: 3, batu: 5, kerikil: 2, tanah: 9, rumput: 7, tanah_asli: 9, skirt: 6 };
const LEG = { beton: '#bdb9b0', batu: '#7d7770', kerikil: '#b3a68c', tanah: '#8b6b4b', rabat: '#e8e6df', baja: '#b9c0c6', air: '#2f6f7f' };

function compColor(id) {
  const c = state.byId[id]; const m = (c && c.volume) || {};
  if (id === 'pelataran') return '#8b6b4b';
  if (m.batu) return '#7d7770';
  if (id === 'jalan_pagar') return '#e8e6df';
  return '#bdb9b0';
}

function setupRenderer() {
  const cv = $('gl');
  renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.82;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.localClippingEnabled = true;
  renderer.setScissorTest(true);
  labelR = new CSS2DRenderer({ element: $('detailLabels') });
}

function setupMainScene() {
  mainScene = new THREE.Scene();
  mainScene.fog = new THREE.Fog(0xc9d9e3, 320, 900);
  mainCam = new THREE.PerspectiveCamera(42, 1, 0.5, 3000);
  sky = new Sky(); sky.scale.setScalar(1800);
  const u = sky.material.uniforms;
  u.turbidity.value = 2.2; u.rayleigh.value = 2.4; u.mieCoefficient.value = 0.003; u.mieDirectionalG.value = 0.8;
  const elev = THREE.MathUtils.degToRad(38), azi = THREE.MathUtils.degToRad(215);
  const sunDir = new THREE.Vector3().setFromSphericalCoords(1, Math.PI / 2 - elev, azi);
  u.sunPosition.value.copy(sunDir);
  // latar langit: gradasi biru -> cakrawala (stabil di semua GPU); Sky dipakai untuk pencahayaan lingkungan
  const bg = document.createElement('canvas'); bg.width = 4; bg.height = 256; const bx = bg.getContext('2d');
  const gr = bx.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, '#4f86c6'); gr.addColorStop(0.55, '#9cc0de'); gr.addColorStop(1, '#e4ecef');
  bx.fillStyle = gr; bx.fillRect(0, 0, 4, 256);
  const bgt = new THREE.CanvasTexture(bg); bgt.colorSpace = THREE.SRGBColorSpace; mainScene.background = bgt;
  const pm = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene(); const sky2 = new Sky(); sky2.scale.setScalar(4000);
  Object.keys(u).forEach((k) => { if (sky2.material.uniforms[k] && u[k].value !== undefined) sky2.material.uniforms[k].value = u[k].value.clone ? u[k].value.clone() : u[k].value; });
  envScene.add(sky2);
  const env = pm.fromScene(envScene, 0.02).texture;
  mainScene.environment = env;
  const hemi = new THREE.HemisphereLight(0xdfeaf5, 0x6b5a45, 0.55); mainScene.add(hemi);
  sun = new THREE.DirectionalLight(0xfff1dc, 2.6);
  sun.position.copy(sunDir).multiplyScalar(260).add(new THREE.Vector3(20, 0, 0));
  sun.target.position.set(20, 0, 0); mainScene.add(sun.target);
  sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096);
  const sc = sun.shadow.camera; sc.left = -140; sc.right = 140; sc.top = 140; sc.bottom = -140; sc.near = 10; sc.far = 700;
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.6;
  mainScene.add(sun);
  controls = new OrbitControls(mainCam, $('gl'));
  controls.enableDamping = true; controls.dampingFactor = 0.08; controls.maxPolarAngle = Math.PI * 0.495; controls.minDistance = 8; controls.maxDistance = 520;
  controls.screenSpacePanning = true;
}

function setupDetailScene() {
  detailScene = new THREE.Scene();
  detailScene.background = new THREE.Color(0xe9eef1);
  detailCam = new THREE.PerspectiveCamera(36, 1, 0.1, 2000);
  detailScene.add(new THREE.HemisphereLight(0xffffff, 0x9aa4ab, 1.25));
  const d = new THREE.DirectionalLight(0xffffff, 2.2); d.position.set(-60, 120, 80); detailScene.add(d);
  const d2 = new THREE.DirectionalLight(0xdde8ff, 0.8); d2.position.set(80, 40, -60); detailScene.add(d2);
  dControls = new OrbitControls(detailCam, $('detailView'));
  dControls.enableDamping = true; dControls.dampingFactor = 0.08; dControls.autoRotate = false; dControls.autoRotateSpeed = 0.6;
}

// ------------------------------------------------------------ batu riprap (instanced)
function scatterRocks(meshes, density, scaleMin, scaleMax, seed) {
  const r = rng(seed); const pos = [];
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  for (const m of meshes) {
    const g = m.geometry, p = g.attributes.position;
    const idx = g.index ? g.index.array : null; const cnt = idx ? idx.length : p.count;
    for (let i = 0; i < cnt; i += 3) {
      const i0 = idx ? idx[i] : i, i1 = idx ? idx[i + 1] : i + 1, i2 = idx ? idx[i + 2] : i + 2;
      a.fromBufferAttribute(p, i0); b.fromBufferAttribute(p, i1); c.fromBufferAttribute(p, i2);
      n.subVectors(c, b).cross(new THREE.Vector3().subVectors(a, b)); const area = n.length() / 2; n.normalize();
      if (Math.abs(n.y) < 0.75 || area < 1e-3) continue;
      const top = n.y > 0 ? 1 : -1; if (top < 0) continue;
      let k = area * density; let cntR = Math.floor(k) + (r() < k % 1 ? 1 : 0);
      for (let j = 0; j < cntR; j++) {
        let u = r(), v = r(); if (u + v > 1) { u = 1 - u; v = 1 - v; }
        const q = new THREE.Vector3().copy(a).addScaledVector(new THREE.Vector3().subVectors(b, a), u).addScaledVector(new THREE.Vector3().subVectors(c, a), v);
        pos.push(q);
      }
    }
  }
  const geo = new THREE.IcosahedronGeometry(1, 1);
  const pp = geo.attributes.position; const rr = rng(seed + 7);
  for (let i = 0; i < pp.count; i++) { const f = 0.75 + rr() * 0.45; pp.setXYZ(i, pp.getX(i) * f, pp.getY(i) * f * 0.62, pp.getZ(i) * f); }
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ map: tex.batu, bumpMap: tex.batuBump, bumpScale: 1.5, roughness: 0.92, flatShading: true });
  const im = new THREE.InstancedMesh(geo, mat, pos.length);
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), E = new THREE.Euler(), col = new THREE.Color();
  pos.forEach((q, i) => {
    const s = scaleMin + r() * (scaleMax - scaleMin);
    E.set(r() * 0.6, r() * Math.PI * 2, r() * 0.6); Q.setFromEuler(E); S.set(s * (0.8 + r() * 0.5), s, s * (0.8 + r() * 0.5));
    M.compose(new THREE.Vector3(q.x, q.y + s * 0.18, q.z), Q, S); im.setMatrixAt(i, M);
    const g = 0.72 + r() * 0.35; col.setRGB(g, g * (0.96 + r() * 0.04), g * (0.9 + r() * 0.06)); im.setColorAt(i, col);
  });
  im.castShadow = true; im.receiveShadow = true;
  return im;
}

// ------------------------------------------------------------ bangun model
function buildModel(gltf) {
  const root = new THREE.Group(); mainScene.add(root);
  const rockSrc = { proteksi_hulu: [], proteksi_hilir: [] };
  gltf.scene.traverse((o) => {
    if (!o.isMesh) return;
    const [comp, mat] = o.name.split('__');
    if (mat === 'air') return; // Replaced by the complete animated terrain footprints.
    let geo = o.geometry;
    let material;
    if (comp === 'terrain' || comp === 'terrain_eg' || mat === 'tanah') {
      const key = comp === 'terrain_eg' ? 'tanah_asli' : (mat === 'skirt' ? 'skirt' : 'tanah');
      geo = key === 'skirt' ? boxUV(geo, TEXSCALE.skirt) : smoothUV(geo, TEXSCALE[key]);
      material = matBase[key].clone();
      if (key === 'tanah' && comp === 'pelataran') material.userData.canGrass = true;
    } else if (mat === 'air') {
      geo = smoothUV(geo, 20); material = waterMat;
    } else {
      geo = boxUV(geo, TEXSCALE[mat] || 4);
      material = (matBase[mat] || matBase.beton).clone();
    }
    material.clippingPlanes = [];
    const m = new THREE.Mesh(geo, material);
    m.name = o.name; m.userData.comp = comp; m.userData.mat = mat;
    m.castShadow = !['air', 'tanah', 'tanah_asli', 'skirt'].includes(mat) && comp !== 'terrain';
    m.receiveShadow = mat !== 'air';
    if (comp === 'terrain_eg') m.visible = false;
    root.add(m);
    (objsByComp[comp] = objsByComp[comp] || []).push(m);
    if (state.byId[comp]) pickables.push(m);
    if (rockSrc[comp] && mat === 'batu') rockSrc[comp].push(m);
  });
  for (const [comp, ms] of Object.entries(rockSrc)) {
    if (!ms.length) continue;
    const im = scatterRocks(ms, comp === 'proteksi_hilir' ? 1.1 : 1.3, 0.28, 0.55, comp.length * 17);
    im.userData.comp = comp; im.userData.mat = 'batu_inst'; root.add(im); objsByComp[comp].push(im); pickables.push(im);
  }
  water = createWater(root, tex.airN, (objsByComp.air = []));
  water.setSpeedColors($('tgSpeed').checked);
  water.setFullVelocity($('tgFullVelocity').checked);
  updateWaterStatus();
}

function updateWaterStatus() {
  if (!water) return;
  const isMab = water.mode === 'mab';
  $('waterStatus').textContent = isMab
    ? 'MAB hulu +29,69 m · hilir +27,68 m'
    : 'Hulu +26,76 m · 0,50 m di atas mercu';
  $('waterNote').textContent = 'Gerak dan profil aliran: ilustrasi visual';
  $('btnWaterMotion').textContent = water.moving ? 'Jeda animasi' : 'Jalankan animasi';
  $('btnWaterMotion').setAttribute('aria-pressed', String(water.moving));
  $('tgSpeed').disabled = isMab;
  $('tgFullVelocity').disabled = isMab;
  $('speedLegend').hidden = isMab || !$('tgSpeed').checked || !$('tgAir').checked;
  const v = water.velocityMeta;
  $('speedTicks').innerHTML = Array.from({ length: 7 }, (_, i) => `<span>${fmt(v.legendMaximum * i / 6, 1)}</span>`).join('');
  $('speedMaximum').textContent = (water.fullVelocity ? 'Maks tampilan estimasi: ' + fmt(v.fullMaximum, 2) : 'Maks data: ' + fmt(v.maximum, 2)) + ' m/s';
  $('speedSource').textContent = 'Acuan 2D: MA hulu +' + fmt(v.hw) + ' m (+' + fmt(v.head) + ' m di atas mercu)';
  $('speedMethod').textContent = water.fullVelocity
    ? 'Estimasi penuh: tengah lebih cepat, melambat ke tepi.'
    : 'Hasil 2D tersimpan; abu-abu berarti tidak ada data basah.';
}

// ------------------------------------------------------------ UI daftar
function buildList() {
  const L_ = $('list'); L_.innerHTML = ''; let g = null;
  state.comps.forEach((c) => {
    if (c.grup !== g) { g = c.grup; const h = document.createElement('div'); h.className = 'grp'; h.textContent = g; L_.appendChild(h); }
    const b = document.createElement('button'); b.className = 'it'; b.dataset.id = c.id;
    b.innerHTML = `<i style="background:${compColor(c.id)}"></i><span>${c.nama}</span>`;
    b.onclick = () => { select(c.id); document.body.classList.remove('menu'); };
    L_.appendChild(b);
  });
  const h = state.meta.hidrolika;
  $('hyd').innerHTML = `<div><span>MAB</span><b>${h.MAB}</b></div><div><span>Debit satuan q</span><b>${h.q}</b></div>
    <div><span>Froude Fr₁</span><b>${h.Fr1}</b></div><div><span>Kedalaman konjugasi y₂</span><b>${h.y2}</b></div>
    <div><span>Panjang loncatan</span><b>${h.Lj}</b></div>`;
  $('legend').innerHTML = Object.entries({ Beton: LEG.beton, 'Batu / riprap': LEG.batu, Tanah: LEG.tanah, 'Jalan setapak': LEG.rabat, 'Muka air MAB': LEG.air })
    .map(([k, v]) => `<div><span style="display:inline-block;width:10px;height:10px;border-radius:2px;background:${v};margin-right:6px"></span>${k}</div>`).join('') +
    '<div style="margin-top:4px">Klik komponen untuk detail · seret untuk memutar</div>';
}

// ------------------------------------------------------------ seleksi & tampilan detail
let detailGroup = null, anim = null;
function clearDetail() {
  if (detailGroup) {
    detailScene.remove(detailGroup);
    detailGroup.traverse((o) => {
      if (o.isCSS2DObject && o.element.parentNode) o.element.parentNode.removeChild(o.element);
      if (o.userData.own) { o.geometry && o.geometry.dispose(); if (o.material) { o.material.map && o.material.map.dispose(); o.material.dispose(); } }
    });
  }
  detailGroup = null;
}
// ---- anotasi gaya gambar teknik: teks langsung di ruang 3D (tanpa kotak), panah isi, garis bantu
const INK = '#13232e', DU = { u: 0.6 };   // DU.u = tinggi huruf (m), diatur per komponen
function textCanvas(txt, elev) {
  const fpx = 64, pad = 14, tri = elev ? 46 : 0;
  const c = document.createElement('canvas'); const x = c.getContext('2d');
  const font = `600 ${fpx}px "Segoe UI", Roboto, Arial, sans-serif`;
  x.font = font; const tw = Math.ceil(x.measureText(txt).width);
  c.width = tw + pad * 2 + (tri ? tri + 12 : 0); c.height = fpx + pad * 2 + (elev ? 10 : 0);
  x.font = font; x.textBaseline = 'middle'; x.lineJoin = 'round';
  const ty = pad + fpx / 2 + 2, tx = pad + (tri ? tri + 12 : 0);
  x.strokeStyle = 'rgba(255,255,255,.92)'; x.lineWidth = 12; x.strokeText(txt, tx, ty);
  x.fillStyle = INK; x.fillText(txt, tx, ty);
  let anchor = [0.5, 0.5];
  if (elev) {   // simbol elevasi ▽ dengan garis muka di bawah teks; ujung segitiga = titik acuan
    const by = c.height - 6, tx0 = pad, h = tri * 0.8;
    x.beginPath(); x.moveTo(tx0, by - h); x.lineTo(tx0 + tri, by - h); x.lineTo(tx0 + tri / 2, by); x.closePath();
    x.lineWidth = 9; x.strokeStyle = 'rgba(255,255,255,.92)'; x.stroke();
    x.lineWidth = 4; x.strokeStyle = INK; x.stroke();
    x.fillStyle = 'rgba(240,180,41,.95)'; x.fill();
    x.fillStyle = INK; x.fillRect(tx0 + tri / 2, by - 2, c.width - tx0 - tri / 2 - pad / 2, 4);
    anchor = [(tx0 + tri / 2) / c.width, 6 / c.height];
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.generateMipmaps = true;
  return { tex: t, w: c.width / fpx, h: c.height / fpx, anchor };   // ukuran relatif terhadap tinggi huruf
}
const own = (o) => ((o.userData.own = true), o);
function inkLine(pts, color = INK, opacity = 1) {
  return own(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color, depthTest: false, transparent: true, opacity })));
}
let ARROW = null;
function arrowGeo() {
  if (ARROW) return ARROW;
  const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.lineTo(-1, 0.16); sh.lineTo(-1, -0.16); sh.closePath();
  return (ARROW = new THREE.ShapeGeometry(sh));
}
function dimLine(a, b, txt) {
  const u = DU.u, len = a.distanceTo(b), dir = new THREE.Vector3().subVectors(b, a).normalize();
  const g = new THREE.Group(); g.position.copy(a).add(b).multiplyScalar(0.5); g.userData.dim = { dir, len };
  const ah = 0.55 * u, inside = len >= 2.6 * ah, ext = inside ? 0 : 1.7 * ah, h = len / 2;
  const ln = inkLine([new THREE.Vector3(-h - ext, 0, 0), new THREE.Vector3(h + ext, 0, 0)]); ln.renderOrder = 10; g.add(ln);
  const am = new THREE.MeshBasicMaterial({ color: INK, depthTest: false, side: THREE.DoubleSide });
  for (const sgn of [1, -1]) {
    const m = new THREE.Mesh(arrowGeo(), am); m.scale.setScalar(ah);
    m.position.x = sgn * h; m.rotation.z = (inside ? sgn < 0 : sgn > 0) ? Math.PI : 0;
    m.renderOrder = 11; g.add(m);
  }
  const T = textCanvas(txt, false), tw = T.w * u, th = T.h * u;
  const pl = own(new THREE.Mesh(new THREE.PlaneGeometry(tw, th), new THREE.MeshBasicMaterial({ map: T.tex, transparent: true, depthTest: false, side: THREE.DoubleSide })));
  pl.renderOrder = 12;
  const up = th * 0.42, dn = -th * 0.5, cands = [];
  if (tw <= len - 2 * ah - 0.3 * u) {          // muat di antara panah: di atas garis, kalau bertabrakan di bawah / bergeser sepanjang garis
    const sl = Math.max(0, (len - tw) / 2 - ah);
    cands.push([0, up], [0, dn], [sl * 0.6, up], [-sl * 0.6, up], [sl * 0.6, dn], [-sl * 0.6, dn]);
  } else {                                      // terlalu pendek: teks di luar ujung
    const xo = h + ext + 0.25 * u + tw / 2;
    cands.push([xo, up], [-xo, up], [xo, dn], [-xo, dn]);
  }
  pl.position.set(cands[0][0], cands[0][1], 0); g.userData.dim.pl = pl; g.userData.dim.cands = cands; g.userData.dim.k = 0;
  g.add(pl);
  return g;
}
function extLine(p, q) {   // garis bantu tipis dari benda ke garis ukur, lewat ±0,6 huruf
  const d = new THREE.Vector3().subVectors(q, p); const L0 = d.length(); if (L0 < 1e-6) return new THREE.Group();
  const e = q.clone().addScaledVector(d.normalize(), 0.6 * DU.u);
  const ln = inkLine([p, e], 0x55697a, 0.85); ln.renderOrder = 9; return ln;
}
function pointLabel(p, txt) {
  const elev = txt.startsWith('▽'); const t = elev ? txt.replace(/^▽\s*/, '') : txt;
  const T = textCanvas(t, elev), u = DU.u * (elev ? 1 : 0.9);
  const sp = own(new THREE.Sprite(new THREE.SpriteMaterial({ map: T.tex, depthTest: false, transparent: true })));
  sp.scale.set(T.w * u, T.h * u, 1); sp.center.set(elev ? T.anchor[0] : -0.02 / T.w, elev ? T.anchor[1] : 0.5);
  sp.position.copy(p); sp.renderOrder = 13;
  if (!elev) sp.center.set(-0.35 / T.w, 0.5);
  const leader = inkLine([p, p.clone()], 0x55697a, 0.9); leader.renderOrder = 9; leader.visible = false;
  sp.userData.lab = { p: p.clone(), w: T.w * u, h: T.h * u, elev, k: 0, leader };
  const grp = new THREE.Group(); grp.add(leader, sp); grp.userData.labSprite = sp;
  return grp;
}
// tata letak anotasi di layar: teks yang bertabrakan dipindah ke posisi kosong terdekat
const _p = new THREE.Vector3(), _cd = new THREE.Vector3();
function layoutAnno(cam, vw, vh) {
  if (!detailGroup) return;
  detailGroup.updateMatrixWorld(true);
  const tanH = Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2); cam.getWorldDirection(_cd);
  const toPx = (v) => { _p.copy(v).project(cam); return [(_p.x + 1) / 2 * vw, (1 - _p.y) / 2 * vh, _p.z]; };
  const hit = (r, list) => list.some((q) => r[0] < q[2] && r[2] > q[0] && r[1] < q[3] && r[3] > q[1]);
  const placed = [];
  const plRect = (pl) => {
    const g = pl.geometry.parameters; let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const w = pl.localToWorld(new THREE.Vector3(a * g.width / 2, b * g.height / 2, 0)); const [x, y] = toPx(w);
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    return [x0 + 2, y0 + 2, x1 - 2, y1 - 2];
  };
  // 1) teks ukuran
  detailGroup.children.forEach((g) => {
    const D = g.userData.dim; if (!D) return;
    const order = [D.k, ...D.cands.keys()]; let done = false;
    for (const k of order) {
      const c = D.cands[k]; D.pl.position.set(c[0], c[1], 0); D.pl.updateMatrixWorld(true);
      const r = plRect(D.pl); if (!hit(r, placed)) { placed.push(r); D.k = k; done = true; break; }
    }
    if (!done) { const c = D.cands[D.k]; D.pl.position.set(c[0], c[1], 0); D.pl.updateMatrixWorld(true); placed.push(plRect(D.pl)); }
  });
  // 2) label titik / elevasi: geser naik-turun searah layar, dengan garis penunjuk tipis
  _up.set(0, 1, 0).applyQuaternion(cam.quaternion);
  detailGroup.children.forEach((grp) => {
    const sp = grp.userData.labSprite; if (!sp) return; const L0 = sp.userData.lab;
    const ks = [L0.k, 0, 1, -1, 2, -2, 3, -3, 4, 5]; let best = null;
    for (const k of ks) {
      const pos = L0.p.clone().addScaledVector(_up, k * L0.h * 1.05);
      const [x, y] = toPx(pos); const depth = Math.max(0.1, _v.subVectors(pos, cam.position).dot(_cd));
      const ppm = vh / 2 / (depth * tanH), wp = L0.w * ppm, hp = L0.h * ppm;
      const l = x - sp.center.x * wp, b = y + sp.center.y * hp, r = [l + 2, b - hp + 2, l + wp - 2, b - 2];
      if (!best) best = { k, pos, r };
      if (!hit(r, placed)) { best = { k, pos, r }; break; }
    }
    L0.k = best.k; sp.position.copy(best.pos); placed.push(best.r);
    const sh = best.k !== 0; L0.leader.visible = sh; if (L0.dot) L0.dot.visible = sh || !L0.elev;
    if (sh) { const a = L0.leader.geometry.attributes.position; a.setXYZ(0, L0.p.x, L0.p.y, L0.p.z); a.setXYZ(1, best.pos.x, best.pos.y, best.pos.z); a.needsUpdate = true; L0.leader.geometry.computeBoundingSphere(); }
  });
}
// tiap bingkai: garis ukur berputar pada sumbunya sendiri menghadap kamera, teks selalu terbaca kiri→kanan / bawah→atas
const _m = new THREE.Matrix4(), _v = new THREE.Vector3(), _n = new THREE.Vector3(), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _r = new THREE.Vector3(), _up = new THREE.Vector3();
function updateDims(cam) {
  if (!detailGroup) return;
  _r.set(1, 0, 0).applyQuaternion(cam.quaternion); _up.set(0, 1, 0).applyQuaternion(cam.quaternion);
  detailGroup.children.forEach((g) => {
    const D = g.userData.dim; if (!D) return;
    _v.subVectors(cam.position, g.position);
    _n.copy(_v).addScaledVector(D.dir, -_v.dot(D.dir));
    if (_n.lengthSq() < 1e-8) _n.copy(_up); _n.normalize();
    const sx = D.dir.dot(_r), sy = D.dir.dot(_up);
    _x.copy(D.dir); if (sx < -0.25 || (Math.abs(sx) <= 0.25 && sy < 0)) _x.negate();
    _y.crossVectors(_n, _x);
    g.quaternion.setFromRotationMatrix(_m.makeBasis(_x, _y, _n));
  });
}
const HALF = new Set(['sayap', 'peralihan', 'kaki', 'koperan_hulu', 'dpt', 'dpt_ujung', 'jalan_pagar']);
const halfPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0.02);
function buildDetail(c, uFix) {
  clearDetail();
  const g = new THREE.Group();
  const box = new THREE.Box3();
  const half = HALF.has(c.id); const cp = half ? [halfPlane] : [];
  const detailMeshes = (objsByComp[c.id] || []);
  detailMeshes.forEach((m) => {
    if (m.userData.mat === 'air') return;
    let mm;
    if (m.isInstancedMesh) { mm = new THREE.InstancedMesh(m.geometry, m.material, m.count); mm.instanceMatrix.copy(m.instanceMatrix); if (m.instanceColor) mm.instanceColor = m.instanceColor.clone(); }
    else {
      const mat = m.material.clone(); mat.transparent = false; mat.opacity = 1; mat.depthWrite = true; mat.emissive && mat.emissive.set(0x000000); mat.clippingPlanes = cp; mat.side = THREE.DoubleSide;
      if (m.userData.mat === 'tanah') { mat.transparent = true; mat.opacity = 0.55; mat.depthWrite = false; }
      mm = new THREE.Mesh(m.geometry, mat);
    }
    g.add(mm);
    if (m.userData.mat === 'tanah') return;
    if (half && !mm.isInstancedMesh) {
      const p = mm.geometry.attributes.position, v = new THREE.Vector3();
      for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); if (v.z >= -0.05) box.expandByPoint(v); }
    } else box.expandByObject(mm);
  });
  if (box.isEmpty()) (objsByComp[c.id] || []).forEach((m) => box.expandByObject(m));
  const focusBox = c.focus ? new THREE.Box3(new THREE.Vector3(...c.focus[0]), new THREE.Vector3(...c.focus[1])) : null;
  // garis tepi tipis agar bentuk terbaca
  g.children.slice().forEach((mm) => {
    if (mm.isInstancedMesh || !mm.geometry || mm.material.transparent) return;
    if (mm.geometry.attributes.position.count > 400000) return;
    const e = new THREE.LineSegments(new THREE.EdgesGeometry(mm.geometry, 28), new THREE.LineBasicMaterial({ color: 0x2a3640, transparent: true, opacity: 0.45, clippingPlanes: cp }));
    g.add(e);
  });
  // ukuran huruf anotasi sebanding dengan besar komponen
  { const sz = (focusBox || box).getSize(new THREE.Vector3()); DU.u = uFix || THREE.MathUtils.clamp(Math.max(sz.x, sz.z, sz.y * 2) * 0.019, 0.14, 1.5); }
  // dimensi
  (c.dims || []).forEach((d) => {
    const off = new THREE.Vector3(...(d.off || [0, 0, 0]));
    const a0 = L(d.a[0], d.a[1], d.a[2]), b0 = L(d.b[0], d.b[1], d.b[2]);
    const a = a0.clone().add(off), b = b0.clone().add(off);
    box.expandByPoint(a); box.expandByPoint(b);
    if (off.lengthSq() > 0) { g.add(extLine(a0, a)); g.add(extLine(b0, b)); }
    g.add(dimLine(a, b, d.t));
  });
  (c.labels || []).forEach((l) => {
    const p = L(l.p[0], l.p[1], l.p[2]); box.expandByPoint(p);
    const dot = own(new THREE.Mesh(new THREE.SphereGeometry(0.16 * DU.u, 12, 8), new THREE.MeshBasicMaterial({ color: 0xf0b429, depthTest: false }))); dot.position.copy(p); dot.renderOrder = 12;
    g.add(dot); const lg = pointLabel(p, l.t); lg.children[1].userData.lab.dot = dot; dot.visible = !l.t.startsWith('▽'); g.add(lg);
  });
  // grid lantai referensi di bawah komponen
  const size = Math.max(box.max.x - box.min.x, box.max.z - box.min.z) * 1.15 + 4;
  const grid = new THREE.GridHelper(size, Math.round(size / 2), 0x9fb0bc, 0xcfd8de);
  grid.position.set((box.min.x + box.max.x) / 2, box.min.y - 0.3, (box.min.z + box.max.z) / 2); g.add(grid);
  detailScene.add(g); detailGroup = g;
  return focusBox || box;
}
function frameCamera(cam, ctr, box, dirVec, fill = 1.0, aspect = 1) {
  // jarak kamera agar seluruh kotak (beserta anotasi) masuk bingkai dengan rasio layar sebenarnya
  const c = box.getCenter(new THREE.Vector3()); const v = dirVec.clone().normalize();
  const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), v).normalize();
  const up = new THREE.Vector3().crossVectors(v, right).normalize();
  let hw = 0, hh = 0, hd = 0;
  for (let i = 0; i < 8; i++) {
    const p = new THREE.Vector3(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).sub(c);
    hw = Math.max(hw, Math.abs(p.dot(right))); hh = Math.max(hh, Math.abs(p.dot(up))); hd = Math.max(hd, Math.abs(p.dot(v)));
  }
  const fov = THREE.MathUtils.degToRad(cam.fov); const tV = Math.tan(fov / 2), tH = tV * aspect;
  const dist = Math.max(hw / tH, hh / tV) * fill + hd;
  return { pos: c.clone().add(v.multiplyScalar(dist)), target: c };
}
function highlight() {
  Object.entries(objsByComp).forEach(([id, ms]) => {
    ms.forEach((m) => {
      if (!m.material || m.userData.mat === 'air' || id.startsWith('terrain')) return;
      const on = state.sel === id, hv = state.hover === id;
      if (m.material.emissive) { m.material.emissive.set(on ? 0x6a4a00 : hv ? 0x2a3a48 : 0x000000); m.material.emissiveIntensity = on ? 0.55 : hv ? 0.6 : 0; }
      const dim = state.sel && !on && id !== 'pelataran';
      if (!m.isInstancedMesh && m.userData.mat !== 'tanah') { m.material.transparent = dim; m.material.opacity = dim ? 0.38 : 1; m.material.depthWrite = !dim; }
    });
  });
}
function select(id) {
  clearWaterProbe();
  const c = state.byId[id]; if (!c) return;
  state.sel = id;
  document.querySelectorAll('.it').forEach((b) => b.classList.toggle('on', b.dataset.id === id));
  $('cGrup').textContent = c.grup; $('cNama').textContent = c.nama; $('cRingkas').textContent = c.ringkas;
  $('cSpek').innerHTML = c.spek.map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join('');
  showSpek(false);
  const vol = c.volume || {}; const parts = Object.entries(vol).map(([k, v]) => `${k} ≈ ${fmt(v, 0)} m³`);
  $('cVol').textContent = parts.length ? 'Volume (dari model 3D): ' + parts.join(' · ') : '';
  let box = buildDetail(c);
  // mulai dari sudut pandang kamera utama (bagian "bergeser ke kiri"), lalu bergerak ke bingkai detail
  const wasOpen = document.body.classList.contains('detail');
  document.body.classList.add('detail'); $('detailPane').setAttribute('aria-hidden', 'false');
  const ctr = box.getCenter(new THREE.Vector3());
  const viewDir = new THREE.Vector3(-0.55, 0.62, 0.75);
  if (id === 'dpt' || id === 'dpt_ujung' || id === 'jalan_pagar') viewDir.set(-0.35, 0.55, 0.95);
  if (id === 'subdam' || id === 'lantai_lindung') viewDir.set(-0.7, 0.75, 0.55);
  if (id === 'kaki' || id === 'koperan_hulu') viewDir.set(-0.85, 0.35, 0.65);
  let fr = frameCamera(detailCam, ctr, box, viewDir, 1.08, detailAspect());
  {  // tinggi huruf ≈ 16 px pada bingkai awal, lalu tetap menempel di model saat di-zoom
    const wide = window.innerWidth > 900, sh = $('stage').getBoundingClientRect().height, barH = $('card').querySelector('.bar').offsetHeight || 62;
    const vh = wide ? sh - barH : sh * 0.64 - barH;
    const ppm = vh / 2 / (fr.pos.distanceTo(fr.target) * Math.tan(THREE.MathUtils.degToRad(detailCam.fov) / 2));
    box = buildDetail(c, 16 / ppm); fr = frameCamera(detailCam, ctr, box, viewDir, 1.08, detailAspect());
  }
  state.dBox = box; state.dDir = viewDir.clone();
  const from = wasOpen ? { pos: detailCam.position.clone(), target: dControls.target.clone() } : { pos: mainCam.position.clone(), target: controls.target.clone() };
  detailCam.position.copy(from.pos); dControls.target.copy(from.target);
  anim = { t0: performance.now(), dur: 1150, from, to: fr };
  dControls.autoRotate = false;
  highlight();
  // kamera utama sedikit mengarah ke komponen
  const mctr = ctr.clone(); const mfrom = { pos: mainCam.position.clone(), target: controls.target.clone() };
  const mdir = mainCam.position.clone().sub(controls.target).normalize();
  const mfr = frameCamera(mainCam, mctr, new THREE.Box3().setFromCenterAndSize(mctr, box.getSize(new THREE.Vector3()).multiplyScalar(2.2).max(new THREE.Vector3(60, 20, 60))), mdir, 0.8, 0.8);
  state.manim = { t0: performance.now(), dur: 1150, from: mfrom, to: mfr };
}
// rasio tampilan detail setelah transisi selesai (lebar panel 64 % / 100 %, tinggi dikurangi bilah info bawah)
function detailAspect() {
  const wide = window.innerWidth > 900, b = document.body.classList;
  const sw = window.innerWidth - (wide && !b.contains('noside') ? 268 : 0);
  const sh = $('stage').getBoundingClientRect().height;
  const barH = $('card').querySelector('.bar').offsetHeight || 62;
  return wide ? (sw * (b.contains('dfull') ? 1 : 0.64)) / Math.max(100, sh - barH) : sw / Math.max(100, sh * 0.64 - barH);
}
// bingkai ulang kamera detail setelah tata letak berubah (panel kiri / lebar penuh)
function refit() {
  if (!state.sel || !state.dBox) return;
  const fr = frameCamera(detailCam, state.dBox.getCenter(new THREE.Vector3()), state.dBox, state.dDir, 1.08, detailAspect());
  anim = { t0: performance.now(), dur: 700, from: { pos: detailCam.position.clone(), target: dControls.target.clone() }, to: fr };
}
function showSpek(on) {
  $('spekPop').hidden = !on; $('btnSpek').textContent = on ? 'Tutup tabel ▾' : 'Spesifikasi ▴';
}
function closeDetail() {
  showSpek(false);
  state.sel = null; document.body.classList.remove('detail'); $('detailPane').setAttribute('aria-hidden', 'true');
  document.querySelectorAll('.it').forEach((b) => b.classList.remove('on'));
  highlight(); setTimeout(() => { if (!state.sel) clearDetail(); }, 850);
}
function stepSel(k) {
  const i = state.comps.findIndex((c) => c.id === state.sel);
  const j = (i + k + state.comps.length) % state.comps.length; select(state.comps[j].id);
}
const HOME = { pos: new THREE.Vector3(118, 62, -118), target: new THREE.Vector3(16, 2, 0) };
function goHome() { clearWaterProbe(); state.manim = { t0: performance.now(), dur: 1000, from: { pos: mainCam.position.clone(), target: controls.target.clone() }, to: HOME }; }

// Point readout stays attached to the selected world position while orbiting.
let probeMarker = null, probePoint = null, probeHit = null;
function clearWaterProbe() {
  probePoint = null;
  probeHit = null;
  if (probeMarker) probeMarker.visible = false;
  $('waterProbe').hidden = true;
  document.body.classList.remove('probing');
}
function showWaterProbe(hit) {
  const sample = water && water.sampleVelocity(hit);
  if (!sample) return;
  probePoint = hit.point.clone();
  probeHit = hit;
  if (!probeMarker) {
    probeMarker = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12),
      new THREE.MeshBasicMaterial({ color: 0xffd451, depthTest: false, depthWrite: false }));
    probeMarker.renderOrder = 30; mainScene.add(probeMarker);
  }
  probeMarker.position.copy(probePoint); probeMarker.position.y += .04; probeMarker.visible = true;
  $('probeValue').textContent = sample.status === 'ok' ? fmt(sample.value, 2) + ' m/s' : '—';
  $('probeCoordinates').textContent = 's ' + fmt(sample.x) + ' m · n ' + fmt(sample.z) + ' m';
  $('probeMessage').textContent = sample.status === 'ok'
    ? sample.estimated ? 'Estimasi kecepatan pada pola aliran penuh.' : 'Kecepatan pada titik peta hasil 2D tersimpan.'
    : sample.status === 'unavailable' ? 'Data kecepatan untuk mode MAB ini belum tersedia.'
    : 'Tidak ada data kecepatan basah 2D pada titik ini.';
  $('probeSource').textContent = sample.source
    ? 'Acuan HEC-RAS: MA hulu +' + fmt(sample.source.hw) + ' m (+' + fmt(sample.source.head) + ' m di atas mercu).'
    : 'Pilih mode aliran +0,50 m untuk membaca lapisan kecepatan.';
  $('waterProbe').hidden = false; document.body.classList.add('probing');
}

// ------------------------------------------------------------ pemilihan dengan mouse
const ray = new THREE.Raycaster(); const ndc = new THREE.Vector2();
function pick(ev) {
  const r = $('mainPane').getBoundingClientRect();
  if (ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom) return null;
  ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ndc, mainCam);
  const targets = pickables.filter((m) => m.visible).concat(water ? water.pickMeshes : []);
  const hits = ray.intersectObjects(targets, false);
  for (const h of hits) {
    if (state.clip !== null && h.point.x > state.clip) continue;
    if (h.object.userData.mat === 'air') return { kind: 'water', h };
    const id = h.object.userData.comp; if (id === 'pelataran' && hits.length > 1 && hits.indexOf(h) === 0) { /* tanah bisa dipilih juga */ }
    return { kind: 'component', id, h };
  }
  return null;
}
function setupEvents() {
  let down = null;
  const cv = $('gl');
  cv.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; });
  cv.addEventListener('pointerup', (e) => {
    if (!down) return; const moved = Math.hypot(e.clientX - down[0], e.clientY - down[1]); down = null;
    if (moved > 5) return;
    const p = pick(e);
    if (p && p.kind === 'water') showWaterProbe(p.h);
    else if (p) select(p.id);
    else clearWaterProbe();
  });
  cv.addEventListener('pointercancel', () => { down = null; });
  cv.addEventListener('pointermove', (e) => {
    const p = pick(e); const id = p && p.kind === 'component' ? p.id : null;
    const hv = $('hover');
    if (p) { const r = $('stage').getBoundingClientRect(); hv.style.display = 'block'; hv.style.left = (e.clientX - r.left + 14 - $('mainPane').offsetLeft) + 'px'; hv.style.top = (e.clientY - r.top + 12) + 'px'; hv.textContent = p.kind === 'water' ? 'Klik untuk melihat kecepatan (m/s)' : state.byId[id].nama; cv.style.cursor = 'pointer'; }
    else { hv.style.display = 'none'; cv.style.cursor = 'grab'; }
    if (id !== state.hover) { state.hover = id; highlight(); }
  });
  // pane mana yang menerima kontrol orbit
  const routeControls = (e) => {
    const r = $('detailView').getBoundingClientRect();
    const inDetail = document.body.classList.contains('detail') && e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    controls.enabled = !inDetail; dControls.enabled = inDetail;
  };
  window.addEventListener('pointerdown', routeControls, true);
  window.addEventListener('wheel', routeControls, { capture: true, passive: true });
  $('btnClose').onclick = closeDetail; $('btnPrev').onclick = () => stepSel(-1); $('btnNext').onclick = () => stepSel(1);
  $('btnHome').onclick = () => { closeDetail(); goHome(); };
  $('btnMenu').onclick = () => {
    if (window.innerWidth > 900) { document.body.classList.toggle('noside'); setTimeout(refit, 380); }
    else document.body.classList.toggle('menu');
  };
  $('btnWide').onclick = () => { document.body.classList.toggle('dfull'); $('btnWide').textContent = document.body.classList.contains('dfull') ? '⤡' : '⤢'; setTimeout(refit, 820); };
  $('btnFull').onclick = () => {
    if (document.fullscreenElement) document.exitFullscreen && document.exitFullscreen();
    else document.documentElement.requestFullscreen && document.documentElement.requestFullscreen().catch(() => {});
  };
  document.addEventListener('fullscreenchange', () => setTimeout(refit, 300));
  $('btnSpek').onclick = () => showSpek($('spekPop').hidden);
  new ResizeObserver(() => $('detailPane').style.setProperty('--barH', $('card').querySelector('.bar').offsetHeight + 'px')).observe($('card').querySelector('.bar'));
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape') { if (probePoint) return clearWaterProbe(); if (!$('spekPop').hidden) return showSpek(false); closeDetail(); } if (state.sel && e.key === 'ArrowRight') stepSel(1); if (state.sel && e.key === 'ArrowLeft') stepSel(-1); });
  $('btnCloseProbe').onclick = clearWaterProbe;
  $('tgAir').onchange = (e) => { if (water) water.setVisible(e.target.checked); if (!e.target.checked) clearWaterProbe(); updateWaterStatus(); };
  $('waterMode').onchange = (e) => { clearWaterProbe(); if (water) water.setMode(e.target.value); updateWaterStatus(); };
  $('tgSpeed').onchange = e => { if (water) water.setSpeedColors(e.target.checked); updateWaterStatus(); };
  $('tgFullVelocity').onchange = e => { if (water) water.setFullVelocity(e.target.checked); updateWaterStatus(); if (probeHit) showWaterProbe(probeHit); };
  $('btnWaterMotion').onclick = () => { if (water) water.setMoving(!water.moving); updateWaterStatus(); };
  $('tgEksisting').onchange = (e) => {
    const on = e.target.checked;
    (objsByComp.terrain_eg || []).forEach((m) => (m.visible = on));
    ['terrain', 'pelataran'].forEach((k) => (objsByComp[k] || []).forEach((m) => { if (m.userData.mat !== 'skirt') m.visible = !on; }));
  };
  $('tgRumput').onchange = (e) => {
    rumputOn = e.target.checked;
    (objsByComp.pelataran || []).concat(objsByComp.terrain || []).forEach((m) => {
      if (m.userData.mat === 'skirt' || !m.material.map) return;
      m.material.map = rumputOn ? tex.rumput : tex.tanah; m.material.color.set(rumputOn ? 0xc4cda8 : 0xffffff); m.material.needsUpdate = true;
    });
  };
  const applyClip = () => {
    const on = $('tgPotong').checked; $('slPotong').disabled = !on;
    const s = parseFloat($('slPotong').value); $('lbPotong').textContent = 's ' + (s >= 0 ? '+' : '−') + fmt(Math.abs(s));
    clipPlane.constant = s; state.clip = on ? s : null;
    if (probePoint && on && probePoint.x > s) clearWaterProbe();
    Object.values(objsByComp).flat().forEach((m) => { if (m.material) { m.material.clippingPlanes = on && !m.userData.comp.startsWith('terrain_eg') ? [clipPlane] : []; m.material.needsUpdate = true; } });
  };
  $('tgPotong').onchange = applyClip; $('slPotong').oninput = applyClip;
  window.addEventListener('resize', resize);
}

// ------------------------------------------------------------ render loop (2 viewport dalam 1 kanvas)
function resize() {
  const st = $('stage').getBoundingClientRect();
  renderer.setSize(st.width, st.height, false);
  state.sideW = st.left;
}
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
function stepAnim(a, cam, ctl, now) {
  if (!a) return null;
  const t = Math.min(1, (now - a.t0) / a.dur), k = ease(t);
  cam.position.lerpVectors(a.from.pos, a.to.pos, k); ctl.target.lerpVectors(a.from.target, a.to.target, k);
  return t >= 1 ? null : a;
}
function compassUpdate() {
  // arah utara di model: vektor (E,N) = (0,1) -> lokal s = U·(0,1), n = V·(0,1)
  const m = state.meta.origin_utm; const sN = m.U[1], nN = m.V[1];
  const dir = new THREE.Vector3(sN, 0, nN).normalize();
  const camDir = new THREE.Vector3(); mainCam.getWorldDirection(camDir); camDir.y = 0; camDir.normalize();
  const right = new THREE.Vector3().crossVectors(camDir, new THREE.Vector3(0, 1, 0)).normalize();
  const ang = Math.atan2(dir.dot(right), dir.dot(camDir));
  document.querySelector('#compass .needle').style.transform = `rotate(${ang}rad)`;
}
function frame(now) {
  requestAnimationFrame(frame);
  const st = $('stage').getBoundingClientRect();
  const W = st.width, H = st.height;
  if (renderer.domElement.width !== Math.floor(W * renderer.getPixelRatio())) resize();
  if (water) water.update(now);
  state.manim = stepAnim(state.manim, mainCam, controls, now);
  anim = stepAnim(anim, detailCam, dControls, now);
  controls.update(); dControls.update();
  if (probeMarker && probePoint) probeMarker.scale.setScalar(mainCam.position.distanceTo(probePoint) * .005);
  const mr = $('mainPane').getBoundingClientRect(), dr = $('detailView').getBoundingClientRect();
  renderer.setClearColor(0x000000, 1);
  // utama
  const mx = mr.left - st.left, mw = mr.width, mh = mr.height;
  if (mw > 2) {
    mainCam.aspect = mw / mh; mainCam.updateProjectionMatrix();
    renderer.setViewport(mx, 0, mw, mh); renderer.setScissor(mx, 0, mw, mh);
    renderer.render(mainScene, mainCam);
  }
  // detail
  if (dr.width > 2 && detailGroup) {
    const dx = dr.left - st.left;
    detailCam.aspect = dr.width / dr.height; detailCam.updateProjectionMatrix();
    renderer.setViewport(dx, H - dr.height - (dr.top - st.top), dr.width, dr.height); renderer.setScissor(dx, H - dr.height - (dr.top - st.top), dr.width, dr.height);
    updateDims(detailCam); layoutAnno(detailCam, dr.width, dr.height);
    renderer.render(detailScene, detailCam);
  } else if (labelR) { labelR.setSize(1, 1); }
  compassUpdate();
}

// label tidak saling menumpuk: geser vertikal label yang bertabrakan
function declutter() {
  const els = Array.from($('detailLabels').children).filter((e) => e.style.display !== 'none');
  els.forEach((e) => (e.style.marginTop = '0px'));
  const R = els.map((e) => ({ e, r: e.getBoundingClientRect(), dy: 0 })).sort((a, b) => a.r.top - b.r.top);
  for (let i = 0; i < R.length; i++) {
    for (let j = 0; j < i; j++) {
      const a = R[j], b = R[i];
      const at = a.r.top + a.dy, ab = a.r.bottom + a.dy, bt = b.r.top + b.dy, bb = b.r.bottom + b.dy;
      if (b.r.left < a.r.right + 2 && b.r.right > a.r.left - 2 && bt < ab + 2 && bb > at - 2) b.dy += ab + 2 - bt;
    }
  }
  R.forEach((o) => { if (o.dy) o.e.style.marginTop = o.dy + 'px'; });
}

// ------------------------------------------------------------ mulai
async function main() {
  setupRenderer();
  const data = await loadData();
  state.meta = data.meta; state.comps = data.komponen; state.comps.forEach((c) => (state.byId[c.id] = c));
  tex = makeTextures(); baseMaterials();
  setupMainScene(); setupDetailScene(); buildList(); setupEvents(); resize();
  if (window.innerWidth < 900) HOME.pos.sub(HOME.target).multiplyScalar(1.9).add(HOME.target);
  mainCam.position.copy(HOME.pos); controls.target.copy(HOME.target);
  const gltf = await loadGLB(new GLTFLoader());
  buildModel(gltf);
  $('loading').classList.add('done');
  requestAnimationFrame(frame);
  window.GS3 = { select, closeDetail, goHome, refit, state, objsByComp, mainCam, controls };
  const q = new URLSearchParams(location.search).get('k'); if (q && state.byId[q]) setTimeout(() => select(q), 600);
}
main().catch((e) => { console.error(e); $('loading').innerHTML = '<p style="max-width:420px;text-align:center">Gagal memuat model: ' + e.message + '</p>'; });
