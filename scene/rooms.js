// Furniture for each kind of room. x runs left to right, z runs from the back wall to the front edge.
import * as THREE from 'three';
import { Kit, INK, toon } from './dev.js';

export const DEPTH = 4.4, WIDTH = 4.6, GAP = .3, WALL = 2.5;
const BACK = -DEPTH / 2 + .12;
const WOOD = '#c98f57', DARK = '#3a3f63', RED = '#e4572e', GOLD = '#f2b134', TEAL = '#2a9d8f', BLUE = '#4a7bd0', PURPLE = '#8a5fc4', PINK = '#d65a8c', GREEN = '#4f9d5d', WHITE = '#fdfcf5';

const plant = (k, x, z) => { k.can('#d9703f', .2, .42, [x, .21, z], [], .27); for (let i = 0; i < 6; i++) { const a = i * 1.05; k.ball(GREEN, .2, [x + Math.cos(a) * .2, .82 + (i % 3) * .17, z + Math.sin(a) * .2], [.55, 1.7, .55]); } };
const shelf = (k, x, y, w = 1.3) => k.box(WOOD, [w, .08, .34], [x, y, BACK + .17]);
const books = (k, x, y, colors) => colors.forEach((c, i) => k.box(c, [.12, .4 + (i % 3) * .07, .24], [x + i * .14, y + .24 + (i % 3) * .035, BACK + .17]));
const windowPane = (k, g, x, y) => { k.box(WHITE, [1.05, 1.05, .08], [x, y, BACK]); g.box('#2c4675', [.9, .9, .04], [x, y, BACK + .04]); g.ball('#fff0c2', .13, [x + .2, y + .2, BACK + .06], [1, 1, .2]); k.box(WHITE, [.06, .9, .06], [x, y, BACK + .06]).box(WHITE, [.9, .06, .06], [x, y, BACK + .06]); };
const board = (k, x, y, w, h, frame, face) => k.box(frame, [w, h, .07], [x, y, BACK]).box(face, [w - .14, h - .14, .04], [x, y, BACK + .04]);
const speaker = (k, x, z) => { k.soft(DARK, [.72, 1.65, .6], [x, .83, z]); k.can('#8a8fb8', .17, .06, [x, 1.3, z + .31], [Math.PI / 2, 0, 0]).can('#8a8fb8', .26, .06, [x, .65, z + .31], [Math.PI / 2, 0, 0]).can(INK, .1, .08, [x, .65, z + .32], [Math.PI / 2, 0, 0]); };

