import * as THREE from 'three';
import { painted, randomiser } from '../../src/components/stages/townShared.js';
import { Kit, at, clamp01, lump, mix, opening, pillow, plasterGrain, sheet, smooth, stoneGrain, tube, woodGrain } from './kit.js';

// The street itself: a round paved spot for the character, two large shops as wings, and a cobbled lane that bends
// left behind them while the town falls away into the haze on the right.

const HAZE = '#cfe4ea';
const TRIM = '#f3e6d0', CREAM = '#fff0dc', LAMP = '#2e4153';
const LEAVES = ['#2f7a55', '#4fa45c', '#9ccb5a'].map(hex => new THREE.Color(hex));
const vec = (x, y, z) => new THREE.Vector3(x, y, z);
const tone = (hex, change) => { const color = new THREE.Color(hex); return `#${color.offsetHSL(0, 0, change).getHexString()}`; };

// Taper, bulge and lean for one building, around the vertical line through (x, z).
const crooked = ({ x = 0, z = 0, height, taper = 0.07, bulge = 0.06, lean = 0.02, sag = null }) => point => {
  const t = Math.max(0, point.y / height), grow = 1 + taper * (1 - t) + bulge * 0.35 * Math.sin(Math.PI * Math.min(1, t));
  point.x = x + (point.x - x) * grow + lean * point.y;
  point.z = z + (point.z - z) * grow;
  if (sag) point.y -= sag(point);
};

// ---- Plants -----------------------------------------------------------------------------------------------------

const SHINE = vec(-0.45, 0.8, 0.4).normalize();
// Leaves over a set of lumps [x, y, z, radius]: dark below and inside, sunlit on the upper left.
function foliage(kit, random, lumps, density, size, squash = 0.9) {
  const middle = lumps.reduce((sum, [x, y, z]) => sum.add(vec(x, y, z)), vec(0, 0, 0)).divideScalar(lumps.length);
  const outward = vec(0, 0, 0), centre = vec(0, 0, 0), color = new THREE.Color();
  for (const [x, y, z, radius] of lumps) {
    kit.add('leaf', lump(radius * 0.86, 1), '#2b6a50', at(x, y, z, 0, 0, 0, [1, squash, 1]));
    const count = Math.round(density * radius * radius);
    for (let i = 0; i < count; i += 1) {
      const up = random(-0.75, 1), around = random(0, Math.PI * 2), flat = Math.sqrt(1 - up * up);
      outward.set(Math.cos(around) * flat, up, Math.sin(around) * flat);
      centre.set(x, y, z).addScaledVector(outward, radius * random(0.84, 1.08));
      centre.y = y + (centre.y - y) * squash;
      const light = outward.dot(SHINE) * 0.6 + clamp01((centre.y - middle.y) * 0.5 / radius + 0.5) * 0.55 + random(-0.16, 0.16);
      if (light < 0.45) color.lerpColors(LEAVES[0], LEAVES[1], clamp01(light / 0.45)); else color.lerpColors(LEAVES[1], LEAVES[2], clamp01((light - 0.45) / 0.55));
      outward.x += random(-0.35, 0.35); outward.y += random(-0.2, 0.35); outward.z += random(-0.35, 0.35);
      kit.leaf(centre, outward.normalize(), size * random(0.75, 1.25), random(0, 6.3), color);
    }
  }
}
function tree(kit, random, x, y, z, size) {
  kit.within(at(x, y, z, 0, 0, 0, size), {}, () => {
    kit.add('wood', tube([[0, -0.2, 0], [0.04, 0.6, 0], [-0.06, 1.2, 0], [0.05, 1.9, 0]], 0.11, 10), '#7a5648');
    kit.add('wood', tube([[-0.04, 1.1, 0], [0.2, 1.5, 0.05], [0.45, 1.9, 0]], 0.06, 6, 6), '#7a5648');
    foliage(kit, random, [[0, 2.3, 0, 0.72], [-0.55, 2, 0.1, 0.5], [0.58, 2.05, 0, 0.52], [0.15, 2.85, -0.05, 0.5], [-0.3, 2.65, 0.15, 0.48], [0.25, 2.05, 0.45, 0.44]], 330, 0.17);
  });
}
function flower(kit, centre, outward, size, color) {
  const petal = new THREE.Color(color), side = vec(-outward.z, 0.001, outward.x).normalize(), other = vec(0, 0, 0).crossVectors(outward, side);
  for (let i = 0; i < 5; i += 1) {
    const angle = i / 5 * Math.PI * 2;
    kit.leaf(centre.clone().addScaledVector(side, Math.cos(angle) * size * 0.3).addScaledVector(other, Math.sin(angle) * size * 0.3), outward, size * 0.75, angle - Math.PI / 2, petal);
  }
  kit.leaf(centre.clone().addScaledVector(outward, size * 0.1), outward, size * 0.32, 0, new THREE.Color('#fff4ea'));
}
// A mound of leaves and flowers, `spread` wide in x, y and z.
function blooms(kit, random, [x, y, z], [sx, sy, sz], count, colors, size = 0.12) {
  const outward = vec(0, 0, 0), centre = vec(0, 0, 0), color = new THREE.Color();
  kit.add('leaf', lump(1, 1), '#2b6a50', at(x, y, z, 0, 0, 0, [sx * 0.85, sy * 0.8, sz * 0.8]));
  for (let i = 0; i < count * 3; i += 1) {
    const isFlower = i % 3 === 0, around = (i * 2.4) % (Math.PI * 2), up = random(-0.35, 1), flat = Math.sqrt(1 - up * up);
    outward.set(Math.cos(around) * flat, up, Math.sin(around) * flat);
    const reach = isFlower ? 1.05 : 0.92;
    centre.set(x + outward.x * sx * reach, y + outward.y * sy * reach, z + outward.z * sz * reach);
    outward.z += 0.5; // most of them look towards the street
    outward.normalize();
    if (isFlower) flower(kit, centre, outward, size * random(0.85, 1.25), colors[random() > 0.8 ? 1 : 0]);
    else kit.leaf(centre, outward, size * random(0.9, 1.4), random(0, 6.3), color.lerpColors(LEAVES[0], LEAVES[random() > 0.6 ? 2 : 1], clamp01(up * 0.6 + 0.4)));
  }
}
function pot(kit, x, y, z, size, color = '#c96f4f') {
  const outline = [[0, 0], [0.3, 0], [0.35, 0.05], [0.44, 0.62], [0.52, 0.64], [0.53, 0.82], [0.47, 0.85], [0.42, 0.78], [0, 0.76]].map(([r, h]) => new THREE.Vector2(r, h));
  kit.add('stone', new THREE.LatheGeometry(outline, 18), color, at(x, y, z, 0, 0, 0, size));
}

// ---- Building parts ---------------------------------------------------------------------------------------------

