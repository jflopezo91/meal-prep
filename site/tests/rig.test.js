import assert from 'node:assert/strict';
import test from 'node:test';
import { detach, separate, skinWeights, strongest, weld } from '../scripts/characters/skin.mjs';

// A closed box between two corners, as quads split into triangles.
function box([x0, y0, z0], [x1, y1, z1], start) {
  const points = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]];
  const quads = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [2, 3, 7, 6], [1, 2, 6, 5], [0, 4, 7, 3]];
  return { points, faces: quads.flatMap(([a, b, c, d]) => [[a, b, c], [a, c, d]]).map(face => face.map(i => i + start)) };
}

test('weights do not leak to a part that is close but not connected', () => {
  const body = box([0, 0, 0], [1, 1, 1], 0), arm = box([-0.2, 0, 0], [-0.01, 1, 1], 8);
  const bones = [{ name: 'hips', at: [0.5, 0, 0.5] }, { name: 'arm', at: [-0.1, 1, 0.5] }];
  const limbs = [{ bones: ['arm'], blend: [0], tip: [-0.1, 0, 0.5], reach: [5, 6], radius: [9, 10] }];
  const weights = skinWeights([...body.points, ...arm.points], [...body.faces, ...arm.faces], { bones, trunk: [['hips', 0]], limbs, smoothing: 3 });
  weights.slice(0, 8).forEach(row => assert.equal(row[1], 0));
  weights.slice(8).forEach(row => assert.ok(row[1] > 0.999));
});

test('the four strongest weights add up exactly', () => {
  const { bones, values } = strongest([0.1, 0.3, 0.05, 0.2, 0.15, 0.2]);
  assert.equal(values.reduce((sum, value) => sum + value, 0), 65535);
  assert.deepEqual([...bones].sort(), [1, 3, 4, 5]);
});

test('vertices on a texture seam count as one', () => {
  assert.deepEqual(weld([[0, 0, 0], [1, 0, 0], [0, 0, 0]]), [0, 1, 0]);
});

test('separating two parts leaves two closed surfaces', () => {
  // A dumbbell: near block, narrow neck, far block, each a ring of four points.
  const rings = [[-2, 1], [-1, 1], [-0.5, 0.2], [0, 0.2], [0.5, 0.2], [1, 1], [2, 1]];
  const positions = rings.flatMap(([x, r]) => [[x, -r, -r], [x, -r, r], [x, r, r], [x, r, -r]]), faces = [[0, 2, 3], [0, 1, 2], [24, 27, 26], [24, 26, 25]];
  for (let ring = 0; ring < rings.length - 1; ring += 1) {
    for (let i = 0; i < 4; i += 1) { const a = ring * 4 + i, b = ring * 4 + (i + 1) % 4; faces.push([a, b + 4, b], [a, a + 4, b + 4]); }
  }
  const mesh = { positions, faces, normals: positions.map(() => [0, 1, 0]), uvs: positions.map(() => [0, 0]) };
  const result = separate(mesh, { below: 9, near: [[-2, 0, 0], [-1.2, 0, 0]], radius: 1.1, slim: [9, 9], farX: 0.9, colours: [{ at: [2, 0, 0] }] });
  const edges = new Map(), parts = new Map();
  const root = id => { let at = id; while (parts.has(at) && parts.get(at) !== at) at = parts.get(at); return at; };
  for (const face of result.faces) {
    face.map(i => result.ids[i]).forEach((a, i, ids) => {
      const b = ids[(i + 1) % 3], key = [a, b].sort((p, q) => p - q).join();
      edges.set(key, (edges.get(key) ?? 0) + 1);
      parts.set(root(a), root(b));
    });
  }
  assert.ok([...edges.values()].every(count => count === 2));
  assert.equal(new Set(result.ids.map(root)).size, 2);
  assert.equal(result.seams.length, 1);
});

test('a detached limb leaves the body closed and takes a closed stub with it', () => {
  // A limb of square rings along x, standing out of a block.
  const rings = [[-1, 1], [0, 1], [0.1, 0.2], [0.5, 0.2], [1, 0.2]];
  const positions = rings.flatMap(([x, r]) => [[x, -r, -r], [x, -r, r], [x, r, r], [x, r, -r]]), faces = [[0, 2, 3], [0, 1, 2], [16, 19, 18], [16, 18, 17]];
  for (let ring = 0; ring < rings.length - 1; ring += 1) {
    for (let i = 0; i < 4; i += 1) { const a = ring * 4 + i, b = ring * 4 + (i + 1) % 4; faces.push([a, b + 4, b], [a, a + 4, b + 4]); }
  }
  const mesh = { positions, faces, normals: positions.map(() => [0, 1, 0]), uvs: positions.map(() => [0, 0]) };
  const result = detach(mesh, { at: [0.3, 0, 0], out: [1, 0, 0], tip: [1, 0, 0], into: [-0.3, 0, 0], narrow: 0.5, colour: [0, 1, 1] });
  const edges = new Map(), parts = new Map();
  const root = id => { let at = id; while (parts.has(at) && parts.get(at) !== at) at = parts.get(at); return at; };
  for (const face of result.faces) {
    face.map(i => result.ids[i]).forEach((a, i, ids) => {
      const b = ids[(i + 1) % 3];
      edges.set(`${a},${b}`, (edges.get(`${a},${b}`) ?? 0) + 1);
      parts.set(root(a), root(b));
    });
  }
  // Every edge is met once from each side, and the two parts no longer hang together.
  for (const [key, count] of edges) assert.ok(count === 1 && edges.get(key.split(',').reverse().join()) === 1, key);
  assert.equal(new Set(result.ids.map(root)).size, 2);
  assert.deepEqual(result.positions.slice(0, positions.length), positions);
});
