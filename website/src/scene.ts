import * as THREE from 'three';

/**
 * The hero "privacy core": a glowing core inside a geodesic cage and a fresnel shield.
 * Data packets stream in from the dark — cyan/green ones (essential traffic) pass through,
 * red ones (trackers) strike the shield, which ripples where they hit.
 */

const MAX_HITS = 10;

const shieldVert = /* glsl */ `
varying vec3 vNormal; varying vec3 vView; varying vec3 vPos;
void main(){
  vNormal = normalize(normalMatrix * normal);
  vPos = normalize(position);
  vec4 mv = modelViewMatrix * vec4(position,1.0);
  vView = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}`;

const shieldFrag = /* glsl */ `
uniform float uTime; uniform vec3 uA; uniform vec3 uB; uniform float uBase;
uniform vec4 uHits[${MAX_HITS}];
varying vec3 vNormal; varying vec3 vView; varying vec3 vPos;
void main(){
  float f = pow(1.0 - abs(dot(vNormal, vView)), 2.6);
  float hex = abs(sin(vPos.x*18.0+uTime*.4)*sin(vPos.y*18.0)*sin(vPos.z*18.0-uTime*.3));
  float hit = 0.0;
  for(int i=0;i<${MAX_HITS};i++){
    vec4 h = uHits[i];
    if(h.w <= 0.0) continue;
    float d = acos(clamp(dot(vPos, h.xyz), -1.0, 1.0));
    float ring = (1.0 - h.w) * 0.9;
    hit += h.w * smoothstep(0.12, 0.0, abs(d - ring)) * 0.6;
    hit += h.w * h.w * smoothstep(0.22, 0.0, d) * 0.45;
  }
  vec3 col = mix(uA, uB, vPos.y*.5+.5);
  float a = f * uBase + hex * 0.035 * f + hit * 0.9;
  vec3 c = col * (f + 0.15) + vec3(1.0,0.3,0.42) * hit;
  gl_FragColor = vec4(c, clamp(a, 0.0, 1.0));
}`;

const coreFrag = /* glsl */ `
uniform float uTime; uniform vec3 uA; uniform vec3 uB;
varying vec3 vNormal; varying vec3 vView; varying vec3 vPos;
void main(){
  float f = pow(1.0 - abs(dot(vNormal, vView)), 1.6);
  float bands = 0.5 + 0.5*sin(vPos.y*14.0 - uTime*2.0);
  vec3 col = mix(uA, uB, f);
  gl_FragColor = vec4(col * (0.35 + f*1.4 + bands*0.12), 0.55 + f*0.45);
}`;

const pointsVert = /* glsl */ `
attribute float aSize; attribute vec3 aColor; attribute float aAlpha;
varying vec3 vColor; varying float vAlpha; uniform float uPR;
void main(){
  vColor = aColor; vAlpha = aAlpha;
  vec4 mv = modelViewMatrix * vec4(position,1.0);
  gl_PointSize = aSize * uPR * (12.0 / -mv.z);
  gl_Position = projectionMatrix * mv;
}`;

const pointsFrag = /* glsl */ `
varying vec3 vColor; varying float vAlpha;
void main(){
  vec2 p = gl_PointCoord - 0.5;
  float d = length(p);
  float a = smoothstep(0.5, 0.0, d);
  a = a*a;
  gl_FragColor = vec4(vColor * (1.0 + a), a * vAlpha);
}`;

interface Packet {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  tracker: boolean;
  life: number;
}

export interface SceneHandle {
  setScroll(p: number): void;
  setPointer(x: number, y: number): void;
  burst(): void;
  dispose(): void;
}