const GLASS_TOP = new THREE.Color('#a9d8ee'), GLASS_LOW = new THREE.Color('#3e6c86');
function pane(kit, outline, z, local, warm = false) {
  const low = Math.min(...outline.map(p => p.y)), high = Math.max(...outline.map(p => p.y));
  const left = Math.min(...outline.map(p => p.x)), wide = Math.max(...outline.map(p => p.x)) - left;
  const shift = local.clone().multiply(at(0, 0, z)), inverse = shift.clone().invert(), here = vec(0, 0, 0);
  const shade = (point, normal, color) => {
    here.copy(point).applyMatrix4(inverse);
    const t = clamp01((here.y - low) / (high - low));
    if (warm) color.set('#c98a4c').lerp(new THREE.Color('#ffd08a'), t); else color.copy(GLASS_LOW).lerp(GLASS_TOP, t * t);
  };
  kit.add(warm ? 'glow' : 'glass', new THREE.ShapeGeometry(new THREE.Shape(outline)), shade, shift);
  if (warm) return;
  const streak = [[0.12, 0.08], [0.34, 0.08], [0.78, 0.72], [0.56, 0.72]].map(([u, v]) => new THREE.Vector2(left + u * wide, low + v * (high - low)));
  kit.add('glass', new THREE.ShapeGeometry(new THREE.Shape(streak)), '#9cc6da', local.clone().multiply(at(0, 0, z + 0.006)));
}
function surround(kit, [centre, bottom, width, height, arch], thick, depth, color, local, z = 0.05) {
  kit.slab('wood', opening(centre, bottom, width, height, arch, thick), depth, color, local.clone().multiply(at(0, 0, z)), { holes: [opening(centre, bottom, width, height, arch)], bevel: Math.min(0.03, thick / 3) });
}
// Glazing bars; `rows` are heights as a share of the window.
function bars(kit, [centre, bottom, width, height], rows, color, local, z, thick = 0.05) {
  kit.box('wood', [thick, height, thick], color, local.clone().multiply(at(centre, bottom + height / 2, z)), 0.015, 1);
  for (const row of rows) kit.box('wood', [width, thick, thick], color, local.clone().multiply(at(centre, bottom + height * row, z)), 0.015, 1);
}
function shutter(kit, x, y, width, height, color, local, crooked2 = 0) {
  const place = local.clone().multiply(at(x, y, 0.09, 0, 0, crooked2));
  for (const i of [-1, 0, 1]) kit.box('wood', [width / 3 - 0.012, height, 0.06], tone(color, i * 0.012), place.clone().multiply(at(i * width / 3, 0, 0)), 0.02);
  for (const i of [-1, 1]) kit.box('wood', [width * 0.94, 0.1, 0.05], tone(color, 0.05), place.clone().multiply(at(0, i * height * 0.32, 0.045)), 0.02);
}
function windowBox(kit, random, x, y, width, colors, box, local) {
  kit.within(local, { bend: kit.bend, grime: null }, () => {
    kit.box('wood', [width, 0.26, 0.3], box, at(x, y, 0.22), 0.05);
    kit.box('wood', [width + 0.08, 0.06, 0.36], tone(box, 0.06), at(x, y + 0.13, 0.22), 0.025);
    for (const side of [-1, 1]) kit.box('wood', [0.07, 0.2, 0.22], box, at(x + side * width * 0.36, y - 0.2, 0.14), 0.02);
    for (let i = 0; i < 4; i += 1) {
      const px = x + (i - 1.5) * width / 4;
      blooms(kit, random, [px, y + 0.22 + random(-0.03, 0.05), 0.24], [width / 6, 0.17, 0.2], 13, colors);
    }
    for (let i = 0; i < 26; i += 1) { // trailing stems
      const px = x + random(-0.48, 0.48) * width, drop = random(0, 0.32);
      kit.leaf(vec(px, y + 0.12 - drop, 0.41 + random(-0.02, 0.03)), vec(random(-0.3, 0.3), 0.3, 1).normalize(), 0.11, random(-0.6, 0.6), LEAVES[drop > 0.2 ? 0 : 1]);
    }
  });
}
function knob(kit, x, y, z, local) {
  kit.add('metal', lump(0.065, 2), '#d9a94e', local.clone().multiply(at(x, y, z)));
  kit.add('metal', new THREE.CylinderGeometry(0.075, 0.075, 0.025, 16).rotateX(Math.PI / 2), '#b98a3c', local.clone().multiply(at(x, y, z - 0.06)));
}

// A wall with real openings. `windows` are [centre, bottom, width, height, arch].
function facade(kit, x0, x1, height, color, windows, bevel = 0.03) {
  kit.slab('plaster', [vec(x0, 0, 0), vec(x1, 0, 0), vec(x1, height, 0), vec(x0, height, 0)], 0.3, color, at(0, 0, 0), { holes: windows.map(spec => opening(...spec)), bevel, fine: 0.7 });
}

const wingGrime = (point, normal) => 0.24 * (1 - smooth(0, 0.9, point.y)) + (normal.y < -0.5 ? 0.14 : 0);

