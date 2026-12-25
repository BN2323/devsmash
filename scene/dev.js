// The 3D devs. Same look options as the flat art in src/art.js, built from simple shapes.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const INK = 0x1b1f3b;
const steps = new THREE.DataTexture(new Uint8Array([165, 220, 255]), 3, 1, THREE.RedFormat);
steps.minFilter = steps.magFilter = THREE.NearestFilter;
steps.needsUpdate = true;
export const toon = () => new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: steps });

const rad = d => d * Math.PI / 180;
// Collects coloured shapes, then bakes them into one mesh so a whole room is a single draw call.
export class Kit {
  parts = [];
  add(geo, color, [x = 0, y = 0, z = 0] = [], [rx = 0, ry = 0, rz = 0] = [], scale = 1) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    g.deleteAttribute('uv');
    const s = Array.isArray(scale) ? new THREE.Vector3(...scale) : new THREE.Vector3(scale, scale, scale);
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), s));
    const c = new THREE.Color(color), n = g.attributes.position.count, colors = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) c.toArray(colors, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    this.parts.push(g);
    return this;
  }
  box(color, size, at, turn) { return this.add(new THREE.BoxGeometry(...size), color, at, turn); }
  soft(color, size, at, turn, r = .06) { return this.add(new RoundedBoxGeometry(...size, 3, Math.min(r, Math.min(...size) / 2.01)), color, at, turn); }
  ball(color, r, at, scale) { return this.add(new THREE.SphereGeometry(r, 20, 14), color, at, [], scale); }
  can(color, r, h, at, turn, top = r) { return this.add(new THREE.CylinderGeometry(top, r, h, 20), color, at, turn); }
  mesh(material, shadow = true) {
    const m = new THREE.Mesh(mergeGeometries(this.parts), material);
    m.castShadow = shadow; m.receiveShadow = shadow;
    return m;
  }
}

// A hair shell: reaches `drop` degrees from the crown at the sides and leaves the face open from `line` degrees.
const shell = (kit, color, r, drop, line, y = 0) => kit.add(new THREE.SphereGeometry(r, 26, 16, 0, Math.PI * 2, 0, rad(drop)), color, [0, y, 0], [-rad(drop - line), 0, 0]);
const HAIR3D = {
  short: (k, c) => shell(k, c, .54, 90, 54),
  bun: (k, c) => shell(k, c, .54, 92, 52).ball(c, .21, [0, .62, -.1]),
  bob: (k, c) => { shell(k, c, .56, 104, 58); k.ball(c, .2, [-.43, -.16, -.05], [.7, 1.25, 1.1]).ball(c, .2, [.43, -.16, -.05], [.7, 1.25, 1.1]); },
  long: (k, c) => { shell(k, c, .55, 102, 54); k.soft(c, [.94, 1.05, .34], [0, -.42, -.3], [], .17); },
  curly: (k, c) => { shell(k, c, .5, 95, 50); for (let ring = 0; ring < 3; ring++) for (let i = 0, n = [1, 6, 9][ring]; i < n; i++) {
    const p = rad([0, 38, 72][ring]), a = i / n * Math.PI * 2, z = Math.sin(p) * Math.cos(a);
    if (ring === 2 && z > .5) continue;
    k.ball(c, .2, [Math.sin(p) * Math.sin(a) * .47, Math.cos(p) * .47 + .06, z * .47 - .03]); } },
  spiky: (k, c) => { shell(k, c, .53, 90, 52); for (const [x, z, h] of [[-.34, .1, .3], [-.14, .24, .34], [.1, .26, .36], [.33, .1, .3], [-.2, -.16, .34], [.12, -.12, .4], [0, -.36, .32], [.33, -.2, .28]])
    k.add(new THREE.ConeGeometry(.16, h, 10), c, [x * 1.1, .5 - (x * x + z * z) * .7, z], [z * 1.3, 0, -x * 1.5]); },
  pigtails: (k, c) => shell(k, c, .54, 92, 52).ball(c, .2, [-.6, -.12, -.08], [.85, 1.35, .85]).ball(c, .2, [.6, -.12, -.08], [.85, 1.35, .85]),
  beanie: (k, c, t) => { shell(k, c, .53, 104, 72); shell(k, t, .57, 72, 56, .02); k.add(new THREE.TorusGeometry(.525, .075, 10, 28), '#fff4dc', [0, .21, -.05], [Math.PI / 2 - .13, 0, 0]).ball('#fff4dc', .13, [0, .66, -.1]); },
  cap: (k, c, t) => { shell(k, c, .53, 104, 72); shell(k, t, .57, 76, 60, .02); k.can(t, .42, .05, [0, .2, .42], [.14, 0, 0]); },
  bald: () => {},
};

