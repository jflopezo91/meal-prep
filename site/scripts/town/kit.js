import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { TessellateModifier } from 'three/examples/jsm/modifiers/TessellateModifier.js';
import { painted, randomiser } from '../../src/components/stages/townShared.js';

// Modelling tools for the street. Everything is merged into one mesh per surface, coloured per vertex, so the whole
// set costs about ten draw calls.

export const mix = (a, b, t) => a + (b - a) * t;
export const clamp01 = value => Math.min(1, Math.max(0, value));
export const smooth = (from, to, value) => { const t = clamp01((value - from) / (to - from)); return t * t * (3 - 2 * t); };
export const at = (x, y, z, turn = 0, tilt = 0, roll = 0, scale = 1) => new THREE.Matrix4().compose(
  new THREE.Vector3(x, y, z),
  new THREE.Quaternion().setFromEuler(new THREE.Euler(tilt, turn, roll, 'YXZ')),
  Array.isArray(scale) ? new THREE.Vector3(...scale) : new THREE.Vector3(scale, scale, scale),
);

const CREASE = new THREE.Color('#5a4e72'); // painted occlusion darkens towards this, never towards black
const point = new THREE.Vector3(), normal = new THREE.Vector3(), tint = new THREE.Color();
const alongA = new THREE.Vector3(), alongB = new THREE.Vector3(), bentA = new THREE.Vector3(), bentB = new THREE.Vector3();

export class Kit {
  parts = new Map();
  queue = []; // added geometry, merged at the end
  place = new THREE.Matrix4(); // where the current building stands
  bend = null; // (point) => void: the building's taper, bulge and lean, shared by its walls and trim
  grime = null; // (point) => 0..1: painted occlusion

  // Build something in its own coordinates.
  within(place, { bend = null, grime = null }, build) {
    const before = [this.place, this.bend, this.grime];
    Object.assign(this, { place: before[0].clone().multiply(place), bend, grime });
    build();
    [this.place, this.bend, this.grime] = before;
  }

  part(surface) {
    if (!this.parts.has(surface)) this.parts.set(surface, { position: [], normal: [], uv: [], color: [], index: [] });
    return this.parts.get(surface);
  }

  // `geometry` may be a function that makes one. `color` is a hex string, or a function (point, normal, colour) that
  // sets the colour at a vertex.
  add(surface, geometry, color, local = new THREE.Matrix4()) {
    this.queue.push({ surface, geometry, color, local, place: this.place, bend: this.bend, grime: this.grime });
  }

  merge({ surface, geometry: source, color, local, place, bend, grime }) {
    const geometry = typeof source === 'function' ? source() : source;
    const part = this.part(surface), start = part.position.length / 3;
    const { position, normal: normals, index } = { ...geometry.attributes, index: geometry.index };
    const turn = new THREE.Matrix3().getNormalMatrix(local), world = new THREE.Matrix3().getNormalMatrix(place);
    const plain = typeof color === 'string' ? new THREE.Color(color) : null;
    for (let i = 0; i < position.count; i += 1) {
      point.fromBufferAttribute(position, i).applyMatrix4(local);
      normal.fromBufferAttribute(normals, i).applyMatrix3(turn).normalize();
      if (plain) tint.copy(plain); else color(point, normal, tint);
      if (grime) tint.lerp(CREASE, grime(point, normal));
      // Texture coordinates in metres, seen along the main direction of the surface.
      const ax = Math.abs(normal.x), ay = Math.abs(normal.y), az = Math.abs(normal.z);
      if (ay > ax && ay > az) part.uv.push(point.x, point.z);
      else if (ax > az) part.uv.push(point.z, point.y);
      else part.uv.push(point.x, point.y);
      if (bend) {
        // Bend two directions along the surface too: their cross product is the bent normal.
        alongA.set(ax < 0.5 ? 1 : 0, ax < 0.5 ? 0 : 1, 0).cross(normal).normalize();
        alongB.crossVectors(normal, alongA);
        bentA.copy(point).addScaledVector(alongA, 0.02);
        bentB.copy(point).addScaledVector(alongB, 0.02);
        bend(point); bend(bentA); bend(bentB);
        normal.crossVectors(bentA.sub(point), bentB.sub(point)).normalize();
      }
      point.applyMatrix4(place);
      normal.applyMatrix3(world).normalize();
      part.position.push(point.x, point.y, point.z);
      part.normal.push(normal.x, normal.y, normal.z);
      part.color.push(tint.r, tint.g, tint.b);
    }
    if (index) for (let i = 0; i < index.count; i += 1) part.index.push(start + index.getX(i));
    else for (let i = 0; i < position.count; i += 1) part.index.push(start + i);
  }