function flowerShop(kit, random, place) {
  const WALL = '#5ab5ae', WOOD = '#23566b', RED = '#e2574c';
  const HEIGHT = 4.3, here = at(0, 0, 0);
  const bay = -1.2, upper = [-1.32, 2.86, 0.84, 1.36, 0.42], door = [-2.75, 0.12, 0.84, 1.98, 0.3];
  kit.within(place, { bend: crooked({ x: -2.1, z: -2, height: HEIGHT, lean: -0.02 }), grime: wingGrime }, () => {
    facade(kit, -4.2, 0, HEIGHT, WALL, [[bay, 0.62, 1.4, 1.46], upper, door]);
    kit.box('plaster', [4, HEIGHT, 3.4], WALL, at(-2.1, HEIGHT / 2, -2.05), 0.1);
    // Stone base and a cornice between the floors.
    let x = 0.04;
    while (x > -4.2) { const w = random(0.42, 0.7); if (x - w > door[0] + 0.5 || x < door[0] - 0.4) kit.box('stone', [w - 0.02, 0.46, 0.2], tone('#8c8794', random(-0.04, 0.04)), at(x - w / 2, 0.21, 0.02), 0.05); x -= w; }
    kit.box('wood', [4.3, 0.13, 0.2], TRIM, at(-2.12, 2.6, 0.06), 0.04, 2);
    for (let y = 0.62, i = 0; y < HEIGHT; y += 0.36, i += 1) kit.box('stone', [i % 2 ? 0.34 : 0.22, 0.33, 0.2], tone('#b9b0b4', random(-0.03, 0.03)), at(-0.1 + (i % 2 ? -0.05 : 0.01), y, -0.03), 0.05); // corner stones

    // Three-sided bay with a flower display behind the glass.
    kit.box('glow', [1.4, 1.46, 0.04], '#5d5a63', at(bay, 1.35, -0.28), 0.01, 1);
    kit.box('wood', [1.3, 0.06, 0.3], '#7a5648', at(bay, 1.28, 0), 0.02, 1);
    for (const [dx, y, colors] of [[-0.42, 0.95, ['#ff8c6b', '#fff4ea']], [0.02, 0.98, ['#fff4ea', '#f0567a']], [0.42, 0.95, ['#8c6fd1', '#fff4ea']], [-0.25, 1.45, ['#f0567a', '#fff4ea']], [0.28, 1.45, ['#ff8c6b', '#fff4ea']]]) blooms(kit, random, [bay + dx, y, 0.06], [0.2, 0.18, 0.12], 9, colors, 0.13);
    const facets = [[at(bay, 0, 0.36), 0.86], [at(bay - 0.58, 0, 0.19, -0.95), 0.42], [at(bay + 0.58, 0, 0.19, 0.95), 0.42]];
    for (const [local, w] of facets) {
      kit.slab('wood', opening(0, 0.12, w, 1.92), 0.09, WOOD, local, { holes: [opening(0, 0.76, w - 0.14, 1.12)], bevel: 0.02 });
      surround(kit, [0, 0.24, w - 0.24, 0.34, 0], 0.035, 0.05, tone(WOOD, 0.09), local, 0.02);
      bars(kit, [0, 0.76, w - 0.14, 1.12], [0.68], TRIM, local, -0.03, 0.04);
      kit.box('wood', [w + 0.1, 0.09, 0.2], TRIM, local.clone().multiply(at(0, 0.7, 0.02)), 0.035);
      kit.box('stone', [w + 0.06, 0.16, 0.16], '#8c8794', local.clone().multiply(at(0, 0.06, 0)), 0.04);
      const streak = [[-0.2, 0.8], [-0.02, 0.8], [0.26, 1.6], [0.08, 1.6]].map(([u, y]) => new THREE.Vector2(u * w * 1.5, y));
      kit.add('sheen', new THREE.ShapeGeometry(new THREE.Shape(streak)), '#bfe3f2', local.clone().multiply(at(0, 0, -0.05)));
    }
    kit.slab('wood', [vec(-0.86, 0, 0), vec(-0.52, -0.42, 0), vec(0.52, -0.42, 0), vec(0.86, 0, 0)], 0.1, TRIM, at(bay, 2.02, 0, 0, Math.PI / 2), { bevel: 0.03 });

    // Awning: six stripes that sag between their ribs, and a scalloped edge.
    const wide = 1.96, left = bay - wide / 2, stripes = 6, stripe = wide / stripes;
    const cloth = (u, v) => [left + u * wide, 2.56 - 0.46 * v - 0.055 * Math.sin(Math.PI * u) * v - 0.03 * Math.abs(Math.sin(u * stripes * Math.PI)) * Math.sin(Math.PI * v), 0.06 + 0.84 * v];
    for (let i = 0; i < stripes; i += 1) {
      const color = i % 2 ? '#f6ebda' : RED;
      kit.add('cloth', sheet(5, 8, (u, v) => cloth((i + u) / stripes, 1 - v)), color);
      const flap = [];
      for (let k = 0; k <= 10; k += 1) flap.push(vec(-Math.cos(k / 10 * Math.PI) * stripe / 2, -0.12 - 0.1 * Math.sin(k / 10 * Math.PI), 0));
      flap.push(vec(stripe / 2, 0.02, 0), vec(-stripe / 2, 0.02, 0));
      const [cx, cy, cz] = cloth((i + 0.5) / stripes, 1);
      kit.slab('cloth', flap, 0.035, color, at(cx, cy + 0.02, cz + 0.02, 0, 0.08), { bevel: 0.01 });
    }
    kit.add('wood', tube([0, 0.25, 0.5, 0.75, 1].map(u => { const p = cloth(u, 1); return [p[0], p[1] + 0.02, p[2] - 0.01]; }), 0.028, 12), TRIM);

    // Upper floor: round-topped window, chunky shutters (one crooked) and a full window box.
    pane(kit, opening(...upper), -0.14, here);
    bars(kit, upper, [0.36, 0.7], TRIM, here, -0.1);
    surround(kit, upper, 0.11, 0.14, TRIM, here, 0.06);
    shutter(kit, upper[0] - 0.78, 3.5, 0.44, 1.2, WOOD, here);
    shutter(kit, upper[0] + 0.79, 3.47, 0.44, 1.2, WOOD, here, -0.05);
    windowBox(kit, random, upper[0], 2.78, 1.3, ['#f0567a', '#fff4ea'], '#7a5648', at(0, 0, 0.05));

    // Door further along; only its near edge is in the picture.
    kit.slab('wood', opening(...door, 0.02), 0.06, '#955660', at(0, 0, -0.18), { bevel: 0.01 });
    for (let i = 0; i < 4; i += 1) kit.box('wood', [0.2, 1.7, 0.08], tone('#a8646a', i % 2 ? 0.02 : -0.01), at(door[0] - 0.315 + i * 0.21, 0.98, -0.18), 0.025);
    pane(kit, opening(door[0], 1.2, 0.5, 0.75, 0.25), -0.12, here, true);
    surround(kit, door, 0.12, 0.16, TRIM, here, 0.06);
    kit.box('stone', [1.2, 0.13, 0.5], '#a49fa9', at(door[0], 0.05, 0.25), 0.04);
    knob(kit, door[0] + 0.3, 1.05, -0.06, here);

    // Climber around the inner corner, thinning towards the top.
    for (let i = 0; i < 330; i += 1) {
      const t = random() ** 1.5, y = t * 4.4, sway = Math.sin(y * 1.9) * 0.1;
      const px = -0.08 + sway + random(-0.26, 0.2) * (1 - t * 0.6);
      kit.leaf(vec(Math.min(px, 0.1), y, 0.13 + random(0, 0.09) - Math.max(0, px) * 0.6), vec(random(-0.4, 0.6), random(0, 0.6), 1).normalize(), random(0.12, 0.19), random(0, 6.3), LEAVES[i % 7 === 0 ? 2 : i % 2]);
    }
    kit.add('wood', tube([[-0.05, 0, 0.12], [0.03, 1.1, 0.1], [-0.16, 2.2, 0.1], [0.02, 3.4, 0.1]], 0.028, 18, 6), '#7a5648');
  });

  // Stepped crates of flowers in front of the bay, and a watering can.
  kit.within(place, { grime: point => 0.2 * (1 - smooth(0, 0.35, point.y)) }, () => {
    const crate = (x, z, w, h, turn) => {
      const local = at(x, 0, z, turn);
      kit.box('wood', [w - 0.06, h - 0.04, 0.34], '#6b4a3e', local.clone().multiply(at(0, h / 2, 0)), 0.02, 1);
      const boards = Math.max(2, Math.round(h / 0.16));
      for (let i = 0; i < boards; i += 1) kit.box('wood', [w, h / boards - 0.03, 0.05], tone('#a97a58', random(-0.05, 0.05)), local.clone().multiply(at(0, (i + 0.5) * h / boards, 0.19)), 0.015, 1);
      for (const side of [-1, 1]) kit.box('wood', [0.07, h, 0.05], '#94684c', local.clone().multiply(at(side * (w / 2 - 0.06), h / 2, 0.225)), 0.015, 1);
    };
    crate(-0.5, 0.72, 0.62, 0.5, 0.06);
    crate(-1.16, 0.86, 0.62, 0.32, -0.05);
    crate(-1.8, 0.92, 0.58, 0.18, 0.04);
    for (const [x, y, z, size, colors] of [[-0.64, 0.5, 0.72, 0.27, ['#ff8c6b', '#fff4ea']], [-0.35, 0.5, 0.74, 0.25, ['#8c6fd1', '#fff4ea']], [-1.3, 0.32, 0.86, 0.29, ['#f0567a', '#fff4ea']], [-1.0, 0.32, 0.88, 0.25, ['#fff4ea', '#ff8c6b']], [-1.8, 0.18, 0.94, 0.33, ['#ff8c6b', '#f0567a']]]) {
      pot(kit, x, y, z, size);
      blooms(kit, random, [x, y + size * 1.08, z], [size * 0.72, size * 0.62, size * 0.66], 20, colors, 0.13);
    }
    pot(kit, -0.1, 0, 0.62, 0.42, '#b8644a');
    foliage(kit, random, [[-0.1, 0.58, 0.62, 0.25], [-0.16, 0.82, 0.62, 0.17]], 1300, 0.11);
    const can = at(-0.72, 0, 1.18, 0.5);
    kit.add('metal', new THREE.LatheGeometry([[0, 0], [0.15, 0], [0.16, 0.03], [0.135, 0.25], [0.11, 0.29], [0, 0.29]].map(p => new THREE.Vector2(...p)), 20), '#b8c4cc', can);
    kit.add('metal', tube([[0.13, 0.07, 0], [0.25, 0.16, 0], [0.34, 0.32, 0]], 0.028, 8), '#b8c4cc', can);
    kit.add('metal', tube([[-0.12, 0.08, 0], [-0.25, 0.2, 0], [-0.12, 0.36, 0], [0.04, 0.3, 0]], 0.018, 12, 6), '#b8c4cc', can);
  });
}

