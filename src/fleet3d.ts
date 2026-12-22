import { paints, flags, type Livery } from './livery';
import { lightning, sinkingProgress, gunAngle, salvo, launchDelay, lighting } from './atmosphere';
import * as T from 'three';
import { cameraPlane } from './camera';
import type { Ship } from './placement';

export type VisibleShip = {
  ship: Ship;
  livery: Livery;
  model: number;
  damage: boolean[];
  sunk: boolean;
  sinking: boolean;
  revealed: boolean;
};
const unit = new T.BoxGeometry();
const sphere = new T.SphereGeometry(1, 18, 10);
const materials = new Map<number, T.MeshStandardMaterial>();
function paint(color: number) {
  if (!materials.has(color))
    materials.set(color, new T.MeshStandardMaterial({ color, roughness: 0.58, metalness: 0.22 }));
  return materials.get(color)!;
}
const dark = 0x193344,
  steel = 0x809eae,
  white = 0xe7f3fc,
  red = 0xbc4634;
// Deterministic paint chips and salt streaks shared by all hulls.
function weathered(color: number) {
  const material = paint(color);
  if (!material.map) {
    const tile = document.createElement('canvas');
    tile.width = tile.height = 128;
    const c = tile.getContext('2d')!;
    c.fillStyle = '#fff';
    c.fillRect(0, 0, 128, 128);
    let seed = 47;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 360; i++) {
      c.fillStyle = i % 5 ? '#46586a33' : '#b94c1b99';
      c.fillRect(random() * 128, random() * 128, random() * 5, 1 + random() * 9);
    }
    const map = new T.CanvasTexture(tile);
    map.colorSpace = T.SRGBColorSpace;
    map.wrapS = map.wrapT = T.RepeatWrapping;
    material.map = map;
    material.needsUpdate = true;
  }
  return material;
}
function build({ ship, model, livery }: VisibleShip) {
  const hullColor = parseInt(paints[livery.paint][1].slice(1), 16);
  const banner = parseInt(flags[livery.flag][1].slice(1), 16);
  const painted = livery.paint !== 'steel';
  const guns: { mount: T.Group; barrels: T.Group; rest: number }[] = [];
  const group = new T.Group();
  const L = ship.length,
    b = [0.74, 0.62, 0.46, 0.54, 0.48][model];
  const carrier = model === 0,
    sub = model === 2;
  const custom: T.BufferGeometry[] = [];
  function box(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: number,
    parent = group,
  ) {
    const mesh = new T.Mesh(unit, paint(color));
    mesh.scale.set(w, h, d);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }
  function layer(y: number, height: number, width: number, color: number) {
    const outline = new T.Shape();
    const sides = carrier
      ? [
          [0, 0.78],
          [0.12, 1],
          [0.58, 1],
          [0.7, 0.79],
          [0.96, 0.79],
          [1, 0.5],
        ]
      : [
          [0, 0.45],
          [0.13, 0.9],
          [0.53, 1],
          [0.78, 0.78],
          [0.94, 0.32],
          [1, 0.02],
        ];
    const coords = sides.map(([p, v]) => [(p - 0.5) * (L - 0.14), v * b * 0.5 * width]);
    outline.moveTo(coords[0][0], coords[0][1]);
    for (const [x, z] of coords.slice(1)) outline.lineTo(x, z);
    for (const [x, z] of coords.reverse()) outline.lineTo(x, -z);
    outline.closePath();
    const geo = new T.ExtrudeGeometry(outline, { depth: height, bevelEnabled: false });
    custom.push(geo);
    geo.rotateX(-Math.PI / 2);
    const hull = new T.Mesh(geo, weathered(color));
    hull.position.y = y;
    hull.castShadow = hull.receiveShadow = true;
    group.add(hull);
  }
  if (sub) {
    const body = new T.Mesh(sphere, weathered(painted ? hullColor : 0x305069));
    body.scale.set(L * 0.47, 0.18, 0.21);
    body.position.y = -0.03;
    body.castShadow = true;
    group.add(body);
    box(-0.34 * L, 0, 0, 0.14, 0.045, 0.65, dark);
    box(-0.37 * L, 0.08, 0, 0.23, 0.15, 0.04, steel);
  } else {
    layer(-0.085, 0.135, 0.94, red);
    layer(0.05, 0.115, 1, painted ? hullColor : 0x3a5669);
    layer(0.165, 0.035, 1, painted ? hullColor : carrier ? 0x465867 : steel);
  }
  const bridgeX = carrier ? 0.17 * L : -0.04 * L,
    bridgeZ = carrier ? -0.2 : 0;
  if (carrier) {
    for (const side of [-1, 1]) box(0, 0.205, side * 0.18, L - 0.26, 0.01, 0.025, white);
    for (let i = 0.22; i < L - 0.2; i += 0.29) box(i - L / 2, 0.21, 0, 0.15, 0.012, 0.035, 0xffc75b);
    for (let i = 0; i < 3; i++) {
      const p = (i - 1) * 0.52 - L * 0.17;
      box(p, 0.236, 0.05, 0.34, 0.06, 0.065, white);
      box(p, 0.232, 0.05, 0.1, 0.035, 0.32, steel);
      box(p - 0.14, 0.25, 0.05, 0.04, 0.1, 0.03, dark);
    }
  } else if (!sub) {
    for (const t of model === 1 ? [-0.32, -0.2, 0.18, 0.31] : [-0.28, 0.25]) {
      const mount = new T.Group(),
        barrels = new T.Group(),
        rest = t < 0 ? Math.PI : 0;
      mount.position.x = t * L;
      mount.rotation.y = rest;
      group.add(mount);
      mount.add(barrels);
      guns.push({ mount, barrels, rest });
      box(0, 0.265, 0, 0.25, 0.12, 0.26, dark, mount);
      box(0, 0.33, 0, 0.22, 0.04, 0.245, white, mount);
      for (const z of [-0.055, 0.055]) box(0.19, 0.31, z, 0.34, 0.047, 0.042, dark, barrels);
    }
    box(-0.15 * L, 0.36, 0, 0.12, 0.35, 0.18, steel);
    box(-0.15 * L, 0.54, 0, 0.13, 0.05, 0.19, dark);
  }
  const h = sub ? 0.28 : 0.45;
  box(bridgeX, h - 0.14, bridgeZ, sub ? 0.33 : 0.41, 0.29, sub ? 0.14 : 0.25, sub ? dark : steel);
  box(bridgeX, h, bridgeZ, 0.32, 0.074, 0.19, dark);
  box(bridgeX, h + 0.05, bridgeZ, 0.35, 0.03, 0.21, white);
  box(bridgeX, h + 0.16, bridgeZ, 0.032, 0.24, 0.032, dark);
  const radar = box(bridgeX, h + 0.28, bridgeZ, 0.24, 0.045, 0.04, white);
  const flag = box(bridgeX - 0.085, h + 0.19, bridgeZ, 0.24, 0.14, 0.025, banner);
  const lights = [0xff4721, 0x54ffb1].map((color, i) => {
    const lamp = box(bridgeX, h + 0.076, bridgeZ + (i ? -0.1 : 0.1), 0.058, 0.045, 0.04, color);
    lamp.material = new T.MeshStandardMaterial({ color, emissive: color });
    return lamp;
  });
  const scars = Array.from({ length: L }, (_, i) =>
    box(i - (L - 1) / 2, 0.218, 0, 0.32, 0.03, b * 0.62, 0x241f1e),
  );
  const water = new T.Mesh(
    new T.PlaneGeometry(L + 0.32, b + 0.36),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { time: { value: 0 }, lengthHull: { value: L }, damage: { value: 0 } },
      vertexShader:
        'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `varying vec2 v;uniform float time,lengthHull,damage;
    void main(){
      vec2 p=abs(v*2.-1.);
      float d=length(vec2(pow(p.x,2.),p.y));
      float ripples=sin(v.x*lengthHull*37.+time*2.1+sin(v.y*15.+time))+sin(v.y*41.-time);
      float foam=(1.-smoothstep(.0,.22,abs(d-.69-.036*ripples)))*(.39+.15*ripples);
      float shade=(1.-smoothstep(.45,1.,d))*.7;
      gl_FragColor=vec4(mix(vec3(.01,.095,.14),vec3(.76,1.,1.),foam*1.48),max(foam,shade)*(1.-damage*.75));
    }`,
    }),
  );
  water.rotation.x = -Math.PI / 2;
  const pivot = new T.Group();
  pivot.add(group, water);
  return {
    pivot,
    guns,
    group,
    lights,
    flag,
    radar,
    scars,
    water,
    dispose() {
      custom.forEach((g) => g.dispose());
      lights.forEach((l) => l.material.dispose());
      water.geometry.dispose();
      water.material.dispose();
    },
  };
}

export function renderer() {
  const canvas = document.createElement('canvas');
  canvas.className = 'fleet-layer';
  canvas.setAttribute('aria-hidden', 'true');
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: true });
  if (!gl) return;
  const debug = gl.getExtension('WEBGL_debug_renderer_info');
  const lowPower = debug && /swiftshader|llvmpipe/i.test(gl.getParameter(debug.UNMASKED_RENDERER_WEBGL));
  const renderer = new T.WebGLRenderer({ canvas, context: gl, alpha: true, antialias: true });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  const scene = new T.Scene();
  // The water depth pass hides submerged geometry without covering the ocean shader.
  const depth = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ colorWrite: false }));
  depth.rotation.x = -Math.PI / 2;
  depth.renderOrder = -1;
  depth.position.y = -0.04;
  scene.add(depth);
  const light = new T.DirectionalLight(0xffedcf, 2);
  light.castShadow = true;
  light.shadow.mapSize.set(512, 512);
  Object.assign(light.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10, near: 0.1, far: 50 });
  light.shadow.bias = -0.0006;
  const sky = new T.HemisphereLight(0xd3eeff, 0x467187, 1.7);
  scene.add(light, sky);
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 60);
  camera.position.y = 20;
  camera.rotation.x = -Math.PI / 2;
  const plane = new T.PlaneGeometry(1, 1);
  const shadows = new T.Mesh(plane, new T.ShadowMaterial({ opacity: 0.39, depthWrite: false }));
  shadows.rotation.x = -Math.PI / 2;
  shadows.receiveShadow = true;
  const mirror = new T.WebGLRenderTarget(384, 384);
  const reflection = new T.Mesh(
    plane,
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { map: { value: mirror.texture }, clock: { value: 0 }, rough: { value: 1 } },
      vertexShader:
        'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `varying vec2 v;uniform sampler2D map;uniform float clock,rough;
    void main(){
      float a=sin(v.y*311.+clock*3.+sin(v.x*131.));
      vec2 drift=rough*vec2(.005*a,.004*cos(450.*v.x+clock));
      vec4 c=texture2D(map,v+drift)*.65+texture2D(map,v+drift*1.7)*.35;
      gl_FragColor=vec4(mix(c.rgb,vec3(.05,.31,.4),.22),c.a*(.42+.13*a)/sqrt(rough));
    }`,
    }),
  );
  reflection.rotation.x = -Math.PI / 2;
  scene.add(reflection, shadows);
  const fleet = new Map<string, { object: ReturnType<typeof build>; info: VisibleShip; since: number }>();
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let n = 10,
    previous = 0,
    visible = true;
  const observer = new IntersectionObserver(([e]) => (visible = e.isIntersecting));
  observer.observe(canvas);
  function draw(now: number) {
    if (
      !canvas.isConnected ||
      !visible ||
      document.hidden ||
      !document.body.classList.contains('angled') ||
      now - previous < (lowPower ? 75 : 32)
    )
      return;
    previous = now;
    const size = Math.min(
      lowPower ? 680 : 1250,
      Math.round(canvas.clientWidth * Math.min(2, devicePixelRatio * 1.5)),
    );
    if (!size) return;
    if (canvas.width !== size) renderer.setSize(size, size, false);
    const t = reduced.matches ? 0 : now / 1000;
    const weather = document.body.dataset.scene,
      storm = weather === 'storm',
      sun = lighting(weather, now / 1000),
      night = sun < 0.45;
    const flash = storm && !reduced.matches ? lightning(t) : 0;

    sky.intensity = storm ? 1.1 + flash * 4 : 0.75 + sun * 1.05;
    light.intensity = storm ? 1.4 + flash * 6 : weather === 'fog' ? 0.9 : 1 + sun * 1.25;
    light.color.set(night ? 0x97baff : storm ? 0xbfdcff : 0xffefd6);
    if (weather === 'cycle') light.color.setRGB(0.32 + 0.68 * sun, 0.49 + 0.37 * sun, 1 - 0.4 * sun);
    light.position.set(6 - 13 * sun, storm ? 12 : 8, 9 * sun - 4);
    for (const { object: o, info, since } of fleet.values()) {
      const { x, z } = o.pivot.position;
      const u = 0.5 + x / n,
        v = 0.5 + z / n;
      const wave = Math.sin(((u + 0.36 * v) * 15) / Math.hypot(1, 0.36) - t * Math.sqrt(15 * 0.185) + 0.6);
      const cross = Math.sin(((v - 0.36 * u) * 24) / Math.hypot(1, 0.36) - t * Math.sqrt(24 * 0.185) + 2.8);
      const strength = storm ? 1.65 : 1;
      const sink = info.sunk ? (reduced.matches ? 1 : sinkingProgress(now - since)) : 0;
      o.group.position.y = (wave * 0.024 + cross * 0.013) * strength - sink * 1.05;
      o.group.rotation.z = cross * 0.022 * strength + Math.sin(sink * Math.PI) * 0.34;
      const wear = info.damage.filter(Boolean).length / info.ship.length;
      o.group.rotation.x = wave * 0.066 * strength + sink * 0.52 + wear * 0.12;
      const shot = salvo;
      if (
        !reduced.matches &&
        shot?.origin &&
        !info.revealed &&
        !info.sunk &&
        shot.origin.column === info.ship.start.column &&
        shot.origin.row === info.ship.start.row
      ) {
        const elapsed = now - shot.fired;
        const tx = shot.target.column + 0.5 - n / 2 - x,
          tz = shot.target.row + 0.5 - n / 2 - z;
        for (const { mount, barrels, rest } of o.guns) {
          const turn = gunAngle(info.ship.horizontal, tx, tz, mount.position.x, rest);
          const aim =
            T.MathUtils.smoothstep(elapsed, 0, launchDelay) *
            (1 - T.MathUtils.smoothstep(elapsed, 650, 1450));
          mount.rotation.y = rest + turn * aim;
          const recoil = Math.max(0, elapsed - launchDelay);
          barrels.position.x = -0.105 * Math.sin(Math.min(1, recoil / 245) * Math.PI);
        }
      } else
        for (const gun of o.guns) {
          gun.mount.rotation.y = gun.rest;
          gun.barrels.position.x = 0;
        }
      o.radar.rotation.y = t * 1.55;
      o.flag.rotation.y = 0.32 * Math.sin(t * 6 + x);
      o.lights.forEach((l, i) => {
        l.material.emissiveIntensity = info.sunk ? 0 : (night ? 4 : 1) * (0.68 + 0.32 * Math.sin(t * 3 + i));
        l.scale.setScalar(night && !info.sunk ? 0.085 : 0.05);
      });
      o.water.material.uniforms.time.value = t + x;
      o.water.material.uniforms.damage.value = sink;
    }
    // The CSS plane projects X/Z. Shear height into that plane before the browser transforms it.
    const { dx, dy } = cameraPlane();
    function project(sign: number) {
      const m = camera.projectionMatrix;
      m.makeOrthographic(-n / 2, n / 2, n / 2, -n / 2, 0.1, 60);
      m.elements[8] = (sign * dx * 2) / n;
      m.elements[9] = (-sign * dy * 2) / n;
      m.elements[12] = 20 * m.elements[8];
      m.elements[13] = 20 * m.elements[9];
      camera.projectionMatrixInverse.copy(m).invert();
    }
    reflection.visible = shadows.visible = depth.visible = false;
    for (const { object: o } of fleet.values()) o.water.visible = false;
    project(-1);
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(mirror);
    renderer.render(scene, camera);
    renderer.shadowMap.autoUpdate = true;
    for (const { object: o } of fleet.values()) o.water.visible = true;
    reflection.visible = shadows.visible = depth.visible = true;
    reflection.material.uniforms.clock.value = t;
    reflection.material.uniforms.rough.value = storm ? 1.7 : 1;
    project(1);
    renderer.setRenderTarget(null);
    renderer.render(scene, camera);
    canvas.parentElement!.classList.add('rendered');
  }
  let stopped = false;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    renderer.setAnimationLoop(null);
    observer.disconnect();
    canvas.parentElement?.classList.remove('rendered');
    canvas.remove();
    for (const entry of fleet.values()) entry.object.dispose();
    fleet.clear();
    mirror.dispose();
    light.shadow.dispose();
    for (const mesh of [depth, reflection, shadows]) mesh.material.dispose();
    for (const geometry of [unit, sphere, plane, depth.geometry]) geometry.dispose();
    for (const material of materials.values()) {
      material.map?.dispose();
      material.dispose();
    }
    materials.clear();
    renderer.dispose();
  };
  window.addEventListener('pagehide', (event) => {
    if (!event.persisted) stop();
  });
  canvas.addEventListener('webglcontextlost', stop);
  renderer.setAnimationLoop((now) => {
    try {
      draw(now);
    } catch (error) {
      stop();
      console.warn('Vista vetorial ativa', error);
    }
  });
  return (grid: HTMLElement, size: number, ships: VisibleShip[]) => {
    if (stopped || gl.isContextLost()) return;
    n = size;
    depth.scale.set(n, n, 1);
    shadows.scale.set(n, n, 1);
    reflection.scale.set(n, n, 1);
    const keep = new Set<string>();
    for (const info of ships) {
      const { ship: s, model, revealed } = info;
      const key = [
        info.livery.paint,
        info.livery.flag,
        revealed,
        model,
        s.start.column,
        s.start.row,
        s.horizontal,
        s.length,
      ].join('/');
      keep.add(key);
      let entry = fleet.get(key);
      if (!entry) {
        entry = { object: build(info), info, since: info.sinking ? performance.now() : -5000 };
        fleet.set(key, entry);
        scene.add(entry.object.pivot);
      }
      if (info.sinking) entry.since = salvo?.fired ?? performance.now();
      entry.info = info;
      const o = entry.object;
      o.pivot.position.set(
        s.start.column + (s.horizontal ? s.length : 1) / 2 - n / 2,
        0,
        s.start.row + (s.horizontal ? 1 : s.length) / 2 - n / 2,
      );
      o.pivot.rotation.y = s.horizontal ? 0 : -Math.PI / 2;
      o.scars.forEach((m, i) => (m.visible = info.damage[i] || info.sunk));
    }
    for (const [key, e] of fleet)
      if (!keep.has(key)) {
        scene.remove(e.object.pivot);
        e.object.dispose();
        fleet.delete(key);
      }
    // Keep the vector fallback hidden across grid rebuilds once the first frame has painted.
    if (canvas.parentElement?.classList.contains('rendered')) grid.classList.add('rendered');
    if (canvas.parentElement !== grid) grid.append(canvas);
  };
}