  box(surface, [width, height, depth], color, local, radius = 0.04, segments = 2) {
    this.add(surface, () => new RoundedBoxGeometry(width, height, depth, segments, Math.min(radius, width / 2.01, height / 2.01, depth / 2.01)), color, local);
  }

  // A closed outline pushed back into a slab with rounded edges; `holes` go right through. Its front is at z 0.
  slab(surface, outline, depth, color, local, { holes = [], bevel = 0.03, fine = 0 } = {}) {
    this.add(surface, () => {
      const shape = new THREE.Shape(outline);
      shape.holes = holes.map(hole => new THREE.Path(hole));
      const geometry = new THREE.ExtrudeGeometry(shape, { depth: Math.max(0.001, depth - bevel * 2), bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: bevel > 0.03 ? 2 : 1, curveSegments: 1 });
      geometry.translate(0, 0, bevel - depth);
      return fine ? new TessellateModifier(fine, 5).modify(geometry) : geometry; // enough vertices for `bend` to curve it
    }, color, local);
  }

  // A leaf: a folded diamond that takes the normal of the clump it sits on, so foliage shades softly as one mass.
  leaf(centre, outward, size, spin, color) {
    const part = this.part('leaf'), start = part.position.length / 3;
    const side = new THREE.Vector3(-outward.z, 0.001, outward.x).normalize().applyAxisAngle(outward, spin);
    const tip = new THREE.Vector3().crossVectors(outward, side);
    for (const [s, t, o] of [[0, -0.5, -0.12], [0.34, 0, 0.1], [0, 0.6, -0.1], [-0.34, 0, 0.1]]) {
      point.copy(centre).addScaledVector(side, s * size).addScaledVector(tip, t * size).addScaledVector(outward, o * size);
      normal.copy(outward).addScaledVector(side, s * 0.9);
      if (this.bend) this.bend(point);
      point.applyMatrix4(this.place);
      normal.transformDirection(this.place);
      part.position.push(point.x, point.y, point.z);
      part.normal.push(normal.x, normal.y, normal.z);
      part.color.push(color.r, color.g, color.b);
      part.uv.push(0, 0);
    }
    // Both windings with the same normal: a double-sided material would flip it and speckle the crown.
    for (const corner of [0, 1, 2, 0, 2, 3, 0, 2, 1, 0, 3, 2]) part.index.push(start + corner);
  }

  // Merges everything into one mesh per surface.
  meshes(materials, parent) {
    for (const item of this.queue) this.merge(item);
    this.queue = [];
    for (const [surface, part] of this.parts) {
      const geometry = new THREE.BufferGeometry();
      for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2], ['color', 3]]) geometry.setAttribute(name, new THREE.Float32BufferAttribute(part[name], size));
      geometry.setIndex(part.index);
      const mesh = new THREE.Mesh(geometry, materials[surface]);
      mesh.castShadow = !['glass', 'glow'].includes(surface);
      mesh.receiveShadow = true;
      parent.add(mesh);
    }
    this.parts.clear();
  }
}

// Points around a window or door: flat bottom, and a top that rises by `arch` in the middle.
export function opening(centre, bottom, width, height, arch = 0, grow = 0) {
  const half = width / 2 + grow, low = bottom - grow, spring = bottom + height - arch;
  const points = [new THREE.Vector2(centre - half, low), new THREE.Vector2(centre + half, low)];
  if (!arch) points.push(new THREE.Vector2(centre + half, spring + grow), new THREE.Vector2(centre - half, spring + grow));
  else for (let i = 0; i <= 10; i += 1) points.push(new THREE.Vector2(centre + Math.cos(i / 10 * Math.PI) * half, spring + Math.sin(i / 10 * Math.PI) * (arch + grow)));
  return points;
}
// A rectangular grid bent by `place(u, v)`, which returns [x, y, z].
export function sheet(columns, rows, place) {
  const geometry = new THREE.PlaneGeometry(1, 1, columns, rows), { position, uv } = geometry.attributes;
  for (let i = 0; i < position.count; i += 1) position.setXYZ(i, ...place(uv.getX(i), uv.getY(i)));
  geometry.computeVertexNormals();
  return geometry;
}
// A stone or tile: a rounded top with no underside.
export function pillow(width, height, depth, cells = 3) {
  const geometry = new THREE.PlaneGeometry(1, 1, cells + 2, cells + 2).rotateX(-Math.PI / 2), { position } = geometry.attributes;
  const step = 1 / (cells + 2);
  const spread = value => { // the outer ring of cells becomes the sides
    const inner = (Math.abs(value) - (0.5 - step)) / step;
    return inner > 0.5 ? Math.sign(value) * 0.5 : value * 0.45 / (0.5 - step);
  };
  for (let i = 0; i < position.count; i += 1) {
    const u = position.getX(i), v = position.getZ(i), rim = Math.max(Math.abs(u), Math.abs(v)) > 0.499;
    const x = spread(u), z = spread(v), dome = 1 - 0.28 * ((x * 2) ** 4 + (z * 2) ** 4) - 0.18 * (x * x + z * z) * 2;
    position.setXYZ(i, x * width * (1 - 0.06 * (z * 2) ** 4), rim ? 0 : dome * height, z * depth * (1 - 0.06 * (x * 2) ** 4));
  }
  geometry.computeVertexNormals();
  return geometry;
}
export function lump(radius, detail = 2, wobble = 0, seed = 1) {
  const geometry = new THREE.SphereGeometry(radius, 8 * detail, 5 * detail), { position } = geometry.attributes;
  if (wobble) {
    for (let i = 0; i < position.count; i += 1) {
      const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
      const swell = 1 + wobble * Math.sin(x * 4 / radius + seed) * Math.sin(y * 3 / radius + seed * 2) * Math.cos(z * 4 / radius);
      position.setXYZ(i, x * swell, y * swell, z * swell);
    }
    geometry.computeVertexNormals();
  }
  return geometry;
}
export const tube = (points, radius, segments = 16, sides = 8) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p))), segments, radius, sides);