function bakery(kit, random, place) {
  const WALL = '#e49d8c', WOOD = '#7a3f4b', COPPER = '#6fae9f';
  const HEIGHT = 5.6, ROUND = 0.5, here = at(0, 0, 0);
  const shop = [1.5, 0.72, 1.3, 1.42, 0.5], door = [3.1, 0.12, 0.92, 2.05, 0.42], first = [1.15, 2.98, 0.7, 1.15, 0.12], second = [2.5, 3.1, 0.8, 1.4, 0.4];
  // The rounded inner corner, and everything on it, wraps around a quarter circle.
  const wall = crooked({ x: 2.2, z: -2, height: HEIGHT, lean: 0.018 });
  kit.within(place, { bend: wall, grime: wingGrime }, () => {
    facade(kit, ROUND, 4.4, HEIGHT, WALL, [shop, door, first, second], 0.004);
    kit.box('plaster', [3.9, HEIGHT, 3.4], WALL, at(2.45, HEIGHT / 2, -2.3), 0.1);
    const corner = radius => (u, v) => [ROUND - Math.sin(u * Math.PI / 2) * radius, v * HEIGHT, -ROUND + Math.cos(u * Math.PI / 2) * radius];
    kit.add('plaster', sheet(12, 14, (u, v) => corner(ROUND)(1 - u, v)), WALL);
    // Base stones and the band between the floors, following the round corner.
    const along = (x, out) => {
      if (x >= ROUND) return [x, out, 0];
      const angle = Math.min(1.5, (ROUND - x) / ROUND);
      return [ROUND - Math.sin(angle) * (ROUND + out), -ROUND + Math.cos(angle) * (ROUND + out), -angle];
    };
    for (let x = -0.3; x < 4.4;) { const w = x < 0.5 ? 0.3 : random(0.42, 0.7), [px, pz, turn] = along(x + w / 2, 0.02); if (px < door[0] - 0.7 || px > door[0] + 0.7) kit.box('stone', [w - 0.015, 0.48, 0.2], tone('#c9ae97', random(-0.04, 0.04)), at(px, 0.22, pz, turn), 0.05); x += w; }
    for (let x = -0.3; x < 4.4; x += 0.2) { const [px, pz, turn] = along(x + 0.1, 0.06); kit.box('wood', [0.215, 0.14, 0.2], CREAM, at(px, 2.66, pz, turn), 0.035); }

    // Arched window with a warm shelf of loaves.
    const inside = (point, normal, color) => color.set('#d58f4e').lerp(new THREE.Color('#ffdf9f'), clamp01((point.y - 0.7) / 1.3)).multiplyScalar(1.05);
    kit.add('glow', sheet(1, 6, (u, v) => [0.75 + u * 1.5, 0.6 + v * 1.7, -0.34]), inside);
    const crust = hex => (point, normal, color) => color.set(hex).multiplyScalar(0.62 + 0.45 * clamp01(normal.y * 0.6 + normal.z * 0.3 + 0.3));
    for (const y of [0.78, 1.32]) kit.box('glow', [1.4, 0.055, 0.26], '#8a5436', at(shop[0], y, -0.2), 0.015, 1);
    for (const [x, y, w, h, hex] of [[1.05, 0.92, 0.2, 0.13, '#c98243'], [1.42, 0.91, 0.17, 0.11, '#b56a35'], [1.76, 0.93, 0.18, 0.14, '#d79a55'], [1.98, 0.9, 0.1, 0.1, '#b56a35'], [1.12, 1.44, 0.13, 0.12, '#d79a55'], [1.45, 1.43, 0.18, 0.1, '#c98243'], [1.82, 1.45, 0.14, 0.13, '#b56a35']]) {
      kit.add('glow', lump(1, 2), crust(hex), at(x, y, -0.18, 0, 0, 0, [w, h, 0.1]));
      for (const dx of [-0.35, 0.05, 0.45]) kit.box('glow', [0.022, h * 1.1, 0.02], '#f0c98c', at(x + dx * w, y + h * 0.35, -0.085, 0, 0, -0.5), 0.008, 1);
    }
    kit.add('sheen', new THREE.ShapeGeometry(new THREE.Shape([[1.0, 0.76], [1.22, 0.76], [1.72, 1.8], [1.5, 1.8]].map(p => new THREE.Vector2(...p)))), '#d9f0fa', at(0, 0, -0.06));
    bars(kit, shop, [0.62], WOOD, here, -0.05, 0.055);
    surround(kit, shop, 0.13, 0.2, WOOD, here, 0.09);
    surround(kit, [shop[0], shop[1] - 0.13, shop[2] + 0.26, shop[3] + 0.26, shop[4] + 0.1], 0.06, 0.1, CREAM, here, 0.05);
    kit.box('wood', [1.86, 0.11, 0.34], CREAM, at(shop[0], 0.6, 0.14), 0.04, 2);

    // Copper hood over the window: a quarter-round roof with raised seams, on two brackets.
    const hoodWide = 1.8, hoodLeft = shop[0] - hoodWide / 2;
    const hood = lift => (u, v) => { const a = v * Math.PI / 2; return [hoodLeft + u * hoodWide, 2.25 + Math.cos(a) * (0.34 + lift), 0.05 + Math.sin(a) * (0.62 + lift)]; };
    const aged = (point, normal, color) => color.set(COPPER).lerp(new THREE.Color('#8a6a4c'), 0.35 * smooth(0.4, 0.75, point.z)).offsetHSL(0, 0, Math.sin(point.x * 9) * 0.02);
    kit.add('metal', sheet(14, 10, (u, v) => hood(0)(u, 1 - v)), aged);
    kit.add('metal', sheet(14, 10, (u, v) => hood(-0.05)(u, v)), '#4a7d74');
    for (let i = 0; i <= 6; i += 1) kit.add('metal', tube([0, 0.2, 0.4, 0.6, 0.8, 1].map(v => hood(0.01)(i / 6, v)), i % 6 ? 0.022 : 0.04, 12, 6), '#74bda9');
    kit.add('metal', tube([hood(0)(0, 1), hood(0)(0.5, 1), hood(0)(1, 1)], 0.04, 6), '#74bda9');
    for (const side of [0.06, 0.94]) kit.add('metal', tube([[hoodLeft + side * hoodWide, 1.9, 0.08], [hoodLeft + side * hoodWide, 2.02, 0.32], [hoodLeft + side * hoodWide, 2.22, 0.55]], 0.03, 8, 6), LAMP);

    for (const spec of [first, second]) {
      pane(kit, opening(...spec), -0.14, here);
      bars(kit, spec, [0.5], CREAM, here, -0.1);
      surround(kit, spec, 0.13, 0.16, CREAM, here, 0.07);
    }
    windowBox(kit, random, first[0] + 0.1, 2.88, 1.15, ['#ff8c6b', '#fff4ea'], '#7a5648', at(0, 0, 0.05));

    // Round-topped door with a porthole.
    kit.slab('wood', opening(...door, 0.02), 0.06, '#2a747b', at(0, 0, -0.18), { bevel: 0.01 });
    for (let i = 0; i < 4; i += 1) kit.box('wood', [0.22, 1.95 - (i % 3 ? 0 : 0.16), 0.08], tone('#2f7f86', i % 2 ? 0.02 : -0.01), at(door[0] - 0.345 + i * 0.23, 1.06, -0.18), 0.025);
    pane(kit, opening(door[0], 1.3, 0.34, 0.42, 0.17), -0.125, here);
    surround(kit, [door[0], 1.3, 0.34, 0.42, 0.17], 0.06, 0.06, CREAM, here, -0.08);
    surround(kit, door, 0.13, 0.18, CREAM, here, 0.07);
    knob(kit, door[0] - 0.33, 1.05, -0.06, here);

    // Lantern on a curled bracket, low enough to stay clear of the waving hand.
    const [lx, lz] = along(0.3, 0);
    const lamp = at(lx, 0, lz, -0.35);
    kit.add('metal', tube([[0, 1.62, 0], [0, 1.95, 0.12], [0, 2.1, 0.3], [0, 2.02, 0.42], [0, 1.93, 0.42]], 0.026, 16, 6), LAMP, lamp);
    kit.box('metal', [0.1, 0.34, 0.05], LAMP, lamp.clone().multiply(at(0, 1.72, 0.02)), 0.02, 1);
    kit.add('metal', new THREE.LatheGeometry([[0.0, 0.2], [0.03, 0.19], [0.05, 0.13], [0.17, 0.04], [0.17, 0.0], [0.0, 0.0]].reverse().map(p => new THREE.Vector2(...p)), 14), LAMP, lamp.clone().multiply(at(0, 1.75, 0.42)));
    kit.add('glow', new THREE.CylinderGeometry(0.125, 0.09, 0.27, 12), '#ffe2a8', lamp.clone().multiply(at(0, 1.62, 0.42)));
    for (let i = 0; i < 4; i += 1) kit.box('metal', [0.022, 0.29, 0.022], LAMP, lamp.clone().multiply(at(Math.cos(i * 1.571 + 0.78) * 0.12, 1.62, 0.42 + Math.sin(i * 1.571 + 0.78) * 0.12)), 0.008, 1);
    kit.add('metal', new THREE.CylinderGeometry(0.11, 0.08, 0.05, 14), LAMP, lamp.clone().multiply(at(0, 1.465, 0.42)));
  });

  // By the wall in the sun: a stool with a basket of bread, and a lavender pot.
  kit.within(place, { grime: point => 0.2 * (1 - smooth(0, 0.35, point.y)) }, () => {
    const stool = at(0.72, 0, 0.62, 0.3);
    kit.add('wood', new THREE.CylinderGeometry(0.25, 0.23, 0.07, 20), '#a97a58', stool.clone().multiply(at(0, 0.46, 0)));
    for (let i = 0; i < 4; i += 1) { const a = i * 1.571 + 0.6; kit.add('wood', tube([[Math.cos(a) * 0.15, 0.45, Math.sin(a) * 0.15], [Math.cos(a) * 0.23, 0, Math.sin(a) * 0.23]], 0.028, 2, 6), '#94684c', stool); }
    const weave = (point, normal, color) => color.set('#b98654').offsetHSL(0, 0, Math.sin(point.y * 95) * Math.sin((point.x + point.z) * 60) * 0.07);
    kit.add('wood', new THREE.LatheGeometry([[0, 0], [0.17, 0], [0.235, 0.19], [0.2, 0.19], [0.15, 0.06], [0, 0.06]].map(p => new THREE.Vector2(...p)), 36), weave, stool.clone().multiply(at(0, 0.5, 0)));
    for (const [x, y, z] of [[-0.11, 0.72, 0.05], [0.1, 0.72, 0.06], [0, 0.71, -0.1], [0.01, 0.82, 0.02]]) kit.add('stone', lump(1, 2), '#dc9f5c', stool.clone().multiply(at(x, y, z, 0.4, 0, 0, [0.125, 0.09, 0.105])));
    pot(kit, 0.12, 0, 0.5, 0.42);
    blooms(kit, random, [0.12, 0.48, 0.5], [0.27, 0.24, 0.25], 26, ['#8c6fd1', '#fff4ea'], 0.12);
    pot(kit, 1.45, 0, 0.62, 0.38, '#b8644a');
    foliage(kit, random, [[1.45, 0.5, 0.62, 0.23], [1.45, 0.75, 0.62, 0.16]], 1300, 0.1);
  });
}