const FURNISH = {
  producer(k, g) {
    board(k, -2.5, 1.55, 2.9, 1.35, '#b4b9c9', WHITE);
    k.box('#b4b9c9', [.04, 1.2, .03], [-2.95, 1.55, BACK + .07]).box('#b4b9c9', [.04, 1.2, .03], [-2.05, 1.55, BACK + .07]);
    [[-3.65, 1.95, GOLD], [-3.3, 1.65, '#ee8a80'], [-3.6, 1.25, '#8fd0a5'], [-2.7, 1.9, '#8fbdf0'], [-2.4, 1.45, GOLD], [-1.75, 1.95, '#8fd0a5'], [-1.4, 1.6, '#c5a3ea']].forEach(([x, y, c]) => k.box(c, [.27, .25, .03], [x, y, BACK + .08]));
    windowPane(k, g, 1.75, 1.6);
    shelf(k, 3.4, 1.35, 1.8); books(k, 3.65, 1.35, [RED, BLUE, TEAL, GOLD]);
    k.can('#f7c843', .1, .08, [2.95, 1.43, BACK + .17]).can('#f7c843', .04, .2, [2.95, 1.55, BACK + .17]).can('#f7c843', .09, .26, [2.95, 1.76, BACK + .17], [], .17);
    k.soft('#d65a5a', [1.9, .42, .85], [3.2, .3, -1.45], [], .12).soft('#d65a5a', [1.9, .6, .26], [3.2, .62, -1.8], [], .12).soft('#c24a4a', [.26, .6, .85], [2.2, .38, -1.45], [], .1).soft('#c24a4a', [.26, .6, .85], [4.2, .38, -1.45], [], .1);
    plant(k, -4.2, .9);
  },
  design(k) {
    board(k, -1.1, 1.6, 1.7, 1.15, '#8c5a44', WOOD);
    k.box('#fff7dd', [.4, .36, .03], [-1.55, 1.85, BACK + .07]).box('#9fc3ea', [.36, .3, .03], [-.6, 1.4, BACK + .07]).ball(RED, .06, [-.5, 1.9, BACK + .1]);
    for (let i = 0; i < 6; i++) k.box(RED, [.12, .035, .02], [-1.4 + i * .16, 1.4 + i * .08, BACK + .07], [0, 0, .5]);
    shelf(k, 1.35, 1.55); books(k, .95, 1.55, [BLUE, GOLD, TEAL, RED, PURPLE]);
    const die = [1.55, .42, -1.1]; k.soft('#ffffff', [.8, .8, .8], die, [0, .4, 0], .13);
    const pip = (x, y, z) => { const v = new THREE.Vector3(x, y, z).applyAxisAngle(new THREE.Vector3(0, 1, 0), .4); k.ball(INK, .075, [die[0] + v.x, die[1] + v.y, die[2] + v.z]); };
    pip(0, .38, 0); for (const s of [-1, 0, 1]) pip(s * .2, s * .2, .38); pip(.38, .18, .18); pip(.38, -.18, -.18);
  },
  gameplay(k, g) {
    board(k, -1.1, 1.65, 1.5, 1.05, INK, WHITE);
    k.soft(PURPLE, [.85, .4, .06], [-1.1, 1.68, BACK + .08], [], .03).ball(PURPLE, .2, [-1.45, 1.52, BACK + .08], [1, 1.2, .2]).ball(PURPLE, .2, [-.75, 1.52, BACK + .08], [1, 1.2, .2]).box('#fff', [.22, .06, .04], [-1.33, 1.7, BACK + .12]).box('#fff', [.06, .22, .04], [-1.33, 1.7, BACK + .12]).ball(GOLD, .05, [-.8, 1.7, BACK + .12]);
    const x = 1.5, z = -1.35; k.soft(RED, [.95, 1, .85], [x, .5, z]).soft(RED, [.95, 1.15, .5], [x, 1.5, z - .17]).soft(GOLD, [.95, .26, .62], [x, 2.14, z - .1]).box(INK, [.95, .08, .42], [x, 1.03, z + .28], [.2, 0, 0]);
    k.can('#ddd', .025, .16, [x - .22, 1.14, z + .3]).ball(RED, .07, [x - .22, 1.25, z + .3]).ball('#7df0b2', .05, [x + .12, 1.08, z + .33]).ball(GOLD, .05, [x + .28, 1.08, z + .3]);
    g.box('#22336b', [.75, .62, .04], [x, 1.58, z + .1], [-.12, 0, 0]); [[-.24, -.18], [-.1, -.08], [.05, .03], [.2, .15]].forEach(([a, b]) => g.box('#7df0b2', [.14, .05, .03], [x + a, 1.58 + b, z + .14]));
    k.ball(TEAL, .5, [-1.55, .28, .9], [1, .62, 1]);
  },
  frontend(k, g) {
    for (const [x, w] of [[-1.05, 1.9], [1.2, 1.1]]) { k.soft(INK, [w, 1.15, .1], [x, 1.6, BACK]); g.box('#f7f9ff', [w - .14, 1, .04], [x, 1.6, BACK + .05]); g.box('#c9d2ea', [w - .14, .16, .04], [x, 2.02, BACK + .06]); }
    [RED, GOLD, TEAL].forEach((c, i) => g.ball(c, .045, [-1.82 + i * .13, 2.02, BACK + .09]));
    g.box('#8fbdf0', [.68, .62, .03], [-1.5, 1.52, BACK + .08]); for (let i = 0; i < 4; i++) g.box(i ? '#b9c0d2' : RED, [.72 - i * .1, .09, .03], [-.6 - i * .05, 1.76 - i * .16, BACK + .08]);
    for (let i = 0; i < 5; i++) g.box([PURPLE, TEAL, BLUE, GOLD, PINK][i], [.35 + (i * 37 % 4) * .1, .07, .03], [1.08 + (i % 2) * .08, 1.8 - i * .14, BACK + .08]);
    plant(k, 1.8, -1.2);
  },
  uiux(k, g) {
    [RED, GOLD, TEAL, BLUE, PURPLE, PINK].forEach((c, i) => k.soft(c, [.5, .5, .08], [-1.7 + (i % 3) * .6, 1.92 - (i > 2) * .6, BACK], [], .04));
    k.soft(INK, [.95, 1.8, .16], [1.45, 1.05, -1.6], [-.1, 0, 0], .08); g.box('#fff', [.8, 1.6, .03], [1.45, 1.06, -1.515], [-.1, 0, 0]); g.box('#f3c4da', [.62, .5, .03], [1.45, 1.48, -1.53], [-.1, 0, 0]).box('#c9ccd8', [.62, .08, .03], [1.45, 1.1, -1.49], [-.1, 0, 0]).box('#c9ccd8', [.45, .08, .03], [1.37, .95, -1.475], [-.1, 0, 0]).box(PINK, [.62, .2, .03], [1.45, .6, -1.445], [-.1, 0, 0]);
    k.can(GOLD, .42, .36, [-1.6, .18, .8]);
  },
  artist(k) {
    k.can(WOOD, .04, 2, [-1.75, .95, -1.25], [.12, 0, .13]).can(WOOD, .04, 2, [-.95, .95, -1.25], [.12, 0, -.13]).can(WOOD, .04, 1.9, [-1.35, .9, -1.65], [-.25, 0, 0]);
    const y = 1.35, z = -1.12, t = [-.12, 0, 0]; k.box('#fffdf4', [1.35, 1.1, .07], [-1.35, y, z], t).box('#8fbdf0', [1.2, .6, .03], [-1.35, y + .19, z + .025], t).box('#7a9e3a', [1.2, .38, .04], [-1.35, y - .3, z + .08], t).ball(RED, .13, [-1.05, y + .26, z + .03], [1, 1, .2]);
    shelf(k, 1.25, 1.6, 1.5); [BLUE, PINK, TEAL, GOLD].forEach((c, i) => k.can(c, .13, .27, [.72 + i * .35, 1.78, BACK + .17]).can('#e8e8ee', .135, .04, [.72 + i * .35, 1.93, BACK + .17]));
    k.can('#b9744a', .22, .45, [1.75, .23, -1.2], [], .26); [RED, BLUE, GOLD].forEach((c, i) => k.can('#e8c79a', .03, .7, [1.65 + i * .1, .7, -1.2], [0, 0, .2 - i * .2]).ball(c, .065, [1.58 + i * .17, 1.07, -1.2], [1, 1.5, 1]));
    k.can(RED, .3, .02, [1.6, .012, .9]).can(BLUE, .2, .025, [1.95, .012, 1.25]);
  },
  sound(k) {
    speaker(k, -1.6, -1.55); speaker(k, 1.7, -1.55);
    k.soft(INK, [1.5, .13, .5], [-1.35, .85, .75], [0, .5, 0]).box('#fff', [1.36, .05, .28], [-1.32, .92, .82], [0, .5, 0]); for (const s of [-.45, .45]) k.can(INK, .04, .8, [-1.35 + s, .4, .75 - s * .5]);
    [.3, .75, .45, .95, .6, .85, .35].forEach((h, i) => k.soft(i % 2 ? PURPLE : RED, [.12, h, .06], [-.6 + i * .2, 1.65, BACK], [], .03));
  },
  backend(k, g) {
    [TEAL, GOLD, RED].forEach((c, i) => k.can(c, .55, .5, [-1.45, .28 + i * .58, -1.4]).can('#fff', .555, .04, [-1.45, .42 + i * .58, -1.4]));
    windowPane(k, g, 1.2, 1.6); k.soft(WOOD, [.95, .7, .6], [1.65, .35, -1.6]).can('#fff', .13, .26, [1.5, .84, -1.5]).add(new THREE.TorusGeometry(.08, .025, 6, 12), '#fff', [1.66, .84, -1.5]);
  },
  devops(k, g) {
    [-1.65, -.7, 1.65].forEach((x, r) => { k.soft('#39456c', [.85, 2.1, .75], [x, 1.05, -1.6]); for (let i = 0; i < 5; i++) { k.box('#1f2848', [.7, .28, .04], [x, .35 + i * .37, -1.21]); g.ball((i + r) % 3 ? '#7df0b2' : '#f7c843', .045, [x - .22, .35 + i * .37, -1.18]).box('#6c78a8', [.28, .04, .02], [x + .12, .35 + i * .37, -1.185]); } });
    k.soft(GOLD, [.6, .42, .45], [-1.75, .21, .9]).soft(WOOD, [.5, .36, .45], [-1.7, .6, .9], [0, .3, 0]);
  },
  qa(k) {
    board(k, -1.15, 1.6, 1.15, 1.4, '#b9744a', WHITE); k.soft('#b4b9c9', [.4, .16, .1], [-1.15, 2.28, BACK + .05]);
    for (let i = 0; i < 3; i++) k.box(TEAL, [.16, .16, .03], [-1.5, 1.93 - i * .36, BACK + .07]).box('#c9ccd8', [.55, .07, .03], [-.95, 1.93 - i * .36, BACK + .07]);
    const x = 1.5, z = -1.3; k.can('#f7f2e4', .5, .5, [x, .25, z], [], .45).ball(RED, .42, [x, .85, z], [1, .85, 1.15]).ball(INK, .24, [x, .85, z + .45]).box(INK, [.04, .04, .8], [x, 1.2, z]);
    for (const s of [-1, 1]) { k.ball('#fff', .08, [x + s * .11, .97, z + .62]).ball(INK, .04, [x + s * .11, .98, z + .69]).ball(INK, .09, [x + s * .2, 1.12, z - .05], [1, .4, 1]).ball(INK, .08, [x + s * .26, 1.05, z + .2], [1, .4, 1]).can(INK, .02, .3, [x + s * .15, 1.17, z + .5], [.5, 0, -s * .4]); for (let i = 0; i < 3; i++) k.can(INK, .03, .4, [x + s * .45, .72, z - .22 + i * .22], [0, 0, s * .9]); }
  },
  spare(k, g) { windowPane(k, g, -1.1, 1.6); shelf(k, 1.3, 1.5); books(k, .95, 1.5, [GOLD, RED, BLUE, TEAL]); plant(k, 1.75, -1.2); k.soft(WOOD, [.8, .55, .8], [-1.6, .28, -1.3]); },
};

