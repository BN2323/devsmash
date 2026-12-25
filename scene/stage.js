// The 3D studio. app.js owns the state; this only draws it.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { OutlineEffect } from 'three/addons/effects/OutlineEffect.js';
import { INK, makeDev, poseDev } from './dev.js';
import { DEPTH, GAP, WALL, WIDTH, makeRoom, makeVacant } from './rooms.js';

const COLS = 4, STEP = 2.5, RISER = 1.1;
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const outline = r => new OutlineEffect(r, { defaultThickness: .0026, defaultColor: new THREE.Color(INK).toArray() });
const lights = (scene, shadow) => {
  scene.add(new THREE.HemisphereLight('#ffffff', '#b9a4c9', 1.7));
  const sun = new THREE.DirectionalLight('#fff3dc', 2.1);
  sun.position.set(9, 20, 15);
  if (shadow) {
    sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.0006; sun.shadow.normalBias = .04;
    Object.assign(sun.shadow.camera, { left: -17, right: 17, top: 17, bottom: -17, near: 1, far: 70 });
  }
  scene.add(sun);
};
function dispose(root) { root.traverse(o => { o.geometry?.dispose(); if (o.material) { o.material.map?.dispose(); o.material.dispose(); } }); }

function createStage(canvas, art, { onPick, onHire }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  const effect = outline(renderer), scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(26, 1, 1, 200);
  lights(scene, true);
  const controls = new OrbitControls(camera, canvas);
  Object.assign(controls, { enablePan: false, enableDamping: !still, minPolarAngle: .55, maxPolarAngle: 1.35, minAzimuthAngle: -.6, maxAzimuthAngle: 1.1 });
  let world = new THREE.Group(), seats = new Map(), corners = [], flying = [], bits = [], last = 0, clock = 0, moved = false;
  scene.add(world);
  controls.addEventListener('start', () => { moved = true; });

  function sign(text) {
    const c = document.createElement('canvas'), x = c.getContext('2d'), font = '800 110px Grandstander, "Khmer OS", "Noto Sans Khmer", sans-serif';
    x.font = font;
    const w = Math.min(1500, Math.ceil(x.measureText(text).width) + 130);
    c.width = w; c.height = 200;
    x.fillStyle = '#e4572e'; x.fillRect(0, 0, w, 200);
    x.fillStyle = '#fff'; x.font = font; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, w / 2, 110, w - 90);
    const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
    const width = w / 200 * 1.35, side = new THREE.MeshBasicMaterial({ color: '#a83a1b' });
    const board = new THREE.Mesh(new THREE.BoxGeometry(width, 1.35, .25), [side, side, side, side, new THREE.MeshBasicMaterial({ map }), side]);
    const g = new THREE.Group(), post = new THREE.MeshBasicMaterial({ color: '#5d4458' });
    for (const s of [-1, 1]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(.08, .08, .9), post); p.position.set(s * width * .32, -.9, -.05); g.add(p); }
    g.add(board);
    return { g, width };
  }

  // devs: [{ id, look, wide, label, bubble }]. vacant: the label element for the empty desk.
  function setTeam(devs, vacant, name) {
    scene.remove(world);
    world.traverse(o => { if (Array.isArray(o.material)) { o.material.forEach(m => { m.map?.dispose(); m.dispose(); }); o.material = null; } });
    dispose(world);
    world = new THREE.Group(); scene.add(world); seats = new Map(); corners = []; flying = []; bits = [];
    const rows = [[]]; let used = 0;
    for (const d of [...devs, { vacant: true, label: vacant }]) {
      const span = d.wide ? 2 : 1;
      if (used + span > COLS) { rows.push([]); used = 0; }
      rows.at(-1).push({ ...d, col: used, span }); used += span;
    }
    const full = COLS * WIDTH + (COLS - 1) * GAP;
    rows.forEach((row, r) => row.forEach(d => {
      const spare = COLS - row.reduce((n, o) => n + o.span, 0); // centre a short last row
      const height = RISER + (rows.length - 1 - r) * STEP + .2;
      const made = d.vacant ? makeVacant(height) : makeRoom(d.look.room, art.WALLS[d.look.room] || art.WALLS.spare, d.wide, height);
      const x = -full / 2 + (d.col + spare / 2) * (WIDTH + GAP) + made.width / 2, y = (rows.length - 1 - r) * STEP, z = (r - (rows.length - 1) / 2) * (DEPTH + .12);
      made.room.position.set(x, y, z);
      const seat = { ...d, ...made, pos: new THREE.Vector3(x, y, z), state: 'idle', lit: 0 };
      if (!d.vacant) { seat.dev = makeDev(d.look, art); seat.dev.seat = new THREE.Group(); seat.dev.seat.position.set(0, 0, -.35); seat.dev.seat.add(seat.dev.root); made.room.add(seat.dev.seat); }
      made.room.traverse(o => { o.userData.id = d.vacant ? '+' : d.id; });
      world.add(made.room);
      seats.set(d.vacant ? '+' : d.id, seat);
      for (const sx of [-1, 1]) for (const [cy, cz] of [[y - RISER, z + DEPTH / 2], [y + WALL, z - DEPTH / 2]]) corners.push(new THREE.Vector3(x + sx * made.width / 2, cy, cz));
    }));
    const s = sign(name), top = (rows.length - 1) * STEP + WALL + 1.35, back = -(rows.length - 1) / 2 * (DEPTH + .12) - DEPTH / 2;
    s.g.position.set(0, top, back); world.add(s.g);
    corners.push(new THREE.Vector3(0, top + .8, back));
    moved = false; fit();
  }

  function fit() {
    const { clientWidth: w, clientHeight: h } = canvas.parentElement;
    if (!w || !h || !corners.length) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
    if (moved) return;
    const dir = new THREE.Vector3().setFromSphericalCoords(1, 1.02, .27), right = new THREE.Vector3(), up = new THREE.Vector3(), v = new THREE.Vector3();
    controls.target.set(0, 1, 0);
    let dist = 40;
    for (let i = 0; i < 14; i++) {
      camera.position.copy(controls.target).addScaledVector(dir, dist); camera.lookAt(controls.target); camera.updateMatrixWorld();
      let x0 = 9, x1 = -9, y0 = 9, y1 = -9;
      for (const c of corners) { v.copy(c).project(camera); x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y); }
      const half = Math.tan(camera.fov * Math.PI / 360) * dist;
      right.setFromMatrixColumn(camera.matrixWorld, 0); up.setFromMatrixColumn(camera.matrixWorld, 1);
      controls.target.addScaledVector(right, (x0 + x1) / 2 * half * camera.aspect).addScaledVector(up, (y0 + y1) / 2 * half);
      dist *= Math.max((x1 - x0) / 1.9, (y1 - y0) / 1.86);
    }
    camera.position.copy(controls.target).addScaledVector(dir, dist);
    controls.minDistance = dist * .3; controls.maxDistance = dist * 1.25; controls.update();
  }

  const headOf = id => seats.get(id)?.pos.clone().add(new THREE.Vector3(0, 2.1, 0));
  function throwPlane(from, to) {
    const a = headOf(from), b = headOf(to);
    if (!a || !b || still) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, .5, -.34, .06, -.36, 0, 0, -.3, 0, 0, .5, 0, 0, -.3, .34, .06, -.36, 0, 0, .5, 0, -.2, -.33, 0, 0, -.3], 3)); g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: '#ffffff', side: THREE.DoubleSide }));
    m.material.userData.outlineParameters = { visible: false }; m.scale.setScalar(.85); world.add(m);
    flying.push({ m, t: 0, path: new THREE.QuadraticBezierCurve3(a, a.clone().lerp(b, .5).add(new THREE.Vector3(0, 2.6, .6)), b) });
  }
  function burst(seat) {
    if (still) return;
    const n = 46, m = new THREE.InstancedMesh(new THREE.BoxGeometry(.11, .15, .02), new THREE.MeshBasicMaterial(), n);
    m.material.userData.outlineParameters = { visible: false }; m.frustumCulled = false;
    const list = Array.from({ length: n }, (_, i) => { m.setColorAt(i, new THREE.Color(art.TOPS[i % art.TOPS.length])); const a = Math.random() * 6.28, s = 1 + Math.random() * 1.8; return { v: new THREE.Vector3(Math.cos(a) * s, 4 + Math.random() * 2.5, Math.sin(a) * s), r: Math.random() * 6 }; });
    world.add(m); bits.push({ m, list, o: seat.pos.clone().add(new THREE.Vector3(0, 2.2, 0)), t: 0 });
  }

  function update(id, state, picked) {
    const s = seats.get(id);
    if (!s) return;
    if (state === 'done' && s.state !== 'done') burst(s);
    s.state = state; s.base.material.color.set(picked ? '#ffcf4a' : '#5d4458');
  }

  const p = new THREE.Vector3(), q = new THREE.Vector3(), dim = new THREE.Color('#8288b4'), white = new THREE.Color('#fff'), o3 = new THREE.Object3D();
  const place = (el, v, w, h) => { v.project(camera); el.style.transform = `translate(-50%, -50%) translate(${((v.x + 1) / 2 * w).toFixed(1)}px, ${((1 - v.y) / 2 * h).toFixed(1)}px)`; };
  function frame(now) {
    requestAnimationFrame(frame);
    if (document.hidden || !seats.size || !canvas.clientWidth || document.body.matches('.coding, .gitting')) return; // nobody can see it
    const active = flying.length || bits.length || [...seats.values()].some(s => s.state !== 'idle');
    if (now - last < (!document.hasFocus() ? 66 : active || controls.state !== -1 ? 15 : 32)) return; // half speed when nothing is happening
    const dt = Math.min(.1, (now - last) / 1000); last = now; clock += dt;
    controls.update();
    const w = canvas.clientWidth, h = canvas.clientHeight;
    for (const [id, s] of seats) {
      if (s.dev) {
        poseDev(s.dev, s.state, clock, dt, still);
        const want = s.state === 'idle' ? (id === hover ? .55 : 0) : 1; s.lit += (want - s.lit) * (still ? 1 : 1 - Math.exp(-dt * 6));
        for (const m of [s.mat, s.dev.mat]) m.color.lerpColors(dim, white, m === s.dev.mat ? .35 + s.lit * .65 : s.lit);
        s.glowMat.color.setScalar(.6 + s.lit * .4 - (s.state === 'working' && Math.sin(clock * 9 + s.dev.phase) > .6 ? .12 : 0));
        s.beam.material.opacity = (s.state === 'working' || s.state === 'done' ? .17 : 0) * s.lit;
        place(s.bubble, p.copy(s.pos).add(q.set(0, 2.75, -.2)), w, h);
      }
      place(s.label, p.copy(s.pos).add(q.set(0, .02, DEPTH / 2 + .05)), w, h);
      const a = p.copy(s.pos).add(q.set(-s.width / 2, 0, DEPTH / 2)).project(camera).x, b = p.copy(s.pos).add(q.set(s.width / 2, 0, DEPTH / 2)).project(camera).x;
      const px = (b - a) / 2 * w; s.label.style.width = `${Math.max(64, Math.min(px - 12, 260)).toFixed(0)}px`; s.label.classList.toggle('compact', px < 165);
      if (s.bubble) s.bubble.style.maxWidth = `${Math.max(90, px).toFixed(0)}px`;
    }
    flying = flying.filter(f => {
      f.t += dt / 1.15; const t = Math.min(1, f.t), e = t * t * (3 - 2 * t);
      f.path.getPoint(e, f.m.position); f.m.lookAt(f.path.getPoint(Math.min(1, e + .02), p).addScaledVector(f.path.getTangent(e, q), .1));
      if (f.t >= 1) { world.remove(f.m); dispose(f.m); return false; } return true;
    });
    bits = bits.filter(b => {
      b.t += dt;
      b.list.forEach((x, i) => { o3.position.copy(b.o).addScaledVector(x.v, b.t); o3.position.y -= 4.6 * b.t * b.t; o3.rotation.set(x.r + b.t * 7, x.r * 2 + b.t * 5, 0); o3.scale.setScalar(Math.max(0, Math.min(1, (2 - b.t) * 2))); o3.updateMatrix(); b.m.setMatrixAt(i, o3.matrix); });
      b.m.instanceMatrix.needsUpdate = true;
      if (b.t > 2) { world.remove(b.m); dispose(b.m); b.m.dispose(); return false; } return true;
    });
    effect.render(scene, camera);
  }

  const ray = new THREE.Raycaster(), mouse = new THREE.Vector2(); let hover = null, down = null;
  const hit = e => { const r = canvas.getBoundingClientRect(); mouse.set((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2); ray.setFromCamera(mouse, camera); return ray.intersectObject(world, true).find(x => x.object.userData.id)?.object.userData.id || null; };
  canvas.addEventListener('pointermove', e => { if (e.buttons) return; hover = hit(e); canvas.style.cursor = hover ? 'pointer' : 'grab'; });
  canvas.addEventListener('pointerleave', () => { hover = null; });
  canvas.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; });
  canvas.addEventListener('pointerup', e => { if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return; const id = hit(e); if (id === '+') onHire(); else if (id) onPick(id); });
  new ResizeObserver(fit).observe(canvas.parentElement);
  requestAnimationFrame(frame);
  return { setTeam, update, throwPlane, reset() { moved = false; fit(); } };
}

// Head-and-shoulders pictures for the side panel and forms, drawn once per look.
let booth;
const shots = new Map();
function portrait(look, art) {
  const key = JSON.stringify([look.skin, look.hair, look.hairColor, look.top, look.extra]);
  if (shots.has(key)) return shots.get(key);
  if (!booth) {
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.setSize(240, 250); renderer.setClearColor('#000000', 0);
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(24, 240 / 250, .1, 50);
    lights(scene); camera.position.set(1.1, 2.2, 4.6); camera.lookAt(0, 1.72, 0);
    booth = { renderer, scene, camera, effect: new OutlineEffect(renderer, { defaultThickness: .006, defaultColor: new THREE.Color(INK).toArray() }) };
  }
  const d = makeDev(look, art); poseDev(d, 'idle', 0, 0, true); d.head.rotation.y = .1;
  booth.scene.add(d.root); booth.renderer.clear(); booth.effect.render(booth.scene, booth.camera);
  const url = booth.renderer.domElement.toDataURL();
  booth.scene.remove(d.root); dispose(d.root); shots.set(key, url);
  return url;
}

window.Stage3D = { createStage, portrait };