// ---- Lane houses ------------------------------------------------------------------------------------------------

const ROOFS = {
  gable: t => t - 0.09 * Math.sin(Math.PI * t), // slightly hollow, so the eaves flick out
  round: t => Math.sqrt(1 - (1 - t) ** 2.3),
  barn: t => (t < 0.45 ? t * 1.55 : 0.6975 + (t - 0.45) * 0.55),
};
function house(kit, random, { x, y = -0.1, z, turn, w, d, h, rise, roof, wall, tiles, door, lean = 0.02, warm = -1, scale = 1 }) {
  const shape = ROOFS[roof], half = w / 2, over = 0.24;
  const bend = crooked({ height: h, lean, taper: 0.08, sag: point => 0.1 * Math.cos(Math.PI * point.z / (d + 0.5)) * smooth(h, h + rise, point.y) });
  const grime = (point, normal) => 0.2 * (1 - smooth(0, 0.8, point.y)) + (normal.y < 0.4 ? 0.2 * smooth(h - 0.6, h + 0.05, point.y) * (1 - smooth(h, h + 0.5, point.y)) : 0);
  kit.within(at(x, y, z, turn, 0, 0, scale), { bend, grime }, () => {
    const steps = Array.from({ length: 13 }, (_, i) => i / 12);
    const gable = [vec(-half, 0, 0), vec(half, 0, 0), ...steps.map(t => vec(half * (1 - t), h + rise * shape(t), 0)), ...steps.slice(0, -1).reverse().map(t => vec(-half * (1 - t), h + rise * shape(t), 0))];
    kit.slab('plaster', gable, d, wall, at(0, 0, d / 2), { bevel: 0.06, fine: 1.1 });
    // Roof: a thick board with a cream edge, covered in rows of overlapping tiles.
    const outer = (t, lift) => vec((half + over) * (1 - t), h - 0.1 + (rise + 0.1) * shape(t) + lift, 0);
    for (const side of [-1, 1]) {
      const edge = [...steps.map(t => outer(t, 0.02)), ...steps.slice().reverse().map(t => outer(t, 0.13))].map(p => vec(p.x * side, p.y, 0));
      kit.slab('wood', side > 0 ? edge : edge.reverse(), d + 0.5, CREAM, at(0, 0, d / 2 + 0.25), { bevel: 0.025 });
      const length = Math.hypot(half + over, rise), rows = Math.round(length / 0.27), columns = Math.round((d + 0.4) / 0.32), step = (d + 0.44) / columns;
      const tile = pillow(step * 0.97, 0.075, 0.37, 1);
      for (let r = 0; r < rows; r += 1) {
        const t = (r + 0.3) / rows, p = outer(t, 0.13), ahead = outer(Math.min(1, t + 0.03), 0.13), before = outer(Math.max(0, t - 0.03), 0.13);
        const slope = Math.atan2(ahead.y - before.y, before.x - ahead.x) - 0.12;
        for (let c = 0; c <= columns; c += 1) {
          const zc = -(d + 0.44) / 2 + (c + (r % 2 ? 0.5 : 0)) * step;
          if (zc > (d + 0.5) / 2) continue;
          const normal = vec(side * Math.sin(slope), Math.cos(slope), 0), down = vec(side * Math.cos(slope), -Math.sin(slope), 0);
          const place = new THREE.Matrix4().makeBasis(vec(0, 0, -side), normal, down).setPosition(side * p.x, p.y + random(-0.01, 0.01), zc);
          kit.add('tile', tile, tone(tiles, random(-0.045, 0.045)), place.multiply(at(0, 0, 0, random(-0.035, 0.035))));
        }
      }
    }
    kit.add('tile', tube([[0, h + rise + 0.12, -d / 2 - 0.25], [0, h + rise + 0.12, 0], [0, h + rise + 0.12, d / 2 + 0.27]], 0.1, 8), tone(tiles, -0.03));
    // Chimney.
    kit.box('stone', [0.38, 1, 0.38], tone('#c9ae97', -0.03), at(half * 0.45, h + rise * 0.72, -d * 0.18), 0.05);
    kit.box('stone', [0.5, 0.12, 0.5], '#d8c2ac', at(half * 0.45, h + rise * 0.72 + 0.5, -d * 0.18), 0.04);
    pot(kit, half * 0.45, h + rise * 0.72 + 0.54, -d * 0.18, 0.28);
    // Windows and door on the front, and two windows on the long side that can be seen.
    const windowAt = (local, spec, lit) => {
      pane(kit, opening(...spec), 0.008, local, lit);
      bars(kit, spec, [0.5], CREAM, local, 0.03, 0.05);
      surround(kit, spec, 0.1, 0.14, CREAM, local, 0.13);
      kit.box('wood', [spec[2] + 0.34, 0.09, 0.26], CREAM, local.clone().multiply(at(spec[0], spec[1] - 0.1, 0.1)), 0.035);
    };
    const front = at(0, 0, d / 2);
    windowAt(front, [0, h * 0.99, 0.5, 0.72, 0.25], warm === 0);
    if (h > 2.4) for (const side of [-1, 1]) windowAt(front, [side * w * 0.25, h - 1.15, 0.52, 0.8, 0.1], warm === 1 && side < 0);
    windowAt(front, [w * 0.23, 0.85, 0.7, 0.85, 0.2], warm === 2);
    kit.box('wood', [0.8, 1.75, 0.08], door, front.clone().multiply(at(-w * 0.23, 0.9, 0.03)), 0.04);
    surround(kit, [-w * 0.23, 0, 0.8, 1.8, 0.3], 0.11, 0.16, CREAM, front, 0.13);
    const side = x * Math.cos(turn) < (6 - z) * -Math.sin(turn) ? 1 : -1;
    for (const along of [-0.24, 0.24]) windowAt(at(side * half, 0, along * d, side * Math.PI / 2), [0, h - 1.3, 0.5, 0.8, 0.1], false);
  });
}