export function createScene(canvas: HTMLCanvasElement, reduced: boolean): SceneHandle | null {
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  } catch {
    return null;
  }
  const pr = Math.min(window.devicePixelRatio || 1, 2);
  renderer.setPixelRatio(pr);
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 200);
  camera.position.set(0, 0, 10);

  const A = new THREE.Color('#22d3ee');
  const B = new THREE.Color('#a78bfa');
  const root = new THREE.Group();
  scene.add(root);
  const core = new THREE.Group();
  root.add(core);

  // --- core sphere
  const coreUniforms = { uTime: { value: 0 }, uA: { value: A }, uB: { value: B } };
  const coreMesh = new THREE.Mesh(
    new THREE.IcosahedronGeometry(1.05, 5),
    new THREE.ShaderMaterial({ vertexShader: shieldVert, fragmentShader: coreFrag, uniforms: coreUniforms, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
  );
  core.add(coreMesh);

  // --- geodesic cage
  const cage = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(1.6, 1)),
    new THREE.LineBasicMaterial({ color: B, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending }),
  );
  core.add(cage);
  const cage2 = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.OctahedronGeometry(1.95, 0)),
    new THREE.LineBasicMaterial({ color: A, transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending }),
  );
  core.add(cage2);

  // --- shield
  const hits = Array.from({ length: MAX_HITS }, () => new THREE.Vector4(0, 1, 0, 0));
  const shieldUniforms = { uTime: { value: 0 }, uA: { value: A }, uB: { value: B }, uBase: { value: 0.55 }, uHits: { value: hits } };
  const SHIELD_R = 2.5;
  const shield = new THREE.Mesh(
    new THREE.SphereGeometry(SHIELD_R, 96, 64),
    new THREE.ShaderMaterial({ vertexShader: shieldVert, fragmentShader: shieldFrag, uniforms: shieldUniforms, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
  );
  core.add(shield);
  let hitIdx = 0;
  const addHit = (dir: THREE.Vector3) => {
    hits[hitIdx].set(dir.x, dir.y, dir.z, 1);
    hitIdx = (hitIdx + 1) % MAX_HITS;
  };

  // --- orbit rings
  const rings: THREE.LineLoop[] = [];
  for (let i = 0; i < 3; i++) {
    const g = new THREE.BufferGeometry().setFromPoints(
      Array.from({ length: 160 }, (_, k) => {
        const a = (k / 160) * Math.PI * 2;
        const r = 3.1 + i * 0.55;
        return new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, 0);
      }),
    );
    const ring = new THREE.LineLoop(g, new THREE.LineDashedMaterial({ color: i === 1 ? B : A, transparent: true, opacity: 0.22 - i * 0.04, dashSize: 0.18, gapSize: 0.12 }));
    ring.computeLineDistances();
    ring.rotation.set(Math.PI / 2 + (i - 1) * 0.45, i * 0.6, 0);
    core.add(ring);
    rings.push(ring);
  }

  // --- point systems (stars + packets) share a shader
  const mkPoints = (count: number) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    g.setAttribute('aColor', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    g.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(count), 1));
    g.setAttribute('aAlpha', new THREE.BufferAttribute(new Float32Array(count), 1));
    const m = new THREE.ShaderMaterial({ vertexShader: pointsVert, fragmentShader: pointsFrag, uniforms: { uPR: { value: pr } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    return new THREE.Points(g, m);
  };

  const STARS = reduced ? 500 : 1400;
  const stars = mkPoints(STARS);
  {
    const p = stars.geometry.getAttribute('position') as THREE.BufferAttribute;
    const c = stars.geometry.getAttribute('aColor') as THREE.BufferAttribute;
    const s = stars.geometry.getAttribute('aSize') as THREE.BufferAttribute;
    const al = stars.geometry.getAttribute('aAlpha') as THREE.BufferAttribute;
    const tmp = new THREE.Color();
    for (let i = 0; i < STARS; i++) {
      const r = 6 + Math.random() * 40;
      const th = Math.random() * Math.PI * 2;
      const ph = Math.acos(2 * Math.random() - 1);
      p.setXYZ(i, r * Math.sin(ph) * Math.cos(th), r * Math.sin(ph) * Math.sin(th) * 0.6, r * Math.cos(ph) - 10);
      tmp.copy(Math.random() < 0.5 ? A : B).lerp(new THREE.Color('#ffffff'), Math.random() * 0.6);
      c.setXYZ(i, tmp.r, tmp.g, tmp.b);
      s.setX(i, 0.6 + Math.random() * 1.8);
      al.setX(i, 0.15 + Math.random() * 0.5);
    }
  }
  scene.add(stars);

  const PACKETS = reduced ? 40 : 170;
  const packetPts = mkPoints(PACKETS);
  core.add(packetPts);
  const RED = new THREE.Color('#ff4d6d');
  const GREEN = new THREE.Color('#34d399');
  const packets: Packet[] = [];
  const spawn = (pk?: Packet): Packet => {
    const dir = new THREE.Vector3().randomDirection();
    const r = 9 + Math.random() * 7;
    const pos = dir.clone().multiplyScalar(r);
    pos.y *= 0.55;
    const tangent = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0)).normalize();
    const vel = pos.clone().normalize().multiplyScalar(-(1.6 + Math.random() * 1.8)).addScaledVector(tangent, (Math.random() - 0.5) * 1.6);
    const p = pk ?? ({} as Packet);
    p.pos = pos;
    p.vel = vel;
    p.tracker = Math.random() < 0.45;
    p.life = 0;
    return p;
  };
  for (let i = 0; i < PACKETS; i++) {
    const p = spawn();
    p.pos.multiplyScalar(0.3 + Math.random() * 0.9); // pre-distribute
    packets.push(p);
  }

  // --- interaction state
  const pointer = new THREE.Vector2();
  const look = new THREE.Vector2();
  let scroll = 0;
  let burstT = 0;

  const resize = () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  resize();
  window.addEventListener('resize', resize);

  const clock = new THREE.Clock();
  let raf = 0;
  let running = true;
  const pAttr = packetPts.geometry.getAttribute('position') as THREE.BufferAttribute;
  const cAttr = packetPts.geometry.getAttribute('aColor') as THREE.BufferAttribute;
  const sAttr = packetPts.geometry.getAttribute('aSize') as THREE.BufferAttribute;
  const aAttr = packetPts.geometry.getAttribute('aAlpha') as THREE.BufferAttribute;
  const tmpC = new THREE.Color();

  const frame = () => {
    if (!running) return;
    raf = requestAnimationFrame(frame);
    const dt = Math.min(clock.getDelta(), 0.05);
    const t = clock.elapsedTime;
    coreUniforms.uTime.value = t;
    shieldUniforms.uTime.value = t;

    // decay hits
    for (const h of hits) if (h.w > 0) h.w = Math.max(0, h.w - dt * 0.9);
    burstT = Math.max(0, burstT - dt);
    shieldUniforms.uBase.value = 0.55 + burstT * 1.2;

    const speed = reduced ? 0.2 : 1;
    cage.rotation.y += dt * 0.18 * speed;
    cage.rotation.x += dt * 0.07 * speed;
    cage2.rotation.y -= dt * 0.12 * speed;
    cage2.rotation.z += dt * 0.05 * speed;
    rings.forEach((r, i) => (r.rotation.z += dt * (0.1 + i * 0.05) * (i % 2 ? -1 : 1) * speed));
    coreMesh.scale.setScalar(1 + Math.sin(t * 2.2) * 0.025 + burstT * 0.15);
    stars.rotation.y += dt * 0.012 * speed;

    // packets
    for (let i = 0; i < PACKETS; i++) {
      const p = packets[i];
      p.life += dt;
      // gentle attraction toward the core (curving paths)
      const d = p.pos.length();
      p.vel.addScaledVector(p.pos, (-0.35 * dt) / Math.max(d, 0.5));
      p.pos.addScaledVector(p.vel, dt * speed);
      const nd = p.pos.length();
      if (p.tracker && nd < SHIELD_R) {
        addHit(p.pos.clone().normalize());
        spawn(p);
      } else if (!p.tracker && nd < 0.9) {
        spawn(p);
      } else if (nd > 20) spawn(p);
      pAttr.setXYZ(i, p.pos.x, p.pos.y, p.pos.z);
      tmpC.copy(p.tracker ? RED : i % 3 === 0 ? GREEN : A);
      cAttr.setXYZ(i, tmpC.r, tmpC.g, tmpC.b);
      sAttr.setX(i, p.tracker ? 2.6 : 2.0);
      aAttr.setX(i, Math.min(1, p.life * 1.5) * (p.tracker ? 1 : 0.85));
    }
    pAttr.needsUpdate = cAttr.needsUpdate = sAttr.needsUpdate = aAttr.needsUpdate = true;

    // pointer parallax + scroll choreography
    look.lerp(pointer, 0.05);
    root.rotation.y = look.x * 0.35;
    root.rotation.x = -look.y * 0.22;
    const wide = window.innerWidth > 960;
    const heroX = wide ? 2.6 : 0;
    const s = Math.min(scroll, 1.5);
    root.position.x = heroX - s * (wide ? 4.4 : 0);
    root.position.y = (wide ? 0 : -1.2) + s * 1.2;
    root.position.z = -s * 6;
    camera.position.y = -s * 0.8;
    camera.lookAt(0, 0, 0);
    renderer.render(scene, camera);
  };
  frame();

  const onVis = () => {
    if (document.hidden) {
      running = false;
      cancelAnimationFrame(raf);
    } else if (!running) {
      running = true;
      clock.getDelta();
      frame();
    }
  };
  document.addEventListener('visibilitychange', onVis);

  return {
    setScroll(p) {
      scroll = p;
    },
    setPointer(x, y) {
      pointer.set(x, y);
    },
    burst() {
      burstT = 1;
      for (let i = 0; i < 6; i++) addHit(new THREE.Vector3().randomDirection());
    },
    dispose() {
      running = false;
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', onVis);
      renderer.dispose();
    },
  };
}
