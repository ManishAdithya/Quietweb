/**
 * Hero scene: an isometric low-poly "tracker city".
 * Buildings are websites, red drones are trackers flying back to the visitor's house.
 * Quiet mode raises a dome over the house and drones bounce off it.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export interface CityOptions {
  canvas: HTMLCanvasElement;
  tip: HTMLElement;
  /** Real tracker domains, shown in the hover tooltip. */
  domains: string[];
  reduced: boolean;
  onStats?: (inAir: number, bounced: number) => void;
}

const SITES: [string, number][] = [
  ['news site', 9], ['online shop', 14], ['social feed', 22], ['video site', 11], ['weather', 6], ['recipe blog', 17],
  ['bank', 2], ['forum', 5], ['maps', 8], ['search', 7], ['dating app', 19], ['travel deals', 13],
];
const SIGNAL = 0x4d7cff;
const CALM = 0xc8f169;
const RED = 0xff5a4d;
const DOME_R = 4.2;
const DRONES = 60;

interface Drone {
  m: THREE.Mesh<THREE.OctahedronGeometry, THREE.MeshStandardMaterial>;
  from: THREE.Vector3;
  t: number;
  speed: number;
  lift: number;
  vel: THREE.Vector3;
  bounce: number;
}

export function createCity({ canvas, tip, domains, reduced, onStats }: CityOptions) {
  const R = new THREE.WebGLRenderer({ canvas, antialias: true });
  R.setPixelRatio(Math.min(devicePixelRatio, 2));
  R.setClearColor(0x000000);
  R.shadowMap.enabled = true;
  R.shadowMap.type = THREE.PCFSoftShadowMap;
  R.localClippingEnabled = true;

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x000000, 40, 75);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
  cam.position.set(30, 30, 30);
  cam.lookAt(0, 0, 0);
  const city = new THREE.Group();
  scene.add(city);

  scene.add(new THREE.HemisphereLight(0x9fb4ff, 0x050505, 0.5));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.position.set(-14, 26, 10);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -20, right: 20, top: 20, bottom: -20 });
  scene.add(sun);

  const ground = new THREE.Mesh(new THREE.CircleGeometry(19, 64), new THREE.MeshStandardMaterial({ color: 0x0b0b0b, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  city.add(ground);
  const grid = new THREE.GridHelper(36, 18, 0x1c1c1c, 0x141414);
  grid.position.y = 0.01;
  city.add(grid);

  // ---- buildings (deterministic layout)
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const buildings: THREE.Mesh<RoundedBoxGeometry, THREE.MeshStandardMaterial>[] = [];
  const winLit = new THREE.MeshBasicMaterial({ color: 0xf5f3ee });
  const winDim = new THREE.MeshBasicMaterial({ color: 0x24396f });
  for (let gx = -4; gx <= 4; gx++)
    for (let gz = -4; gz <= 4; gz++) {
      if (Math.abs(gx) <= 1 && Math.abs(gz) <= 1) continue;
      if (Math.hypot(gx, gz) > 4.6 || rnd() < 0.18) continue;
      const h = 1.2 + rnd() * rnd() * 7 + (Math.hypot(gx, gz) < 2.6 ? 0 : rnd() * 2);
      const w = 1.5 + rnd() * 0.9;
      const d = 1.5 + rnd() * 0.9;
      const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, 0.08), new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.7, metalness: 0.1 }));
      m.position.set(gx * 3.6 + (rnd() - 0.5) * 0.6, h / 2, gz * 3.6 + (rnd() - 0.5) * 0.6);
      m.castShadow = m.receiveShadow = true;
      const [name, n] = SITES[Math.floor(rnd() * SITES.length)]!;
      const pick = () => domains[Math.floor(rnd() * domains.length)] ?? '';
      m.userData = { name, n: n + Math.floor(rnd() * 4), h, who: [pick(), pick()].filter(Boolean) };
      const strip = new THREE.PlaneGeometry(w * 0.7, 0.06);
      for (let y = 0.6; y < h - 0.3; y += 0.55) {
        const s = new THREE.Mesh(strip, rnd() < 0.3 ? winLit : winDim);
        s.position.set(0, y - h / 2, d / 2 + 0.01);
        m.add(s);
      }
      city.add(m);
      buildings.push(m);
    }

  // ---- home
  const home = new THREE.Group();
  city.add(home);
  const body = new THREE.Mesh(new RoundedBoxGeometry(2.2, 1.5, 2.2, 2, 0.08), new THREE.MeshStandardMaterial({ color: 0xf5f3ee, roughness: 0.5 }));
  body.position.y = 0.75;
  body.castShadow = true;
  home.add(body);
  const roof = new THREE.Mesh(new THREE.ConeGeometry(1.85, 1.2, 4), new THREE.MeshStandardMaterial({ color: SIGNAL, roughness: 0.4, emissive: 0x0d1c55 }));
  roof.position.y = 2.1;
  roof.rotation.y = Math.PI / 4;
  roof.castShadow = true;
  home.add(roof);
  const door = new THREE.Mesh(new THREE.PlaneGeometry(0.45, 0.8), new THREE.MeshBasicMaterial({ color: SIGNAL }));
  door.position.set(0, 0.4, 1.11);
  home.add(door);
  const glow = new THREE.PointLight(SIGNAL, 40, 9);
  glow.position.set(0, 2.5, 0);
  home.add(glow);
  const ringMat = new THREE.MeshBasicMaterial({ color: SIGNAL, transparent: true, opacity: 0.6 });
  const ring = new THREE.Mesh(new THREE.RingGeometry(2.4, 2.5, 64), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.03;
  home.add(ring);

  // ---- dome
  const domeMat = new THREE.MeshPhysicalMaterial({ color: CALM, transparent: true, opacity: 0, roughness: 0.1, emissive: 0x2a3a08, side: THREE.DoubleSide, depthWrite: false });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(DOME_R, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2), domeMat);
  city.add(dome);
  const wireMat = new THREE.LineBasicMaterial({ color: CALM, transparent: true, opacity: 0, clippingPlanes: [new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)] });
  const domeWire = new THREE.LineSegments(new THREE.WireframeGeometry(new THREE.IcosahedronGeometry(DOME_R, 3)), wireMat);
  city.add(domeWire);

  // ---- drones + beams
  const HOME = new THREE.Vector3(0, 1.6, 0);
  const beamPos = new Float32Array(DRONES * 6);
  const beamGeo = new THREE.BufferGeometry();
  beamGeo.setAttribute('position', new THREE.BufferAttribute(beamPos, 3));
  const beamMat = new THREE.LineBasicMaterial({ color: RED, transparent: true, opacity: 0.35 });
  city.add(new THREE.LineSegments(beamGeo, beamMat));
  const droneGeo = new THREE.OctahedronGeometry(0.18);
  const drones: Drone[] = [];
  const spawn = (d: Drone) => {
    const b = buildings[Math.floor(Math.random() * buildings.length)]!;
    d.from.set(b.position.x, (b.userData.h as number) + 0.4, b.position.z);
    d.t = 0;
    d.speed = 0.18 + Math.random() * 0.22;
    d.lift = 2 + Math.random() * 3;
    d.bounce = 0;
    d.m.position.copy(d.from);
  };
  for (let i = 0; i < DRONES; i++) {
    const m = new THREE.Mesh(droneGeo, new THREE.MeshStandardMaterial({ color: RED, emissive: 0x661410, roughness: 0.3 }));
    m.castShadow = true;
    city.add(m);
    const d: Drone = { m, from: new THREE.Vector3(), t: 0, speed: 0, lift: 0, vel: new THREE.Vector3(), bounce: 0 };
    spawn(d);
    d.t = Math.random();
    drones.push(d);
  }

  // ---- state + input
  let quiet = false;
  let q = 0;
  let bounced = 0;
  let rotY = Math.PI / 4;
  let targetRotY = rotY;
  let dragX: number | null = null;
  let hover: (typeof buildings)[number] | null = null;
  const mouse = new THREE.Vector2(9, 9);
  const ray = new THREE.Raycaster();

  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse') dragX = e.clientX;
  });
  addEventListener('pointerup', () => (dragX = null));
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    const r = canvas.getBoundingClientRect();
    mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    if (dragX !== null) {
      targetRotY += (e.clientX - dragX) * 0.006;
      dragX = e.clientX;
    }
    const x = e.clientX - r.left;
    const left = x + 16 + tip.offsetWidth > r.width - 12 ? x - 16 - tip.offsetWidth : x + 16;
    tip.style.transform = `translate(${left}px, ${e.clientY - r.top}px) translateY(-50%)`;
  });
  canvas.addEventListener('pointerleave', () => mouse.set(9, 9));

  // ---- sizing: keep the city to the right of the copy on wide screens, above it on narrow ones
  function size() {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    R.setSize(w, h, false);
    const a = w / h;
    const wide = a > 1.15;
    const v = wide ? 15.5 : 21;
    Object.assign(cam, { left: -v * a, right: v * a, top: v, bottom: -v });
    cam.updateProjectionMatrix();
    // screen-right = (+x, -z), screen-up = (-x, -z) in this iso view
    const right = wide ? Math.min(9, v * a * 0.32) : 0;
    // narrow: pin the house ~200px from the top (iso world-up moves 0.816 units on screen)
    const up = wide ? 1.5 : (h / 2 - 200) / (h / (2 * v)) / 0.816;
    city.position.set(right - up, 0, -right - up);
  }
  new ResizeObserver(size).observe(canvas);
  size();

  const red = new THREE.Color(RED);
  const lime = new THREE.Color(CALM);
  const pos = new THREE.Vector3();
  const ctrl = new THREE.Vector3();
  let time = 0;

  function step(dt: number) {
    time += dt;
    q += ((quiet ? 1 : 0) - q) * (1 - Math.exp(-dt * 3));
    rotY += (targetRotY - rotY) * (1 - Math.exp(-dt * 6));
    if (dragX === null && !reduced) targetRotY += dt * 0.05;
    city.rotation.y = rotY;

    dome.scale.setScalar(Math.max(0.001, q));
    domeWire.scale.setScalar(Math.max(0.001, q));
    domeMat.opacity = q * 0.12;
    wireMat.opacity = q * 0.35 * (0.8 + Math.sin(time * 3) * 0.2);
    glow.intensity = 40 + Math.sin(time * 2) * 8;
    const pulse = (time * 0.6) % 1;
    ring.scale.setScalar(1 + pulse * 0.8);
    ringMat.opacity = 0.6 * (1 - pulse);

    let inAir = 0;
    let beams = 0;
    for (const d of drones) {
      const mat = d.m.material;
      if (d.bounce > 0) {
        d.vel.y -= dt * 2;
        d.m.position.addScaledVector(d.vel, dt);
        d.bounce -= dt;
        mat.color.lerp(lime, 0.15);
        mat.emissive.setHex(0x2a3a08);
        if (d.bounce <= 0) spawn(d);
      } else {
        d.t += dt * d.speed;
        const s = Math.min(1, d.t);
        ctrl.copy(d.from).lerp(HOME, 0.5);
        ctrl.y += d.lift;
        const a = (1 - s) * (1 - s);
        const b = 2 * (1 - s) * s;
        const c = s * s;
        pos.set(a * d.from.x + b * ctrl.x + c * HOME.x, a * d.from.y + b * ctrl.y + c * HOME.y, a * d.from.z + b * ctrl.z + c * HOME.z);
        mat.color.lerp(red, 0.1);
        mat.emissive.setHex(0x661410);
        if (q > 0.6 && pos.length() < DOME_R * q + 0.15) {
          d.vel.copy(pos).normalize().multiplyScalar(5 + Math.random() * 2);
          d.vel.y += 3;
          d.bounce = 1.4;
          bounced++;
        } else if (s >= 1) spawn(d);
        else d.m.position.copy(pos);
        inAir++;
        if (d.bounce <= 0 && q < 0.5 && s > 0.35) {
          const p = d.m.position;
          beamPos.set([p.x, p.y, p.z, HOME.x, HOME.y, HOME.z], beams * 6);
          beams++;
        }
      }
      d.m.rotation.y += dt * 4;
      d.m.rotation.x += dt * 2;
    }
    beamPos.fill(0, beams * 6);
    beamGeo.attributes.position!.needsUpdate = true;
    beamMat.opacity = 0.35 * (1 - q);
    onStats?.(inAir, bounced);
  }

  function pick() {
    ray.setFromCamera(mouse, cam);
    const hit = (ray.intersectObjects(buildings, false)[0]?.object ?? null) as (typeof buildings)[number] | null;
    if (hit === hover) return;
    if (hover) hover.material.color.setHex(0x1a1a1a);
    hover = hit;
    if (hit) {
      hit.material.color.setHex(0x24396f);
      const { name, n, who } = hit.userData as { name: string; n: number; who: string[] };
      tip.innerHTML = `<b>${name}</b> · <i>${n} trackers</i>${quiet ? ' · <s>blocked</s>' : ''}<small>${who.join(' · ')}${who.length ? ' …' : ''}</small>`;
    }
    tip.classList.toggle('show', !!hit);
    canvas.style.cursor = hit ? 'pointer' : '';
  }

  // run only while visible
  let hoverDirty = false;
  canvas.addEventListener('pointermove', () => (hoverDirty = true));
  let visible = true;
  new IntersectionObserver(([e]) => (visible = !!e?.isIntersecting)).observe(canvas);
  const clock = new THREE.Clock();
  for (let i = 0; i < 90; i++) step(1 / 30); // start mid-flight
  R.render(scene, cam);
  R.setAnimationLoop(() => {
    const dt = Math.min(clock.getDelta(), 0.1);
    if (!visible || document.hidden) return;
    if (reduced) {
      // no ambient motion: settle once after a change, then stop drawing
      if (Math.abs((quiet ? 1 : 0) - q) < 0.01 && !hoverDirty) return;
      hoverDirty = false;
      for (let i = 0; i < 6; i++) step(1 / 30);
    } else step(dt);
    pick();
    R.render(scene, cam);
  });

  return {
    setQuiet(on: boolean) {
      quiet = on;
      hoverDirty = true;
      if (hover) hover.material.color.setHex(0x1a1a1a);
      hover = null;
    },
  };
}