// ---- Ground -----------------------------------------------------------------------------------------------------

// Paving, kerb and cobbles are laid out in straight rows, then curved around a point in front of the picture. Past the
// brow of the hill the lane drops out of sight.
const curved = point => {
  const radius = 8 - point.z, angle = point.x / 10;
  const x = Math.sin(angle) * radius, z = 8 - Math.cos(angle) * radius;
  point.set(x, point.y - 0.03 * Math.max(0, -z - 6.5) ** 2, z);
};
function ground(kit, random) {
  const slabs = ['#dcc1a8', '#d3b69e', '#e3cbb4'];
  kit.within(at(0, 0, 0), { bend: curved }, () => {
    kit.add('stone', sheet(30, 24, (u, v) => [mix(-9, 9, u), -0.01, mix(-1.75, 3, 1 - v)]), '#b59a89');
    let offset = 0;
    for (let z = 2.9; z > -1.7;) {
      const deep = Math.min(random(1.2, 1.45), z + 1.75);
      offset += random(0.35, 0.7);
      for (let x = -8 + (offset % 1.2); x < 8;) {
        const w = random(1, 1.5);
        kit.box('stone', [w - 0.022, 0.1, deep - 0.022], tone(slabs[Math.floor(random(0, 3))], random(-0.012, 0.012)), at(x + w / 2, -0.05 + random(-0.004, 0.004), z - deep / 2), 0.022);
        x += w;
      }
      z -= deep;
    }
    for (let x = -8; x < 8;) { const w = random(0.7, 1); kit.box('stone', [w - 0.03, 0.24, 0.26], tone('#e0cdb8', random(-0.025, 0.02)), at(x + w / 2, -0.095, -1.9), 0.05, 2); x += w; }
    kit.add('stone', sheet(40, 40, (u, v) => [mix(-9, 9, u), -0.155, mix(-14, -1.8, 1 - v)]), '#746e80');
  });
  const cobbles = [0, 1, 2].map(i => pillow(0.38 + i * 0.03, 0.08, 0.34, 2));
  const shades = ['#a89d9a', '#b5a8a0', '#988f95'];
  kit.within(at(0, 0, 0), { bend: curved }, () => {
    for (let z = -2.17, row = 0; z > -9.6; z -= 0.36, row += 1) {
      const channel = 0.7 - 0.045 * (z + 2) ** 2; // a line of pale stones winds away to the left
      for (let x = -6.4 + (row % 2) * 0.21; x < 6.4; x += 0.42) {
        const pale = Math.abs(x - channel) < 0.22;
        kit.add('stone', cobbles[Math.floor(random(0, 3))], pale ? '#dccdbd' : tone(shades[Math.floor(random(0, 3))], random(-0.04, 0.04)), at(x + random(-0.015, 0.015), -0.165 + random(-0.008, 0.008), z, random(-0.06, 0.06)));
      }
    }
  });
}
// A strip of pavement along a shop front, ending in rounded stones.
function doorstep(kit, random, place, from, to) {
  kit.within(place, {}, () => {
    for (let x = from; x < to;) { const w = random(0.6, 0.9); kit.box('stone', [w - 0.025, 0.14, 1.36], tone('#c4ad9c', random(-0.03, 0.03)), at(x + w / 2, -0.07, 0.62), 0.045, 2); x += w; }
  });
}