// ---- Painted textures -------------------------------------------------------------------------------------------

// A light grey tile that repeats without seams; it multiplies the vertex colour and doubles as the bump map.
function grain(repeat, base, marks) {
  const texture = painted(256, 256, (context, size) => {
    context.fillStyle = `rgb(${base},${base},${base})`;
    context.fillRect(0, 0, size, size);
    const wrapped = (x, y, reach, draw) => {
      for (const dx of [-size, 0, size]) for (const dy of [-size, 0, size]) {
        if (x + dx + reach < 0 || x + dx - reach > size || y + dy + reach < 0 || y + dy - reach > size) continue;
        context.save();
        context.translate(x + dx, y + dy);
        draw();
        context.restore();
      }
    };
    marks(context, wrapped, randomiser(base));
  });
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.setScalar(repeat);
  texture.anisotropy = 4;
  return texture;
}
const blotches = (context, wrapped, random, count, size, strength) => {
  for (let i = 0; i < count; i += 1) {
    const radius = random(size * 0.5, size), light = random() > 0.5 ? 255 : 90;
    wrapped(random(0, 256), random(0, 256), radius, () => {
      const fade = context.createRadialGradient(0, 0, 0, 0, 0, radius);
      fade.addColorStop(0, `rgba(${light},${light},${light},${strength})`);
      fade.addColorStop(1, `rgba(${light},${light},${light},0)`);
      context.fillStyle = fade;
      context.fillRect(-radius, -radius, radius * 2, radius * 2);
    });
  }
};
export const plasterGrain = () => grain(0.55, 232, (context, wrapped, random) => {
  blotches(context, wrapped, random, 40, 70, 0.13);
  context.lineCap = 'round';
  for (let i = 0; i < 260; i += 1) { // trowel strokes
    const light = random() > 0.5 ? 255 : 130, length = random(10, 34);
    wrapped(random(0, 256), random(0, 256), length, () => {
      context.rotate(random(-0.7, 0.7));
      context.strokeStyle = `rgba(${light},${light},${light},0.16)`;
      context.lineWidth = random(1.5, 5);
      context.beginPath();
      context.arc(0, length, length, -Math.PI / 2 - 0.5, -Math.PI / 2 + 0.5);
      context.stroke();
    });
  }
});
export const woodGrain = () => grain(1.1, 226, (context, wrapped, random) => {
  for (let i = 0; i < 190; i += 1) {
    const light = random() > 0.45 ? 255 : 110, x = random(0, 256), sway = random(-3, 3);
    context.strokeStyle = `rgba(${light},${light},${light},${random(0.05, 0.2)})`;
    context.lineWidth = random(0.8, 3);
    context.beginPath();
    context.moveTo(x, 0);
    context.bezierCurveTo(x + sway, 85, x - sway, 170, x, 256);
    context.stroke();
  }
});
export const stoneGrain = () => grain(0.8, 228, (context, wrapped, random) => {
  blotches(context, wrapped, random, 40, 60, 0.025);
  for (let i = 0; i < 1500; i += 1) {
    const light = random() > 0.5 ? 255 : 100;
    context.fillStyle = `rgba(${light},${light},${light},${random(0.08, 0.26)})`;
    context.fillRect(random(0, 256), random(0, 256), random(1, 2.6), random(1, 2.6));
  }
});