export function makeRoom(kind, wall, wide, height) {
  const w = wide ? WIDTH * 2 + GAP : WIDTH, room = new THREE.Group(), k = new Kit(), g = new Kit();
  const side = new THREE.Color(wall).multiplyScalar(.86);
  k.box('#b07a55', [w, .16, DEPTH], [0, -.08, 0]).box(wall, [w, WALL, .16], [0, WALL / 2, -DEPTH / 2 + .02]).box(side, [.16, WALL, DEPTH], [-w / 2 + .08, WALL / 2, 0]).box('#fff6e4', [w, .1, .24], [0, WALL + .03, -DEPTH / 2 + .02]).box('#fff6e4', [.24, .1, DEPTH], [-w / 2 + .08, WALL + .03, 0]);
  for (let i = 1; i < 6; i++) k.box('#9a6847', [w - .2, .01, .03], [.05, .004, -DEPTH / 2 + i * DEPTH / 6]);
  k.soft(side.clone().lerp(new THREE.Color('#fff'), .35), [2.9, .04, 2.5], [0, .02, .25], [], .02);
  // Desk, laptop and chair. The dev sits at z = -.35.
  k.soft('#e0a56c', [2.1, .12, .85], [0, .86, .5]); for (const s of [-1, 1]) k.box('#8c5a44', [.1, .82, .7], [s * .92, .4, .5]);
  k.soft('#e4e8f2', [.72, .035, .42], [0, .935, .42], [], .017).soft('#e4e8f2', [.72, .46, .04], [0, 1.14, .68], [.22, 0, 0], .02).ball(wall, .07, [0, 1.15, .708], [1, 1, .25]);
  k.soft('#4a4f78', [.8, .85, .14], [0, 1, -.86], [], .07).soft('#4a4f78', [.74, .14, .7], [0, .5, -.42], [], .07).can(INK, .06, .42, [0, .24, -.42]).can(INK, .36, .06, [0, .05, -.42]);
  k.can(RED, .08, .17, [.72, 1, .55]);
  const name = Object.hasOwn(FURNISH, kind) && (kind !== 'producer' || wide) ? kind : 'spare';
  FURNISH[name](k, g);
  const mat = toon(), glowMat = new THREE.MeshBasicMaterial({ vertexColors: true });
  glowMat.userData.outlineParameters = { visible: false };
  room.add(k.mesh(mat));
  if (g.parts.length) room.add(g.mesh(glowMat, false));
  const base = new THREE.Mesh(new THREE.BoxGeometry(w + .12, height, DEPTH + .12), new THREE.MeshToonMaterial({ color: '#5d4458', gradientMap: mat.gradientMap }));
  base.position.y = -.17 - height / 2;
  base.receiveShadow = true;
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(.22, 1.75, 4.2, 32, 1, true), new THREE.MeshBasicMaterial({ color: '#ffe9a3', transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
  beam.position.set(0, 2.1, .1); beam.material.userData.outlineParameters = { visible: false };
  room.add(base, beam);
  return { room, mat, glowMat, base, beam, width: w };
}

export function makeVacant(height) {
  const room = new THREE.Group(), k = new Kit();
  k.box('#6a5a80', [WIDTH, .16, DEPTH], [0, -.08, 0]);
  k.soft('#a596b8', [2.1, .12, .85], [0, .86, .3]); for (const s of [-1, 1]) k.box('#85769a', [.1, .82, .7], [s * .92, .4, .3]);
  k.soft('#ffcf4a', [.22, .9, .1], [0, 1.65, .3], [], .04).soft('#ffcf4a', [.9, .22, .1], [0, 1.65, .3], [], .04);
  k.soft(WOOD, [.8, .6, .7], [-1.3, .3, -1.2], [0, .3, 0]).soft('#d9a56c', [.6, .45, .6], [-1.25, .83, -1.2], [0, -.2, 0]);
  const mat = toon(), base = new THREE.Mesh(new THREE.BoxGeometry(WIDTH + .12, height, DEPTH + .12), new THREE.MeshToonMaterial({ color: '#5d4458', gradientMap: mat.gradientMap }));
  base.position.y = -.17 - height / 2;
  room.add(k.mesh(mat), base);
  return { room, mat, base, width: WIDTH };
}