// ---- Far away ---------------------------------------------------------------------------------------------------

function paintSky(context, width, height) {
  const sky = context.createLinearGradient(0, 0, 0, height);
  for (const [stop, color] of [[0, '#3f9fe0'], [0.22, '#58b0e8'], [0.42, '#9ad4f2'], [0.6, '#d3ebf2'], [0.74, '#eff5ec'], [1, '#e6f1ec']]) sky.addColorStop(stop, color);
  context.fillStyle = sky;
  context.fillRect(0, 0, width, height);
  // Each puff is a ball lit from the upper left; the shaded undersides are drawn first.
  const cloud = (cx, cy, size, strength) => {
    const random = randomiser(Math.round(cx * 7 + cy));
    const puffs = Array.from({ length: 34 }, () => { const x = random(-1, 1), top = Math.sqrt(1 - x * x); return [x * 2.1, -random(0, 0.95) * top * (0.75 + 0.3 * Math.sin(x * 5)), random(0.24, 0.5) * (0.45 + top * 0.65)]; }).sort((a, b) => a[1] - b[1]);
    for (const [color, dx, dy, grow] of [['195,216,236', 0.05, 0.13, 1.06], ['236,243,247', 0, 0.03, 1], ['255,251,242', -0.07, -0.07, 0.86]]) for (const [x, y, r] of puffs) {
      const px = cx + (x + dx) * size, py = cy + (y + dy) * size, radius = r * size * grow;
      const ball = context.createRadialGradient(px, py, radius * 0.35, px, py, radius);
      ball.addColorStop(0, `rgba(${color},${strength})`);
      ball.addColorStop(1, `rgba(${color},0)`);
      context.fillStyle = ball;
      context.fillRect(px - radius, py - radius, radius * 2, radius * 2);
    }
  };
  for (const [x, y, size, strength] of [[0.39, 0.52, 51, 0.75], [0.52, 0.33, 37, 0.5], [0.69, 0.5, 51, 0.5], [0.17, 0.4, 60, 0.6], [0.88, 0.42, 58, 0.5]]) cloud(width * x, height * y, size, strength);
}
function paintHill(context, width, height) {
  const ridge = x => height * (0.34 + 0.1 * Math.sin(x * 5.2 + 0.6) - 0.05 * Math.sin(x * 13));
  const hill = (lift, top, bottom) => {
    const fill = context.createLinearGradient(0, height * 0.2, 0, height);
    fill.addColorStop(0, top);
    fill.addColorStop(1, bottom);
    context.fillStyle = fill;
    context.beginPath();
    context.moveTo(0, height);
    for (let i = 0; i <= 80; i += 1) context.lineTo(i / 80 * width, ridge(i / 80 + lift) + lift * height * 0.5);
    context.lineTo(width, height);
    context.fill();
  };
  hill(0, '#b9d9e2', '#d0e5e8');
  hill(0.36, '#a3cbd4', '#c6dfe2');
  const random = randomiser(5);
  for (let i = 0; i < 46; i += 1) {
    const x = random(0, width), y = mix(ridge(x / width + 0.36) + height * 0.21, height * 0.8, random()), s = random(13, 21);
    context.fillStyle = ['#b9d0de', '#c9dae2', '#d3dcdc'][i % 3];
    context.fillRect(x, y, s, s * 0.8);
    context.fillStyle = ['#8fafcb', '#a3b4cb', '#b8b4c2'][i % 3];
    context.beginPath();
    context.moveTo(x - 3, y); context.lineTo(x + s / 2, y - s * 0.6); context.lineTo(x + s + 3, y);
    context.fill();
  }
}

// ---- The whole set ----------------------------------------------------------------------------------------------

