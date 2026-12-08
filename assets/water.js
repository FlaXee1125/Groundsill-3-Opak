// Both footprints are clipped to the terrain and concrete. Coordinates remain
// x=flow direction, y=elevation-24, z=cross-river distance, in metres.
import * as THREE from 'three';

export function createWater(scene, texture, componentMeshes) {
  const surfaces = window.GS3_WATER;
  if (!surfaces) throw new Error('Data permukaan air tidak tersedia.');
  const clock = { value: 0 }, speedColors = { value: 0 }, fullField = { value: 1 }, modes = {}, shaders = [];
  const velocityMeta = surfaces.flow.velocityMeta;
  if (!velocityMeta) throw new Error('Data kecepatan HEC-RAS belum dipetakan.');
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let moving = !reduceMotion, elapsed = 0, last = null;
  for (const mode of ['flow', 'mab']) {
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