export function makeDev(look, art) {
  const at = (list, i) => list[Number.isInteger(i) && i >= 0 && i < list.length ? i : 0];
  const skin = at(art.SKIN, look.skin), hair = at(art.HAIR, look.hairColor), top = at(art.TOPS, look.top), other = art.TOPS[((look.top || 0) + 3) % art.TOPS.length];
  const mat = toon(), root = new THREE.Group(), head = new THREE.Group();
  const body = new Kit().add(new THREE.CapsuleGeometry(.33, .42, 6, 20), top, [0, .92, 0], [], [1.08, 1, .85]).can(skin, .13, .16, [0, 1.33, 0]).mesh(mat);
  head.position.y = 1.78;

  const k = new Kit().ball(skin, .5, [0, 0, 0], [1, .95, .95]).ball(skin, .1, [-.5, -.03, 0]).ball(skin, .1, [.5, -.03, 0]);
  (Object.hasOwn(HAIR3D, look.hair) ? HAIR3D[look.hair] : HAIR3D.short)(k, hair, other);
  const beard = look.extra === 'beard', beardColor = look.hair === 'bald' ? art.HAIR[1] : hair;
  if (beard) k.add(new THREE.SphereGeometry(.53, 26, 12, 0, Math.PI * 2, rad(101), rad(79)), beardColor, [0, .01, 0], [], [.99, .97, .97]);
  if (look.extra === 'headphones') k.add(new THREE.TorusGeometry(.6, .05, 8, 26, Math.PI), INK, [0, .02, 0]).can(other, .17, .14, [-.57, -.03, 0], [0, 0, Math.PI / 2]).can(other, .17, .14, [.57, -.03, 0], [0, 0, Math.PI / 2]);
  if (look.extra === 'glasses') { for (const s of [-1, 1]) k.add(new THREE.TorusGeometry(.125, .02, 8, 22), INK, [s * .17, .01, .47], [0, s * .3, 0]); k.box(INK, [.1, .025, .025], [0, .02, .49]); }
  head.add(k.mesh(mat));

  // Faces skip outlines so small features stay clean.
  const flat = new THREE.MeshBasicMaterial({ vertexColors: true });
  flat.userData.outlineParameters = { visible: false };
  const face = kit => { const m = kit.mesh(flat, false); head.add(m); return m; };
  face(new Kit().ball('#f08c7c', .075, [-.29, -.1, .38], [1, .7, .35]).ball('#f08c7c', .075, [.29, -.1, .38], [1, .7, .35]));
  const eyes = face(new Kit().ball(INK, .058, [-.17, 0, .455], [1, 1.35, .5]).ball(INK, .058, [.17, 0, .455], [1, 1.35, .5]).ball('#fff', .018, [-.15, .035, .485]).ball('#fff', .018, [.19, .035, .485]));
  const mz = beard ? .515 : .46, arc = new THREE.TorusGeometry(.075, .016, 6, 14, Math.PI);
  const mouths = {
    idle: face(new Kit().add(arc, beard ? '#fff1e6' : INK, [0, -.13, mz], [0, 0, Math.PI])),
    working: face(new Kit().box(beard ? '#fff1e6' : INK, [.11, .025, .02], [0, -.17, mz])),
    done: face(new Kit().ball('#7c2438', .1, [0, -.18, mz - .015], [1, .85, .4]).ball('#ff9d9d', .05, [0, -.225, mz + .01], [1, .6, .5])),
    error: face(new Kit().add(arc, beard ? '#fff1e6' : INK, [0, -.21, mz])),
  };
  const sweat = face(new Kit().ball('#8fd3ff', .07, [.46, .26, .3], [.8, 1.3, .8]));

  const arms = [-1, 1].map(s => {
    const arm = new THREE.Group();
    arm.position.set(s * .37, 1.16, 0);
    arm.add(new Kit().add(new THREE.CapsuleGeometry(.105, .34, 4, 12), top, [0, -.2, 0]).ball(skin, .115, [0, -.5, 0]).mesh(mat));
    return arm;
  });
  root.add(body, head, ...arms);
  return { root, head, eyes, mouths, sweat, arms, mat, flat, blink: Math.random() * 4, phase: Math.random() * 6 };
}

export function poseDev(d, state, t, dt, still) {
  const ease = 1 - Math.exp(-dt * 10), go = (o, key, to) => { o[key] += (to - o[key]) * (still ? 1 : ease); };
  if (still) t = 0;
  for (const [k, m] of Object.entries(d.mouths)) m.visible = k === state;
  d.sweat.visible = state === 'error';
  d.blink -= dt;
  if (d.blink < -.13) d.blink = 2 + Math.random() * 4;
  d.eyes.scale.y = d.blink < 0 && !still ? .1 : 1;
  const w = t + d.phase, up = state === 'done';
  go(d.root.position, 'y', up ? .12 + Math.abs(Math.sin(w * 5)) * .22 : 0);
  d.arms.forEach((a, i) => {
    const s = i ? 1 : -1;
    go(a.rotation, 'x', up ? -2.75 + Math.sin(w * 10) * .15 : state === 'working' ? -1.2 - Math.max(0, Math.sin(w * 17 + i * Math.PI)) * .28 : state === 'error' ? -1.9 : -1.12);
    go(a.rotation, 'z', up ? s * .45 : state === 'error' ? -s * .35 : -s * .12);
  });
  go(d.head.rotation, 'x', state === 'working' ? .17 + Math.sin(w * 3) * .04 : state === 'error' ? .22 : up ? -.12 : Math.sin(w * .9) * .03);
  go(d.head.rotation, 'y', state === 'idle' ? Math.sin(w * .45) * .4 : state === 'error' ? Math.sin(w * 4) * .12 : 0);
  go(d.head.position, 'y', 1.78 + Math.sin(w * 1.7) * .012);
}