// `slide` moves the shops apart; `environment` is only for metal and glass, which need something to reflect.
export function buildSet(slide, environment) {
  const scene = new THREE.Scene();
  const textures = [], materials = {};
  const dispose = () => {
    scene.traverse(node => { node.geometry?.dispose(); if (node.isMesh) node.material.dispose(); if (node.isDirectionalLight) node.dispose(); });
    for (const material of Object.values(materials)) material.dispose();
    for (const texture of textures) texture.dispose();
  };
  const keep = texture => { textures.push(texture); return texture; };
  const plaster = keep(plasterGrain());
  const wood = keep(woodGrain());
  const stone = keep(stoneGrain());
  // The grain textures are light grey; the extra strength keeps the average colour as chosen.
  const standard = options => new THREE.MeshStandardMaterial({ vertexColors: true, color: options.map ? new THREE.Color(1.28, 1.28, 1.28) : 0xffffff, ...options });
  Object.assign(materials, {
    plaster: standard({ map: plaster, bumpMap: plaster, bumpScale: 1.6, roughness: 0.92 }),
    wood: standard({ map: wood, bumpMap: wood, bumpScale: 0.8, roughness: 0.55 }),
    stone: standard({ map: stone, bumpMap: stone, bumpScale: 0.7, roughness: 0.85 }),
    tile: standard({ map: stone, bumpMap: stone, bumpScale: 1, roughness: 0.7 }),
    cloth: standard({ roughness: 0.9, side: THREE.DoubleSide }),
    leaf: standard({ roughness: 0.7 }),
    metal: standard({ roughness: 0.42, metalness: 0.65, envMap: environment, envMapIntensity: 0.9, side: THREE.DoubleSide }),
    glass: standard({ roughness: 0.15, envMap: environment, envMapIntensity: 0.35 }),
    glow: new THREE.MeshBasicMaterial({ vertexColors: true }),
    sheen: new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.22, depthWrite: false }),
  });

  const kit = new Kit(), random = randomiser(11);
  ground(kit, random);
  const left = at(mix(-1.5, -2.45, slide), 0, -4.2, 0.84), right = at(mix(2.14, 3.02, slide), 0, -4.6, -0.8);
  doorstep(kit, random, left, -4.4, 0.35);
  doorstep(kit, random, right, -0.25, 4.6);
  flowerShop(kit, random, left);
  bakery(kit, random, right);
  const near = mix(0.66, 1, slide), far = mix(0.64, 1, slide);
  for (const spec of [
    { x: -4.75 * near, z: -9.6, turn: 0.62, w: 2.8, d: 3, h: 2.7, rise: 1.6, roof: 'gable', wall: '#c9b6d6', tiles: '#6f6a98', door: '#55838f', lean: 0.03, warm: 2 },
    { x: -4.6 * near, y: -1.3, z: -16.5, turn: 0.4, w: 3, d: 3, h: 2.7, rise: 1.6, roof: 'round', wall: '#e9c9b4', tiles: '#b4655a', door: '#6f6a98', lean: -0.03 },
    { x: 0.6 * far, y: -1.6, z: -17.5, turn: 0.1, w: 3, d: 3, h: 2.5, rise: 1.5, roof: 'barn', wall: '#b4c9df', tiles: '#6f6a98', door: '#b4655a' },
    { x: 3.9 * far, y: -2.7, z: -16, turn: -0.35, w: 2.9, d: 3, h: 2.7, rise: 1.5, roof: 'gable', wall: '#9cc7be', tiles: '#b4655a', door: '#55838f', lean: 0.03, warm: 1 },
    { x: 6.7 * far, y: -2.9, z: -19, turn: -0.5, w: 3, d: 3, h: 3, rise: 1.7, roof: 'round', wall: '#d9a2a0', tiles: '#55838f', door: '#6f6a98', lean: -0.03 },
    { x: 3.2 * far, y: -4, z: -23, turn: 0.2, w: 3.1, d: 3, h: 3, rise: 1.7, roof: 'barn', wall: '#e9c9b4', tiles: '#6f6a98', door: '#55838f' },
  ]) { house(kit, random, spec); }
  tree(kit, random, -3 * near, -0.2, -7.6, 0.95);
  tree(kit, random, 5.6 * far, -2.6, -14, 1);
  tree(kit, random, 2 * far, -2.2, -14.5, 0.85);
  // A low garden wall on the brow of the hill, with greenery spilling over it.
  kit.within(at(0, -0.12, 0), { bend: curved, grime: point => 0.2 * (1 - smooth(0, 0.3, point.y)) }, () => {
    for (let x = 0.2; x < 5.5; x += 0.5) {
      kit.box('stone', [0.485, 0.42, 0.3], tone('#cbb7a6', random(-0.04, 0.04)), at(x, 0.2, -8.6), 0.05);
      kit.box('stone', [0.49, 0.1, 0.42], tone('#e0cdb8', random(-0.02, 0.02)), at(x, 0.45, -8.6), 0.04);
    }
    for (let x = 0.4; x < 5; x += 0.62) blooms(kit, random, [x + random(-0.15, 0.15), 0.5, -8.55], [0.34, random(0.14, 0.26), 0.26], 11, [x % 1.2 < 0.6 ? '#fff4ea' : '#ff8c6b', '#f0567a'], 0.14);
  });
  kit.meshes(materials, scene);

  const card = (texture, width, height, x, y, z, transparent) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshBasicMaterial({ map: keep(texture), transparent, fog: false }));
    mesh.position.set(x, y, z);
    scene.add(mesh);
  };
  card(painted(1536, 640, paintSky), 78, 32.5, 0, 4.6, -40, false);
  card(painted(1536, 256, paintHill), 66, 11, 0, -1.7, -34, true);

  scene.fog = new THREE.Fog(HAZE, 12.5, 33);
  const sun = new THREE.DirectionalLight('#ffe8c2', 4.3), sky = new THREE.DirectionalLight('#ffffff', 3.2);
  for (const light of [sun, sky]) {
    light.target.position.set(0, 0, -6);
    light.castShadow = true;
    light.shadow.mapSize.setScalar(2048);
    light.shadow.radius = 0; // the averaging softens the edges; three's own blur would leave a dot pattern
    light.shadow.normalBias = 0.03;
    light.shadow.bias = -0.0005;
    Object.assign(light.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 50 });
    scene.add(light, light.target);
  }
  const bounce = new THREE.HemisphereLight('#8fc4f2', '#f0c49a', 0.85);
  const glow = new THREE.PointLight('#ff9a78', 5, 5, 2); // sunlight thrown back by the coral wall
  glow.position.set(right.elements[12] - 0.8, 0.9, -4.2);
  const paving = new THREE.DirectionalLight('#ffdcb4', 0.75); // and by the paving, up into the shaded shop front
  paving.position.set(0.8, -0.3, 0.6);
  scene.add(bounce, glow, paving);
  const horizon = new THREE.Color('#ddebf2'), zenith = new THREE.Color('#8fc4f2'), mixed = new THREE.Color();
  return { scene, sun, sky, skyColor: height => mixed.lerpColors(horizon, zenith, height), dispose };
}
