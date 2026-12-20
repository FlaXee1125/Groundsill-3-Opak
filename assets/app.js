// Groundsill GS3 - model 3D interaktif (three.js r160) - revisi R5: DPT tipe C tunggal + kolom Hidrologi/Geotek/Struktur semua komponen
// Koordinat model: x = s (searah aliran, 0 = as mercu), y = elevasi - 24,00, z = n (+ kanan aliran)
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Sky } from 'three/addons/objects/Sky.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
// Both footprints are clipped to the terrain and concrete. Coordinates remain
// x=flow direction, y=elevation-24, z=cross-river distance, in metres.


function createWater(scene, texture, componentMeshes) {
  const surfaces = window.GS3_WATER;
  if (!surfaces) throw new Error('Data permukaan air tidak tersedia.');
  const clock = { value: 0 }, speedColors = { value: 0 }, fullField = { value: 1 }, modes = {}, shaders = [];
  const velocityMeta = surfaces.flow.velocityMeta;
  if (!velocityMeta) throw new Error('Data kecepatan HEC-RAS belum dipetakan.');
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let moving = !reduceMotion, elapsed = 0, last = null;
  for (const mode of ['flow', 'mab', 'q50', 'q100'].filter((m) => surfaces[m])) {
    const data = surfaces[mode], geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(data.positions, 3));
    geo.setAttribute('waterDepth', new THREE.Float32BufferAttribute(data.depths, 1));
    geo.setAttribute('velocityMS', new THREE.Float32BufferAttribute(data.velocities || new Float32Array(data.depths.length), 1));
    geo.setAttribute('velocityFullMS', new THREE.Float32BufferAttribute(data.velocityFull || new Float32Array(data.depths.length), 1));
    geo.setAttribute('velocityValid', new THREE.Float32BufferAttribute(data.velocityValid || new Float32Array(data.depths.length), 1));
    const uv = data.positions.flatMap((_, i) => i % 3 === 0 ? [data.positions[i] / 12, data.positions[i + 2] / 12] : []);
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.computeVertexNormals(); geo.computeBoundingSphere();
    const normal = texture.clone(); normal.needsUpdate = true; normal.repeat.set(2, 2);
    const mat = new THREE.MeshStandardMaterial({ color: 0x195967, roughness: .18,
      metalness: .06, transparent: true, opacity: .84, depthWrite: false,
      side: THREE.DoubleSide, normalMap: normal, normalScale: new THREE.Vector2(.18, .24) });
    mat.onBeforeCompile = shader => {
      shader.uniforms.flowTime = clock;
      shader.uniforms.speedColors = speedColors;
      shader.uniforms.velocityMax = { value: velocityMeta.legendMaximum };
      shader.uniforms.fullField = fullField;
      shader.uniforms.flowMode = { value: mode === 'flow' ? 1 : .25 };
      shader.vertexShader = `uniform float flowTime; uniform float fullField; attribute float waterDepth;
        attribute float velocityMS; attribute float velocityFullMS; attribute float velocityValid;
        varying float vVelocityMS; varying float vVelocityValid;
        varying vec3 vWater; varying float vDepth;\n` + shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `
        #include <begin_vertex>
        vWater = position; vDepth = waterDepth;
        vVelocityMS = mix(velocityMS, velocityFullMS, fullField);
        vVelocityValid = mix(velocityValid, 1.0, fullField);
        float amplitude = min(0.028, max(0.0, waterDepth - 0.015) * 0.12);
        transformed.y += amplitude * (sin(position.x * 1.6 - flowTime * 2.3 + position.z * .5)
          + .45 * sin(position.z * 3.1 + position.x * .6 - flowTime * 1.2));
      `);
      shader.fragmentShader = `uniform float flowTime; uniform float flowMode; uniform float speedColors; uniform float velocityMax;
        varying float vVelocityMS; varying float vVelocityValid;
        varying vec3 vWater; varying float vDepth;
        float hashWater(vec2 p) { return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
        float noiseWater(vec2 p) {
          vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
          return mix(mix(hashWater(i),hashWater(i+vec2(1.,0.)),f.x),mix(hashWater(i+vec2(0.,1.)),hashWater(i+vec2(1.,1.)),f.x),f.y);
        }\n` + shader.fragmentShader;
      shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `
        #include <color_fragment>
        float x = vWater.x; float z = vWater.z;
        float streak = pow(max(0.0, sin(z * 5.8 + sin(z * 1.7) * 2.0 + sin(x * .4 - flowTime) * .5)), 14.0);
        float travel = smoothstep(.55, .98, sin(x * 1.9 - flowTime * 4.0 + sin(z * 3.1) * 2.0));
        float drop = exp(-pow((x - 7.0) / 2.4, 2.0)) + .5 * exp(-pow((x - 40.5) / 2.5, 2.0));
        float river = 1.0 - smoothstep(31.0, 32.4, abs(z));
        vec2 current = vec2(x * 1.7 - flowTime * 2.8, z * 2.5 + sin(x - flowTime) * .15);
        float bubbles = noiseWater(current) * .65 + noiseWater(current * 3.7) * .35;
        float churn = smoothstep(.38, .72, bubbles);
        float wash = exp(-pow((x - 10.0) / 4.0, 2.0));
        float foam = clamp((streak * travel * .10 + (drop * .88 + wash * .24) * churn) * river * flowMode, 0.0, .85);
        float shallow = 1.0 - smoothstep(.05, 1.8, vDepth);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.17, .46, .46), shallow * .18);
        // Actual reconstructed HEC-RAS cell velocities, with source timestep
        // shown in the legend. Grey denotes missing or dry source cells.
        float speed = clamp((vVelocityMS / max(vVelocityValid, .00001)) / velocityMax,0.0,1.0);
        vec3 speedTint;
        if(speed < .25) speedTint = mix(vec3(.035,.17,.75),vec3(.02,.70,.93),speed*4.0);
        else if(speed < .50) speedTint = mix(vec3(.02,.70,.93),vec3(.12,.78,.30),(speed-.25)*4.0);
        else if(speed < .75) speedTint = mix(vec3(.12,.78,.30),vec3(1.0,.80,.03),(speed-.50)*4.0);
        else speedTint = mix(vec3(1.0,.80,.03),vec3(.94,.06,.025),(speed-.75)*4.0);
        speedTint = mix(vec3(.43,.47,.49),speedTint,step(.5,vVelocityValid));
        diffuseColor.rgb = mix(diffuseColor.rgb,speedTint,speedColors * step(.5,flowMode) * .96);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.88, .97, 1.0), foam);
        diffuseColor.a *= smoothstep(0.0, .08, vDepth);
      `);
      // Technical overlay retains legible colours under strong sunlight and
      // reflections, like a 2D results map.
      shader.fragmentShader = shader.fragmentShader.replace('#include <colorspace_fragment>', `
        #include <colorspace_fragment>
        float technicalOverlay = speedColors * step(.5, flowMode);
        vec3 technicalTint = mix(speedTint, vec3(.93,.98,1.0), foam * .13);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, technicalTint, technicalOverlay * .94);
        gl_FragColor.a = mix(gl_FragColor.a, .94, technicalOverlay);
      `);
      shaders.push(shader);
    };
    mat.customProgramCacheKey = () => 'gs3-flow-ms-v2-' + mode;
    const mesh = new THREE.Mesh(geo, mat); mesh.name = 'air_' + mode;
    mesh.userData = { comp: 'air', mat: 'air', mode }; mesh.renderOrder = 3;
    mesh.receiveShadow = true; mesh.visible = mode === 'flow'; scene.add(mesh);
    componentMeshes.push(mesh); modes[mode] = mesh;
  }
  // Ballistic spray at the main-dam/apron impact. Each particle has a fixed
  // seed; its path is integrated in the vertex shader, so pausing freezes it.
  const count = 1800, positions = [], seeds = [];
  let randomState = 30417;
  const random = () => ((randomState = (1664525 * randomState + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < count; i++) {
    positions.push(6.55 + random() * .65, .44, (random() * 2 - 1) * 31.8);
    seeds.push(random(), random(), random(), random());
  }
  const sprayGeo = new THREE.BufferGeometry();
  sprayGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  sprayGeo.setAttribute('spraySeed', new THREE.Float32BufferAttribute(seeds, 4));
  const sprayMat = new THREE.ShaderMaterial({
    uniforms: { flowTime: clock, pixelRatio: { value: Math.min(devicePixelRatio, 2) } },
    transparent: true, depthWrite: false, clipping: true,
    vertexShader: `uniform float flowTime; uniform float pixelRatio;
      attribute vec4 spraySeed; varying float vAlpha;
      #include <clipping_planes_pars_vertex>
      void main() {
        float age = fract(flowTime * (.65 + spraySeed.y * .35) + spraySeed.x);
        float t = age * .78;
        vec3 p = position;
        p.x += (1.0 + spraySeed.y * 3.2) * t;
        p.y += (2.0 + spraySeed.z * 3.1) * t - 4.905 * t * t;
        p.z += (spraySeed.w - .5) * t * 1.2;
        vAlpha = smoothstep(.0,.12,age) * (1.0 - smoothstep(.62,1.0,age));
        if (p.y < .43) vAlpha = 0.0;
        vec4 mvPosition = modelViewMatrix * vec4(p,1.0);
        gl_Position = projectionMatrix * mvPosition;
        gl_PointSize = clamp((65.0 + spraySeed.z * 70.0) * pixelRatio / max(1.0,-mvPosition.z), 1.0, 5.0);
        #include <clipping_planes_vertex>
      }`,
    fragmentShader: `varying float vAlpha;
      #include <clipping_planes_pars_fragment>
      void main() {
        #include <clipping_planes_fragment>
        vec2 p = gl_PointCoord - .5;
        float alpha = (1.0 - smoothstep(.13,.5,length(p))) * vAlpha * .8;
        if(alpha < .015) discard;
        gl_FragColor = vec4(.78,.94,.98,alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const spray = new THREE.Points(sprayGeo, sprayMat);
  spray.name = 'percikan_mercu_apron'; spray.userData = { comp: 'air', mat: 'air' };
  spray.frustumCulled = false; spray.renderOrder = 5; scene.add(spray); componentMeshes.push(spray);
  let mode = 'flow', visible = true;
  function updateVisibility() {
    for (const [name, mesh] of Object.entries(modes)) mesh.visible = visible && name === mode;
    spray.visible = visible && mode === 'flow';
  }
  return {
    get mode() { return mode; }, get moving() { return moving; },
    get velocityMeta() { return velocityMeta; },
    get fullVelocity() { return fullField.value > .5; },
    get pickMeshes() { return Object.values(modes).filter(mesh => mesh.visible); },
    sampleVelocity(hit) {
      if (!hit || !hit.face || !Object.values(modes).includes(hit.object)) return null;
      const local = hit.object.worldToLocal(hit.point.clone());
      const coordinates = { x: local.x, y: local.y, z: local.z };
      if (hit.object !== modes.flow) return { status: 'unavailable', ...coordinates };
      const attrs = hit.object.geometry.attributes;
      const estimated = fullField.value > .5;
      const field = estimated ? attrs.velocityFullMS.array : attrs.velocityMS.array;
      const values = sampleVelocityTriangle(attrs.position.array, field,
        estimated ? null : attrs.velocityValid.array, [hit.face.a, hit.face.b, hit.face.c], local);
      return { ...values, ...coordinates, source: velocityMeta, estimated };
    },
    setMode(value) { if (!modes[value]) return; mode = value; updateVisibility(); },
    setVisible(value) { visible = value; updateVisibility(); },
    setMoving(value) { moving = value; },
    setSpeedColors(value) { speedColors.value = value ? 1 : 0; },
    setFullVelocity(value) { fullField.value = value ? 1 : 0; },
    update(now) {
      if (last !== null && moving && visible) elapsed += Math.min(.06, (now - last) / 1000);
      last = now; clock.value = elapsed;
      for (const mesh of Object.values(modes)) {
        mesh.material.normalMap.offset.set(-elapsed * .035, elapsed * .006);
      }
    }
  };
}

// Match the barycentric interpolation of the coloured water mesh. Missing
// source vertices are masked, never interpreted as a measured zero velocity.
function sampleVelocityTriangle(positions, velocities, validity, face, point) {
  const [ia, ib, ic] = face;
  const a = positions.slice(ia * 3, ia * 3 + 3);
  const b = positions.slice(ib * 3, ib * 3 + 3);
  const c = positions.slice(ic * 3, ic * 3 + 3);
  const ab = b.map((v, i) => v - a[i]), ac = c.map((v, i) => v - a[i]);
  const ap = [point.x - a[0], point.y - a[1], point.z - a[2]];
  const dot = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  const d00 = dot(ab, ab), d01 = dot(ab, ac), d11 = dot(ac, ac);
  const denominator = d00 * d11 - d01 * d01;
  if (Math.abs(denominator) < 1e-12) return { status: 'no-data' };
  const wb = (d11 * dot(ap, ab) - d01 * dot(ap, ac)) / denominator;
  const wc = (d00 * dot(ap, ac) - d01 * dot(ap, ab)) / denominator;
  const weights = [1 - wb - wc, wb, wc];
  const coverage = validity ? weights.reduce((sum, w, i) => sum + w * validity[face[i]], 0) : 1;
  if (coverage < .5) return { status: 'no-data' };
  const value = weights.reduce((sum, w, i) => sum + w * velocities[face[i]], 0) / coverage;
  return Number.isFinite(value) && value >= 0 ? { status: 'ok', value } : { status: 'no-data' };
}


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
  if (window.GS3_GLB_B64) {
    const bin = Uint8Array.from(atob(window.GS3_GLB_B64), c => c.charCodeAt(0));
    return await new Promise((resolve, reject) => loader.parse(bin.buffer, '', resolve, reject));
  }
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
  const isMab = water.mode !== 'flow';
  $('waterStatus').textContent = ({ mab: 'Q25 (MAB rencana stabilitas): hulu +29,69 m · hilir +27,68 m', q50: 'Q50: hulu +31,10 m · hilir ±+29,09 m (0,10 m di bawah puncak DPT +31,20)', q100: 'Q100: muka air rata +31,97 m di seluruh area (0,77 m di atas puncak DPT +31,20, meluap ke pelataran)' })[water.mode] || 'Skenario Q andalan 50% Oyo-Opak';
  $('waterNote').textContent = water.mode === 'q50' || water.mode === 'q100' ? (water.mode === 'q100' ? 'Plot saja (tidak dipakai uji stabilitas). Meluap: muka air dianggap rata di hulu dan hilir.' : 'Plot saja (tidak dipakai uji stabilitas). Profil memanjang mengikuti Q25, hilir diasumsikan turun 2,01 m seperti Q25.') : 'Gerak dan profil aliran: ilustrasi visual';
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
const HALF = new Set(['sayap', 'kaki', 'koperan_hulu', 'dpt', 'jalan_pagar']);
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
  r5OnSelect(c);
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
  if (on && R5.tab) r5Hide();
}
function closeDetail() {
  showSpek(false); r5Hide();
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
  $('probeValue').textContent = sample.status === 'ok' ? fmt(sample.value, 2) + ' m/s' : '-';
  $('probeCoordinates').textContent = 's ' + fmt(sample.x) + ' m · n ' + fmt(sample.z) + ' m';
  $('probeMessage').textContent = sample.status === 'ok'
    ? sample.estimated ? 'Estimasi kecepatan pada pola aliran penuh.' : 'Kecepatan pada titik peta hasil 2D tersimpan.'
    : sample.status === 'unavailable' ? 'Data kecepatan untuk mode MAB ini belum tersedia.'
    : 'Tidak ada data kecepatan basah 2D pada titik ini.';
  $('probeSource').textContent = sample.source
    ? 'Acuan HEC-RAS: MA hulu +' + fmt(sample.source.hw) + ' m (+' + fmt(sample.source.head) + ' m di atas mercu).'
    : 'Pilih Q andalan 50% Oyo-Opak untuk membaca lapisan kecepatan.';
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
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape') { if (probePoint) return clearWaterProbe(); if (!$('r5Pop').hidden) return r5Hide(); if (!$('spekPop').hidden) return showSpek(false); closeDetail(); } if (state.sel && e.key === 'ArrowRight') stepSel(1); if (state.sel && e.key === 'ArrowLeft') stepSel(-1); });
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
    const s = parseFloat($('slPotong').value); $('lbPotong').textContent = 's ' + (s >= 0 ? '+' : '-') + fmt(Math.abs(s));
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


// ------------------------------------------------------------ R5: kolom Hidrologi / Geotek / Struktur / Mankon
// Data: window.GS3_R5 (data/r5.js). Semua gaya geotek per 1 m panjang dinding (tegak lurus bidang gambar).
const R5 = { tab: null, kasus: 'K4', zona: 'riprap', comp: null, kg: {}, part: {} };
const TABS = [['hid', 'Hidrologi'], ['geo', 'Geotek'], ['str', 'Struktur']];
const f1 = (v) => (v == null || v === '' ? '–' : (typeof v === 'number' ? v.toFixed(1).replace('.', ',') : v));
const f2 = (v) => (v == null ? '–' : v.toFixed(2).replace('.', ','));
function r5Data(id) { return ((window.GS3_R5 || {}).komp || {})[id] || null; }
function r5OnSelect(c) {
  R5.comp = c.id;
  document.querySelectorAll('#r5Tabs button').forEach((b) => b.classList.toggle('has', !!(r5Data(c.id) || {})[b.dataset.tab] || b.dataset.tab === 'hid'));
  if (R5.tab) r5Show(R5.tab); else r5Hide();
}
function r5Hide() { R5.tab = null; $('r5Pop').hidden = true; document.querySelectorAll('#r5Tabs button').forEach((b) => b.classList.remove('on')); }
function r5Show(tab) {
  if (!state.sel) return;
  R5.tab = tab; showSpek(false);
  document.querySelectorAll('#r5Tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
  const c = state.byId[state.sel], d = r5Data(c.id) || {};
  const head = `<div class="r5h"><b>${TABS.find((t) => t[0] === tab)[1]}</b> · ${c.nama}<button class="icon r5x" title="Tutup">✕</button></div>`;
  let body = '';
  if (tab === 'hid') body = r5Hid(c, d);
  else if (tab === 'geo') body = d.geo ? (d.geo.parts ? r5Parts(d.geo.parts, c.id, (g, k) => r5GeoG(g, k)) : d.geo.zona ? r5Geo(d.geo) : r5GeoG(d.geo, c.id)) : r5Empty(d.geoNote || 'Tidak ada perhitungan stabilitas untuk komponen ini.');
  else if (tab === 'str') body = d.str ? (d.str.parts ? r5Parts(d.str.parts, c.id, (g) => r5Str(g)) : r5Str(d.str)) : r5Empty(d.strNote || 'Tidak ada desain tulangan untuk komponen ini.');
  const P = $('r5Pop'); P.innerHTML = head + `<div class="r5b">${body}</div>`; P.hidden = false;
  P.querySelector('.r5x').onclick = r5Hide;
  P.querySelectorAll('[data-kasus]').forEach((b) => (b.onclick = () => { R5.kasus = b.dataset.kasus; r5Show('geo'); }));
  P.querySelectorAll('[data-part]').forEach((b) => (b.onclick = () => { R5.part[c.id] = b.dataset.part; r5Show(R5.tab); }));
  P.querySelectorAll('[data-kg]').forEach((b) => (b.onclick = () => { R5.kg[b.dataset.kgid] = b.dataset.kg; r5Show('geo'); }));
  P.querySelectorAll('[data-zona]').forEach((b) => (b.onclick = () => { R5.zona = b.dataset.zona; r5Show(R5.tab); }));
}
function r5Empty(t) { return `<p class="r5muted">${t}</p>`; }
function r5Hid(c, d) {
  if (d.geo && d.geo.parts) d = { geo: d.geo.parts.reduce((o, p) => ({ cases: Object.assign(o.cases, p.g.cases || {}) }), { cases: {} }) };
  const H = (window.GS3_R5 || {}).hidrologi || { skenario: [] };
  const rows = H.skenario.map((s) => `<tr><td>${s.nama}</td><td>${f1(s.Q)}</td><td>${s.hulu || '–'}</td><td>${s.hilir || '–'}</td><td>${s.v || '–'}</td><td class="r5muted">${s.ket || ''}</td></tr>`).join('');
  const K = d.geo && d.geo.cases ? Object.entries(d.geo.cases).map(([k, v]) => `<tr><td>${v.nama}</td><td colspan="3">${v.air || '–'}</td></tr>`).join('') : d.geo && d.geo.zona ? Object.entries(d.geo.zona[R5.zona].cases).map(([k, v]) => `<tr><td>${k} ${v.nama}</td><td>+${f2(v.zw)}</td><td>+${f2(v.zf)}</td><td>${v.kh ? 'kh ' + v.kh.toFixed(3).replace('.', ',') : '–'}</td></tr>`).join('') : '';
  return `<p class="r5muted">Muka air per skenario debit. Kolom kosong (–) disiapkan untuk diisi dari hasil pemodelan berikutnya.</p>
  <table class="r5t"><tr><th>Skenario</th><th>Q (m³/s)</th><th>MA hulu</th><th>MA hilir</th><th>v maks (m/s)</th><th>Keterangan</th></tr>${rows}</table>
  ${K ? `<h4>Muka air yang dipakai pada perhitungan geotek — ${c.nama}</h4><table class="r5t"><tr><th>Kasus</th><th colspan="3">${d.geo.zona ? 'Air di belakang · Air di depan · Gempa' : 'Muka air / beban'}</th></tr>${K}</table>` : ''}`;
}
// ---- Geotek: diagram gaya masuk (aksi) & keluar (reaksi) per 1 m
function r5Geo(g) {
  const Z = g.zona[R5.zona], C = Z.cases[R5.kasus];
  const zb = (z) => `<button data-zona="${z}" class="${R5.zona === z ? 'on' : ''}">${g.zonaNama[z]}</button>`;
  const kb = Object.entries(Z.cases).map(([k, v]) => `<button data-kasus="${k}" class="${R5.kasus === k ? 'on' : ''}" title="${v.nama}">${k}</button>`).join('');
  const ok = (v, lim) => `<b class="${v >= lim ? 'ok' : 'no'}">${f2(v)}</b>`;
  const fsb = R5.kasus === 'K4' || R5.kasus === 'K5' ? 2 : 3;
  const fso = R5.kasus === 'K4' || R5.kasus === 'K5' ? 1.5 : 2.0;   // SNI 8460:2017: guling 2,0 statis, 1,5 gempa / MAT tinggi
  const sum = `<div class="r5sf"><span>SF guling ${ok(C.FSo, fso)}</span><span>SF geser ${ok(C.FSs, 1.5)}</span><span>SF daya dukung ${ok(C.FSb, fsb)}</span></div>`;
  const rows = r5Forces(C).map((f) => `<tr class="${f.k}"><td>${f.n}</td><td>${f.k === 'reaksi' ? 'keluar (reaksi)' : f.k === 'berat' ? 'berat' : 'masuk (aksi)'}</td><td>${f.t === 'V' ? (f.d[1] < 0 ? '↓' : '↑') : (f.d[0] < 0 ? '← ke sungai' : '→ ke tebing')}</td><td>${f1(f.F)}</td><td>${f2(f.x - Z.xO)}</td><td>${f2(f.z)}</td></tr>`).join('');
  return `<div class="r5row"><div class="r5seg">${zb('apron')}${zb('riprap')}</div><div class="r5seg">${kb}</div><span class="r5muted">${C.nama} · zw +${f2(C.zw)} · zf +${f2(C.zf)}${C.kh ? ' · kh ' + C.kh.toFixed(3).replace('.', ',') : ''}</span></div>
  ${sum}<div class="r5svg">${r5Svg(Z, C)}</div>
  <p class="r5muted">Semua gaya per <b>1 m panjang dinding</b> (tegak lurus bidang gambar), satuan kN/m. Lengan x diukur dari ujung kaki (titik guling), z = elevasi. Panah merah = gaya masuk (aksi tanah, air, gempa); hijau = gaya keluar (reaksi tanah dasar, gesekan, pasif); abu-abu = berat sendiri & tanah di atas tumit.</p>
  <table class="r5t"><tr><th>Gaya</th><th>Jenis</th><th>Arah</th><th>Besar (kN/m)</th><th>x dari kaki (m)</th><th>z (m)</th></tr>${rows}
  <tr class="tot"><td>Σ V (berat) / gaya angkat / V' = N'</td><td colspan="5">${f1(C.V)} / ${f1(C.U)} / ${f1(C.Vn)} kN</td></tr>
  <tr class="tot"><td>Σ H bersih (aksi − air depan)</td><td colspan="5">${f1(C.H)} kN → tahanan = V'·0,50 + pasif = ${f1(C.Vn * 0.5 + (C.F.find((f) => f.n.startsWith('Tahanan pasif')) || { F: 0 }).F)} kN</td></tr>
  <tr class="tot"><td>Σ M penahan / Σ M guling (thd ujung kaki)</td><td colspan="5">${f1(C.MR)} / ${f1(C.MO)} kNm</td></tr></table>
`;
}
function r5Forces(C) {
  // inersia digabung per kelompok agar diagram terbaca
  const out = []; let ib = null, it = null;
  C.F.forEach((f) => {
    if (f.n.startsWith('Inersia')) {
      const beton = /telapak|stem|kunci|apron di atas/.test(f.n);
      const k = beton ? 'b' : 't'; const cur = k === 'b' ? ib : it;
      const nn = cur ? { ...cur, F: cur.F + f.F, z: (cur.z * cur.F + f.z * f.F) / (cur.F + f.F), x: (cur.x * cur.F + f.x * f.F) / (cur.F + f.F) } : { ...f, n: beton ? 'Inersia gempa beton (kh·W)' : 'Inersia gempa tanah & air di atas tumit (kh·W)' };
      if (k === 'b') ib = nn; else it = nn;
    } else out.push(f);
  });
  if (ib) out.push(ib); if (it) out.push(it);
  return out;
}
// Penempatan label gaya: tidak boleh menabrak garis panah maupun label lain; garis struktur / muka air dihindari bila bisa
function r5Place(arrows, W, H, segs) {
  const A = arrows.map((a) => [a.x1, a.y1, a.x2, a.y2]), S = segs || [];
  const cross = ([x1, y1, x2, y2], b) => {
    const n = Math.max(2, Math.ceil(Math.hypot(x2 - x1, y2 - y1) / 3));
    for (let i = 0; i <= n; i++) { const x = x1 + (x2 - x1) * i / n, y = y1 + (y2 - y1) * i / n; if (x > b[0] - 3 && x < b[1] + 3 && y > b[2] - 3 && y < b[3] + 3) return true; }
    return false;
  };
  const placed = []; let out = '';
  const box = (x, y, an, w) => [an === 'start' ? x : an === 'end' ? x - w : x - w / 2, an === 'start' ? x + w : an === 'end' ? x : x + w / 2, y - 9, y + 3];
  const cost = (b) => {
    if (b[0] < 2 || b[1] > W - 2 || b[2] < 2 || b[3] > H - 2) return 1e6;
    const hard = A.filter((a) => cross(a, b)).length + placed.filter((q) => b[0] < q[1] + 3 && b[1] > q[0] - 3 && b[2] < q[3] + 2 && b[3] > q[2] - 2).length;
    if (hard) return 1e4 * hard;
    return S.filter((sg) => cross(sg, b)).length * 4;
  };
  const ord = arrows.filter((a) => a.dir === 'left' || a.dir === 'right').concat(arrows.filter((a) => a.dir === 'up' || a.dir === 'down'));
  ord.forEach((a) => {
    const w = a.txt.length * 5.7, g = 6, { x1, y1 } = a;
    const base = a.dir === 'down' ? [[x1, y1 - g, 'middle'], [x1 + g, y1 + 9, 'start'], [x1 - g, y1 + 9, 'end'], [x1 + g, y1 - 2, 'start'], [x1 - g, y1 - 2, 'end']]
      : a.dir === 'up' ? [[x1, y1 + g + 10, 'middle'], [x1 + g, y1 - 3, 'start'], [x1 - g, y1 - 3, 'end'], [x1 + g, y1 + 12, 'start'], [x1 - g, y1 + 12, 'end']]
      : a.dir === 'left' ? [[x1 + g, y1 + 4, 'start'], [x1, y1 - g, 'middle'], [x1, y1 + g + 10, 'middle'], [a.x2 - g, y1 - g, 'end']]
      : [[x1 - g, y1 + 4, 'end'], [x1, y1 - g, 'middle'], [x1, y1 + g + 10, 'middle'], [a.x2 + g, y1 - g, 'start']];
    let best = null;
    for (let k = 0; k < 25; k++) {
      const dy = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 12;
      base.forEach(([x, y, an], ci) => {
        const b = box(x, y + dy, an, w), c = cost(b) + Math.ceil(k / 2) * 1.5 + ci * 0.6;
        if (!best || c < best[4]) best = [x, y + dy, an, b, c];
      });
    }
    if (best[4] >= 1e6) { const [x, y, an] = base[0], b0 = box(x, y, an, w); const xx = x + Math.max(0, 2 - b0[0]) - Math.max(0, b0[1] - (W - 2)), yy = Math.min(Math.max(y, 12), H - 4); best = [xx, yy, an, box(xx, yy, an, w)]; }
    placed.push(best[3]);
    out += `<text x="${best[0].toFixed(1)}" y="${best[1].toFixed(1)}" font-size="10.5" fill="${a.col}" text-anchor="${best[2]}" paint-order="stroke" stroke="#f4efe2" stroke-width="3">${a.txt}</text>`;
  });
  return out;
}
function r5Svg(Z, C) {
  const X0 = Z.xO - 3.2, X1 = Z.xV + 2.2, Zt = 33.4, Zb = Z.zB - 4.6, k = 34;   // px per m
  const W = (X1 - X0) * k, H = (Zt - Zb) * k;
  const px = (x) => ((x - X0) * k).toFixed(1), pz = (z) => ((Zt - z) * k).toFixed(1);
  const poly = Z.prof.map(([x, z]) => `${px(x)},${pz(z)}`).join(' ');
  const xf24 = -1.1 + (24 - 22.5) * 1.1 / 9.1;
  let s = `<svg viewBox="0 0 ${W.toFixed(0)} ${H.toFixed(0)}" width="100%" style="max-height:62vh" font-family="Inter,system-ui,sans-serif">
  <defs><marker id="ar" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="context-stroke"/></marker>
  <pattern id="hs" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="6" stroke="#8b949b" stroke-width="1"/></pattern></defs>
  <rect x="0" y="0" width="${W}" height="${H}" fill="#f4efe2"/>
  <polygon points="${px(X0)},${pz(Z.zB)} ${px(X1)},${pz(Z.zB)} ${px(X1)},${pz(Zb)} ${px(X0)},${pz(Zb)}" fill="#e3c08f"/>
  <polygon points="${px(0.4)},${pz(Math.max(...Z.prof.map((p) => p[1])))} ${px(X1)},${pz(Math.max(...Z.prof.map((p) => p[1])))} ${px(X1)},${pz(Z.zB)} ${px(0.4)},${pz(Z.zB)}" fill="#efe0b0"/>
  <polygon points="${px(X0)},${pz(24)} ${px(xf24)},${pz(24)} ${px(-1.1)},${pz(22.5)} ${px(-1.1)},${pz(Z.zB)} ${px(X0)},${pz(Z.zB)}" fill="#f3dca0"/>`;
  if (R5.zona === 'apron') s += `<polygon points="${px(X0)},${pz(24)} ${px(xf24)},${pz(24)} ${px(-1.1)},${pz(22.5)} ${px(X0)},${pz(22.5)}" fill="#9fb6c9" stroke="#1b2a35" stroke-width=".8"/><text x="${px(X0 + 0.2)}" y="${pz(23.1)}" font-size="11" fill="#1b2a35">apron 1,50</text>`;
  else s += `<polygon points="${px(X0)},${pz(24)} ${px(xf24)},${pz(24)} ${px(-1.1)},${pz(22.5)} ${px(X0)},${pz(22.5)}" fill="#c9ccce" stroke="#1b2a35" stroke-width=".6" stroke-dasharray="3 2"/><text x="${px(X0 + 0.2)}" y="${pz(23.1)}" font-size="11" fill="#1b2a35">riprap</text>`;
  // muka air
  const wl = (z, a, b, col, t) => `<line x1="${px(a)}" y1="${pz(z)}" x2="${px(b)}" y2="${pz(z)}" stroke="${col}" stroke-width="1.4" stroke-dasharray="6 3"/><text x="${px(b) - 4}" y="${pz(z) - 4}" font-size="11" fill="${col}" text-anchor="end">${t}</text>`;
  s += wl(C.zw, 0.5, X1, '#1d5fa8', '▽ zw +' + f2(C.zw));
  if (C.zf > Z.zB) s += wl(C.zf, X0, -1.2, '#1d5fa8', '▽ zf +' + f2(C.zf));
  s += `<polygon points="${poly}" fill="#c9ccce" stroke="#1b2a35" stroke-width="1.6"/><polygon points="${poly}" fill="url(#hs)" opacity=".55"/>`;
  // punggung virtual
  s += `<line x1="${px(Z.xV)}" y1="${pz(Math.max(...Z.prof.map((p) => p[1])))}" x2="${px(Z.xV)}" y2="${pz(Z.zB)}" stroke="#7a1f1f" stroke-width="1" stroke-dasharray="4 3"/><text x="${px(Z.xV) - 4}" y="${pz(31.2)}" font-size="10.5" fill="#7a1f1f" text-anchor="end">punggung virtual</text>`;
  // tegangan kontak & gaya angkat di bawah dasar
  const qs = 1.9 / Math.max(C.qmax, 1);
  s += `<polygon points="${px(Z.xO)},${pz(Z.zB)} ${px(Z.xV)},${pz(Z.zB)} ${px(Z.xV)},${pz(Z.zB - C.qmin * qs)} ${px(Z.xO)},${pz(Z.zB - C.qmax * qs)}" fill="rgba(46,139,87,.22)" stroke="#2e8b57" stroke-width="1"/>
  <text x="${px(Z.xO) + 3}" y="${pz(Z.zB - C.qmax * qs) - 3}" font-size="10.5" fill="#1e6b3f">q maks ${f1(C.qmax)} kPa</text>
  <text x="${px(Z.xV) - 3}" y="${pz(Z.zB - C.qmin * qs) - 3}" font-size="10.5" fill="#1e6b3f" text-anchor="end">q min ${f1(C.qmin)} kPa</text>`;
  const fs = r5Forces(C); const Fmax = Math.max(...fs.map((f) => f.F)); const sc = (F) => 0.45 + 1.9 * Math.sqrt(F / Fmax);
  const col = { aksi: '#c0392b', reaksi: '#2e8b57', berat: '#4b5560' };
  const arrows = [];
  fs.forEach((f) => {
    const L_ = sc(f.F); let x2 = f.x, z2 = f.z, x1 = f.x - f.d[0] * L_, z1 = f.z - f.d[1] * L_;
    if (f.t === 'V' && f.d[1] > 0) { x1 = f.x; z1 = f.z - 0.0 - L_ - (f.n.startsWith('Reaksi') ? 2.0 : 0); x2 = f.x; z2 = f.z - (f.n.startsWith('Reaksi') ? 2.0 : 0); }
    if (f.n.startsWith('Gesekan')) { z1 = z2 = f.z - 0.35; }
    s += `<line x1="${px(x1)}" y1="${pz(z1)}" x2="${px(x2)}" y2="${pz(z2)}" stroke="${col[f.k]}" stroke-width="${f.k === 'berat' ? 2 : 2.6}" marker-end="url(#ar)"/>`;
    const dir = f.t === 'H' || f.n.startsWith('Gesekan') ? (x2 < x1 ? 'left' : 'right') : (z2 < z1 ? 'down' : 'up');
    arrows.push({ x1: +px(x1), y1: +pz(z1), x2: +px(x2), y2: +pz(z2), dir, col: col[f.k], txt: `${f.n.replace(/ \(.*\)$/, '').replace('Berat ', 'W ')} ${f1(f.F)}` });
  });
  const edges = Z.prof.map((q, i) => { const r = Z.prof[(i + 1) % Z.prof.length]; return [+px(q[0]), +pz(q[1]), +px(r[0]), +pz(r[1])]; });
  s += r5Place(arrows, W, H, [[+px(0.5), +pz(C.zw), W, +pz(C.zw)]].concat(edges));
  // titik guling & skala 1 m
  s += `<circle cx="${px(Z.xO)}" cy="${pz(Z.zB)}" r="4" fill="#7a1f1f"/><text x="${px(Z.xO) - 6}" y="${pz(Z.zB) + 14}" font-size="10.5" fill="#7a1f1f" text-anchor="end">titik guling</text>
  <line x1="${px(X0 + 0.3)}" y1="${pz(Zb + 0.5)}" x2="${px(X0 + 1.3)}" y2="${pz(Zb + 0.5)}" stroke="#1b2a35" stroke-width="2"/><text x="${px(X0 + 0.8)}" y="${pz(Zb + 0.5) - 5}" font-size="10" text-anchor="middle">1 m</text>
  <text x="${W - 6}" y="${H - 8}" font-size="10.5" text-anchor="end" fill="#1b2a35">potongan tipikal · lebar tinjauan 1 m tegak lurus gambar</text></svg>`;
  return s;
}
// ---- Struktur: gambar tulangan + tabel desain
function r5Str(st) {
  const [X0, X1, Zb, Zt] = st.view || [-3.6, 8.6, 17.2, 32.4];
  const k = st.view ? 760 / (X1 - X0) : 30, W = (X1 - X0) * k, H = (Zt - Zb) * k;
  const px = (x) => ((x - X0) * k).toFixed(1), pz = (z) => ((Zt - z) * k).toFixed(1);
  let s = `<svg viewBox="0 0 ${W} ${H}" width="100%" style="max-height:60vh" font-family="Inter,system-ui,sans-serif"><rect width="${W}" height="${H}" fill="#f7f4ec"/>
  ${(st.polys || [{ p: st.prof }]).map((q) => `<polygon points="${q.p.map(([x, z]) => `${px(x)},${pz(z)}`).join(' ')}" fill="${q.f || '#dcdedf'}" stroke="#1b2a35" stroke-width="1.6"/>`).join('')}`;
  const near = (P, x, z) => { let best = null, bd = 1e9;
    for (let i = 0; i + 1 < P.length || (P.length === 1 && i === 0); i++) {
      const [ax, az] = P[i], [bx, bz] = P[Math.min(i + 1, P.length - 1)]; const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz;
      const t = L2 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2)) : 0; const qx = ax + t * dx, qz = az + t * dz, d = (qx - x) ** 2 + (qz - z) ** 2;
      if (d < bd) { bd = d; best = [qx, qz]; } }
    return best; };
  const lead = (P, l, col) => { const q = near(P, l[0], l[1]); if (!q) return '';
    return `<line x1="${px(l[0])}" y1="${(Number(pz(l[1])) - 4).toFixed(1)}" x2="${px(q[0])}" y2="${pz(q[1])}" stroke="${col}" stroke-width="0.8" opacity=".8"/><circle cx="${px(q[0])}" cy="${pz(q[1])}" r="2" fill="${col}"/>`; };
  const labs = [];
  st.bars.forEach((b) => {
    s += `<polyline points="${b.p.map(([x, z]) => `${px(x)},${pz(z)}`).join(' ')}" fill="none" stroke="${b.c || '#b22222'}" stroke-width="${b.w || 2.4}" stroke-linejoin="round" stroke-linecap="round" ${b.dash ? 'stroke-dasharray="5 3"' : ''}/>`;
    if (b.t) labs.push(lead(b.p, b.l, '#7a1f1f') + `<text x="${px(b.l[0])}" y="${pz(b.l[1])}" font-size="11.5" fill="#7a1f1f" paint-order="stroke" stroke="#f7f4ec" stroke-width="3.5" text-anchor="${b.a || 'start'}">${b.t}</text>`);
  });
  (st.dots || []).forEach((d) => d.p.forEach(([x, z]) => (s += `<circle cx="${px(x)}" cy="${pz(z)}" r="2.3" fill="#1d5fa8"/>`)));
  const nearPt = (P, x, z) => P.reduce((b, p) => ((p[0] - x) ** 2 + (p[1] - z) ** 2 < (b[0] - x) ** 2 + (b[1] - z) ** 2 ? p : b), P[0]);
  (st.dots || []).forEach((d) => { if (d.t) labs.push(lead([nearPt(d.p, d.l[0], d.l[1])], d.l, '#1d5fa8') + `<text x="${px(d.l[0])}" y="${pz(d.l[1])}" font-size="11.5" fill="#1d5fa8" paint-order="stroke" stroke="#f7f4ec" stroke-width="3.5" text-anchor="${d.a || 'start'}">${d.t}</text>`); });
  s += labs.join('');
  (st.el || []).forEach(([z, t, x]) => (s += `<text x="${px(x)}" y="${pz(z) + 4}" font-size="10.5" fill="#1b2a35">▽ ${t}</text>`));
  s += `</svg>`;
  const rows = st.tabel.map((r) => `<tr><td>${r[0]}</td><td>${r[1]}</td><td>${r[2]}</td><td><b>${r[3]}</b></td><td>${r[4]}</td><td>${r[5]}</td><td>${r[6]}</td><td class="${/^OK/.test(r[7]) ? 'ok' : /TIDAK/.test(r[7]) ? 'no' : ''}">${r[7]}</td></tr>`).join('');
  return `<div class="r5svg">${s}</div><table class="r5t"><tr><th>Elemen</th><th>h (mm)</th><th>Mu (kNm/m)</th><th>Tulangan</th><th>φMn</th><th>Vu (kN/m)</th><th>φVc</th><th>Cek</th></tr>${rows}</table>
  ${(st.catatan || []).length ? `<ul class="r5ul">${st.catatan.map((t) => `<li>${t}</li>`).join('')}</ul>` : ''}`;
}
// ---- bagian (mis. main dam + peralihan dalam satu komponen)
function r5Parts(parts, id, fn) {
  let p = parts.find((q) => q.id === R5.part[id]) || parts[0];
  const seg = parts.map((q) => `<button data-part="${q.id}" class="${q.id === p.id ? 'on' : ''}">${q.nama}</button>`).join('');
  return `<div class="r5row"><div class="r5seg">${seg}</div></div>` + fn(p.g, id + ':' + p.id);
}
// ---- Geotek generik (komponen selain DPT)
function r5Tabs(T) {
  return (T || []).map((t) => `<h4>${t.judul}</h4><table class="r5t"><tr>${t.head.map((h) => `<th>${h}</th>`).join('')}</tr>${t.rows.map((r) => `<tr>${r.map((v) => `<td class="${/^OK/.test(v) ? 'ok' : /TIDAK|KURANG/.test(v) ? 'no' : ''}">${v}</td>`).join('')}</tr>`).join('')}</table>`).join('');
}
function r5Warn(g) { return (g.peringatan || []).length ? `<div class="r5warn">${g.peringatan.map((t) => `<p>⚠ ${t}</p>`).join('')}</div>` : ''; }
function r5GeoG(g, id) {
  if (g.tipe === 'tabel') return r5Tabs(g.tabel);
  const keys = Object.keys(g.cases); let key = R5.kg[id]; if (!g.cases[key]) key = keys[0];
  const C = g.cases[key];
  const kb = keys.map((k) => `<button data-kg="${k}" data-kgid="${id}" class="${k === key ? 'on' : ''}" title="${g.cases[k].nama}">${keys.length > 3 ? k : g.cases[k].nama.split(' (')[0]}</button>`).join('');
  const chip = (it) => {
    const [lab, v, lim] = it; const num = typeof v === 'number';
    const ok = num && lim != null ? v >= lim * 0.97 : true;   // kurang sedikit (≤ 3 %) dianggap aman
    const val = num ? f2(v) : v;
    return `<span>${lab} <b class="${ok ? 'ok' : 'no'}">${val}</b></span>`;
  };
  const st = '';
  const arm = (f) => (g.armFrom == null ? f2(f.x) : f2(Math.abs(g.armFrom - f.x)));
  const rows = C.F.map((f) => `<tr class="${f.k}"><td>${f.n}</td><td>${f.k === 'reaksi' ? 'keluar (reaksi)' : f.k === 'berat' ? 'berat' : 'masuk (aksi)'}</td><td>${f.d[0] === 0 ? (f.d[1] < 0 ? '↓' : '↑') : (f.d[0] < 0 ? '←' : '→')}</td><td>${f1(f.F)}</td><td>${arm(f)}</td><td>${f2(f.z)}</td></tr>`).join('');
  const tot = (C.tot || []).map((t) => `<tr class="tot"><td>${t[0]}</td><td colspan="5">${t[1]}</td></tr>`).join('');
  return `<div class="r5row"><div class="r5seg">${kb}</div><span class="r5muted">${C.nama}${C.air ? ' · ' + C.air : ''}</span></div>
  <div class="r5sf">${C.sf.map(chip).join('')}</div><div class="r5svg">${r5SvgG(g, C)}</div>
  <p class="r5muted">Gaya per <b>1 m</b> tegak lurus bidang gambar${g.unit ? ' (' + g.unit + ')' : ''}, satuan kN/m. Panah merah = gaya masuk (aksi); hijau = gaya keluar (reaksi tanah dasar, gesekan, penopang); abu-abu = berat.</p>
  <table class="r5t"><tr><th>Gaya</th><th>Jenis</th><th>Arah</th><th>Besar</th><th>${g.armLab || 'x (m)'}</th><th>z (m)</th></tr>${rows}${tot}</table>
  ${r5Tabs(g.tabel)}`;
}
function r5SvgG(g, C) {
  const [X0, X1, Zb, Zt] = g.view; const k = 720 / (X1 - X0);
  const W = (X1 - X0) * k, H = (Zt - Zb) * k;
  const px = (x) => ((x - X0) * k).toFixed(1), pz = (z) => ((Zt - z) * k).toFixed(1);
  const pts = (P) => P.map(([x, z]) => `${px(x)},${pz(z)}`).join(' ');
  let s = `<svg viewBox="0 0 ${W.toFixed(0)} ${H.toFixed(0)}" width="100%" style="max-height:62vh" font-family="Inter,system-ui,sans-serif">
  <defs><marker id="arg" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="context-stroke"/></marker>
  <pattern id="hsg" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="6" stroke="#8b949b" stroke-width="1"/></pattern></defs>
  <rect x="0" y="0" width="${W}" height="${H}" fill="#f4efe2"/>`;
  (g.soil || []).forEach((q) => { s += `<polygon points="${pts(q.p)}" fill="${q.f}" stroke="${q.f}" stroke-width="1"/>`; if (q.t) { const cx = q.p.reduce((a, p) => a + p[0], 0) / q.p.length, cz = Math.max(...q.p.map((p) => p[1])) - 0.45; s += `<text x="${px(cx)}" y="${pz(cz)}" font-size="10.5" fill="#5b4a2c" text-anchor="middle">${q.t}</text>`; } });
  (C.water || []).forEach(([z, a, b, t]) => (s += `<line x1="${px(a)}" y1="${pz(z)}" x2="${px(b)}" y2="${pz(z)}" stroke="#1d5fa8" stroke-width="1.4" stroke-dasharray="6 3"/><text x="${px(b)}" y="${pz(z) - 4}" font-size="11" fill="#1d5fa8" text-anchor="end">${t}</text>`));
  (g.prof || []).forEach((P) => (s += `<polygon points="${pts(P)}" fill="#c9ccce" stroke="#1b2a35" stroke-width="1.6"/><polygon points="${pts(P)}" fill="url(#hsg)" opacity=".55"/>`));
  // distribusi tegangan / uplift di bawah dasar
  (C.dist || []).forEach((d, i) => {
    const vm = Math.max(...(C.dist || []).map((q) => Math.max(q.v0, q.v1)), 1), sc = 1.5 / vm, z0 = d.z + d.off;
    s += `<polygon points="${px(d.x0)},${pz(z0)} ${px(d.x1)},${pz(z0)} ${px(d.x1)},${pz(z0 - d.v1 * sc)} ${px(d.x0)},${pz(z0 - d.v0 * sc)}" fill="${d.col}" fill-opacity=".18" stroke="${d.col}" stroke-width="1"/>
    <text x="${Number(px(d.x0)) + 3}" y="${Number(pz(z0 - d.v0 * sc)) + 12}" font-size="10" fill="${d.col}">${d.lab} ${f1(d.v0)}</text><text x="${Number(px(d.x1)) - 3}" y="${Number(pz(z0 - d.v1 * sc)) + 12}" font-size="10" fill="${d.col}" text-anchor="end">${f1(d.v1)} ${d.u}</text>`;
  });
  const Fmax = Math.max(...C.F.map((f) => f.F)), L = g.arrowL || (X1 - X0) * 0.12, sc = (F) => L * (0.3 + 0.7 * Math.sqrt(F / Fmax));
  const col = { aksi: '#c0392b', reaksi: '#2e8b57', berat: '#4b5560' }; const arrows = [];
  C.F.forEach((f) => {
    const l = sc(f.F), x2 = f.ax, z2 = f.az, x1 = x2 - f.d[0] * l, z1 = z2 - f.d[1] * l;
    s += `<line x1="${px(x1)}" y1="${pz(z1)}" x2="${px(x2)}" y2="${pz(z2)}" stroke="${col[f.k]}" stroke-width="${f.k === 'berat' ? 2 : 2.6}" marker-end="url(#arg)"/>`;
    const dir = f.d[0] === 0 ? (f.d[1] < 0 ? 'down' : 'up') : (f.d[0] < 0 ? 'left' : 'right');
    arrows.push({ x1: +px(x1), y1: +pz(z1), x2: +px(x2), y2: +pz(z2), dir, col: col[f.k], txt: `${f.lab || f.n.replace(/ \(.*\)$/, '').replace('Berat ', 'W ')} ${f1(f.F)}` });
  });
  const edges = (g.prof || []).flatMap((P) => P.map((q, i) => { const r = P[(i + 1) % P.length]; return [+px(q[0]), +pz(q[1]), +px(r[0]), +pz(r[1])]; }));
  s += r5Place(arrows, W, H, (C.water || []).map(([z, a, b]) => [+px(a), +pz(z), +px(b), +pz(z)]).concat(edges));
  if (g.pivot) s += `<circle cx="${px(g.pivot[0])}" cy="${pz(g.pivot[1])}" r="4" fill="#7a1f1f"/>`;
  s += `<line x1="${px(X0 + 0.3)}" y1="${pz(Zb + 0.4)}" x2="${px(X0 + 1.3)}" y2="${pz(Zb + 0.4)}" stroke="#1b2a35" stroke-width="2"/><text x="${px(X0 + 0.8)}" y="${pz(Zb + 0.4) - 5}" font-size="10" text-anchor="middle">1 m</text>
  ${g.xlab ? `<text x="${W - 6}" y="${H - 8}" font-size="10.5" text-anchor="end" fill="#1b2a35">${g.xlab}</text>` : ''}</svg>`;
  return s;
}
function r5Man(m) {
  return `<ol class="r5ol">${m.tahap.map((t) => `<li><b>${t[0]}</b> – ${t[1]}</li>`).join('')}</ol><ul class="r5ul">${(m.catatan || []).map((t) => `<li>${t}</li>`).join('')}</ul>`;
}
function r5Setup() {
  document.querySelectorAll('#r5Tabs button').forEach((b) => (b.onclick = () => (R5.tab === b.dataset.tab ? r5Hide() : r5Show(b.dataset.tab))));
}

// ------------------------------------------------------------ R5: lapisan tanah (BH-1, datar) + tutup potongan
// Data: window.GS3_SOIL (data/soil.js). Dinding tepi blok tanah berlapis + penampang di bidang Potong (s tetap).
const SOIL = { on: false, walls: null, caps: new Map(), cur: null };
function soilMat(col) {
  return new THREE.MeshStandardMaterial({ color: new THREE.Color(col), roughness: 1, metalness: 0, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
}
function soilBnd(n, bi) {
  const D = window.GS3_SOIL; if (bi == null) return D.zbot;
  const N = D.bnd.n, B = D.bnd.b[bi];
  if (n <= N[0]) return B[0]; if (n >= N[N.length - 1]) return B[B.length - 1];
  const k = Math.floor((n - N[0]) / (N[1] - N[0])), f = (n - N[k]) / (N[k + 1] - N[k]);
  return B[k] + f * (B[k + 1] - B[k]);
}
function soilWalls() {
  const D = window.GS3_SOIL, g = new THREE.Group(); g.name = 'lapisan_tanah';
  D.layers.forEach((l, li) => {
    const pos = [], prev = li ? D.layers[li - 1].bi : undefined;
    const band = (n) => { const lo = Math.max(soilBnd(n, l.bi), D.zbot); const hi = li ? Math.max(soilBnd(n, prev), lo) : 999; return [lo, hi]; };
    D.edges.forEach((e) => {
      for (let i = 0; i + 1 < e.t.length; i++) {
        const t1 = e.t[i], t2 = e.t[i + 1], n1 = e.axis === 's' ? t1 : e.v, n2 = e.axis === 's' ? t2 : e.v;
        const [l1, u1] = band(n1), [l2, u2] = band(n2);
        const h1 = Math.min(u1, e.z[i]), h2 = Math.min(u2, e.z[i + 1]);
        if (h1 <= l1 && h2 <= l2) continue;
        const P = (t, z) => (e.axis === 's' ? [e.v, z - 24, t] : [t, z - 24, e.v]);
        const q = [P(t1, l1), P(t2, l2), P(t2, Math.max(h2, l2)), P(t1, Math.max(h1, l1))];
        pos.push(...q[0], ...q[1], ...q[2], ...q[0], ...q[2], ...q[3]);
      }
    });
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, soilMat(l.col)); m.userData.comp = 'lapisan'; m.receiveShadow = true; g.add(m);
  });
  return g;
}
function soilShapeMesh(polys, col, s) {
  const shapes = polys.map((p) => {
    const sh = new THREE.Shape(p[0].map(([n, z]) => new THREE.Vector2(n, z - 24)));
    p.slice(1).forEach((h) => sh.holes.push(new THREE.Path(h.map(([n, z]) => new THREE.Vector2(n, z - 24)))));
    return sh;
  });
  const geo = new THREE.ShapeGeometry(shapes); geo.rotateY(-Math.PI / 2); geo.translate(s - 0.01, 0, 0);
  const mat = new THREE.MeshStandardMaterial({ color: new THREE.Color(col), roughness: 1, side: THREE.DoubleSide });
  return new THREE.Mesh(geo, mat);
}
function soilCap(i) {
  if (SOIL.caps.has(i)) return SOIL.caps.get(i);
  const D = window.GS3_SOIL, sec = D.sec[i], s = D.s0 + i * D.ds, g = { soil: new THREE.Group(), solid: new THREE.Group() };
  if (sec) {
    D.layers.forEach((l) => { if (sec.L[l.id]) g.soil.add(soilShapeMesh(sec.L[l.id], l.col, s)); });
    Object.entries(sec.S).forEach(([mat, P]) => g.solid.add(soilShapeMesh(P, D.solid[mat] || '#b9b8b3', s)));
  }
  mainScene.add(g.soil); mainScene.add(g.solid); g.soil.visible = g.solid.visible = false;
  SOIL.caps.set(i, g); return g;
}
function soilUpdate() {
  const D = window.GS3_SOIL; if (!D) return;
  const potong = $('tgPotong').checked, s = parseFloat($('slPotong').value);
  if (SOIL.cur) { SOIL.cur.soil.visible = SOIL.cur.solid.visible = false; SOIL.cur = null; }
  if (potong) {
    const i = Math.round((s - D.s0) / D.ds);
    if (i >= 0 && i < D.sec.length) { const g = soilCap(i); g.solid.visible = true; g.soil.visible = SOIL.on; SOIL.cur = g; }
  }
  if (SOIL.walls) {
    SOIL.walls.visible = SOIL.on;
    SOIL.walls.children.forEach((m) => { m.material.clippingPlanes = potong ? [clipPlane] : []; m.material.needsUpdate = true; });
  }
  (objsByComp.terrain || []).forEach((m) => { if (m.userData.mat === 'skirt') m.visible = !SOIL.on; });
  $('soilLeg').hidden = !SOIL.on;
}
function soilSetup() {
  const D = window.GS3_SOIL; if (!D) return;
  SOIL.walls = soilWalls(); SOIL.walls.visible = false; mainScene.add(SOIL.walls);
  $('soilLeg').innerHTML = `<b>Lapisan tanah</b>` + D.layers.map((l) => `<div class="sl-row"><i style="background:${l.col}"></i><span>${l.nama}</span></div>`).join('');
  $('tgLapisan').addEventListener('change', (e) => { SOIL.on = e.target.checked; soilUpdate(); });
  $('tgPotong').addEventListener('change', () => setTimeout(soilUpdate, 0));
  $('slPotong').addEventListener('input', () => setTimeout(soilUpdate, 0));
  soilUpdate();
}

// ------------------------------------------------------------ mulai
async function main() {
  setupRenderer();
  const data = await loadData();
  state.meta = data.meta; state.comps = data.komponen; state.comps.forEach((c) => (state.byId[c.id] = c));
  tex = makeTextures(); baseMaterials();
  setupMainScene(); setupDetailScene(); buildList(); setupEvents(); resize(); r5Setup();
  if (window.innerWidth < 900) HOME.pos.sub(HOME.target).multiplyScalar(1.9).add(HOME.target);
  mainCam.position.copy(HOME.pos); controls.target.copy(HOME.target);
  const gltf = await loadGLB(new GLTFLoader());
  buildModel(gltf);
  soilSetup();
  $('loading').classList.add('done');
  requestAnimationFrame(frame);
  window.GS3 = { select, closeDetail, goHome, refit, state, objsByComp, mainCam, controls };
  const q = new URLSearchParams(location.search).get('k'); if (q && state.byId[q]) setTimeout(() => select(q), 600);
}
main().catch((e) => { console.error(e); $('loading').innerHTML = '<p style="max-width:420px;text-align:center">Gagal memuat model: ' + e.message + '</p>'; });
