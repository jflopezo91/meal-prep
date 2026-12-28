// The geometry behind rig.mjs: measuring along the surface, freeing parts that touch, and skin weights.

export const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export const smoothstep = (low, high, value) => {
  const t = Math.min(1, Math.max(0, (value - low) / (high - low || 1e-9)));
  return t * t * (3 - 2 * t);
};

// Vertices that share a place get one id, so that a seam in the texture does not count as a gap.
export function weld(positions) {
  const known = new Map();
  return positions.map(position => {
    const key = position.join();
    if (!known.has(key)) known.set(key, known.size);
    return known.get(key);
  });
}

// Where a point lies along a line of joints: how far along it, and how far from it.
export function along(point, joints) {
  let best = { at: 0, off: Infinity }, start = 0;
  for (let i = 0; i + 1 < joints.length; i += 1) {
    const a = joints[i], b = joints[i + 1], length = distance(a, b);
    const t = Math.min(1, Math.max(0, a.reduce((sum, value, k) => sum + (point[k] - value) * (b[k] - value), 0) / length ** 2));
    const off = distance(point, a.map((value, k) => value + (b[k] - value) * t));
    if (off < best.off) best = { at: start + t * length, off };
    start += length;
  }
  return best;
}

export function neighbours(faces, count) {
  const sets = Array.from({ length: count }, () => new Set());
  for (const [a, b, c] of faces) { sets[a].add(b).add(c); sets[b].add(a).add(c); sets[c].add(a).add(b); }
  return sets.map(set => [...set]);
}

const nearest = (points, place) => points.reduce((best, point, i) => (distance(point, place) < distance(points[best], place) ? i : best), 0);

// Shortest way over the surface from the seeds to every other vertex.
export function surfaceDistance(points, links, seeds) {
  const reach = new Float64Array(points.length).fill(Infinity), queue = new Set(seeds);
  for (const seed of seeds) reach[seed] = 0;
  while (queue.size) {
    let next = -1;
    for (const i of queue) if (next < 0 || reach[i] < reach[next]) next = i;
    queue.delete(next);
    for (const i of links[next]) {
      const length = reach[next] + distance(points[next], points[i]);
      if (length < reach[i]) { reach[i] = length; queue.add(i); }
    }
  }
  return reach;
}
// The vertex nearest to `tip`, with all that hangs together with it below the height `floor`.
function limbSeeds(points, links, tip, floor) {
  const seeds = [nearest(points, tip)], seen = new Set(seeds);
  if (floor !== undefined) for (const seed of seeds) for (const i of links[seed]) if (!seen.has(i) && points[i][1] < floor) { seen.add(i); seeds.push(i); }
  return seeds;
}

// The shortest seam that separates the `near` faces from the `far` ones (max-flow, min-cut over shared edges).
// Seams run along creases where they can: parts that touch meet at an inward angle.
// `kind(face)` answers 'near', 'far', 'between' or null for faces to leave out. Returns the near side's faces.
export function shortestSeam(points, faces, kind) {
  const normals = faces.map(([a, b, c]) => {
    const p = points[b].map((value, k) => value - points[a][k]), q = points[c].map((value, k) => value - points[a][k]);
    const cross = p.map((_, k) => p[(k + 1) % 3] * q[(k + 2) % 3] - p[(k + 2) % 3] * q[(k + 1) % 3]), size = Math.hypot(...cross) || 1;
    return cross.map(value => value / size);
  });
  // From 1 on flat or outward edges down to 0.05 in a sharp crease.
  const ease = (f, g) => {
    const apart = faces[g].reduce((sum, id) => sum + normals[f].reduce((dot, value, k) => dot + value * (points[id][k] - points[faces[f][0]][k]), 0), 0);
    const turn = 1 - normals[f].reduce((sum, value, k) => sum + value * normals[g][k], 0);
    return apart > 0 ? Math.max(0.05, 1 - turn * 1.6) : 1;
  };
  const links = faces.map(() => []), edges = new Map(), kinds = faces.map(kind);
  faces.forEach((face, f) => {
    if (!kinds[f]) return;
    face.forEach((a, i) => {
      const b = face[(i + 1) % 3], key = a < b ? `${a}_${b}` : `${b}_${a}`, other = edges.get(key);
      if (other === undefined) { edges.set(key, f); return; }
      const there = { to: other, room: distance(points[a], points[b]) * ease(f, other) }, back = { to: f, room: there.room };
      there.back = back;
      back.back = there;
      links[f].push(there);
      links[other].push(back);
    });
  });
  for (;;) {
    const cameBy = new Map(), queue = [];
    kinds.forEach((value, f) => { if (value === 'near') { cameBy.set(f, null); queue.push(f); } });
    let end = -1;
    for (let i = 0; i < queue.length && end < 0; i += 1) {
      for (const link of links[queue[i]]) {
        if (link.room < 1e-9 || cameBy.has(link.to)) continue;
        cameBy.set(link.to, link);
        if (kinds[link.to] === 'far') { end = link.to; break; }
        queue.push(link.to);
      }
    }
    if (end < 0) return new Set(cameBy.keys());
    let room = Infinity;
    for (let link = cameBy.get(end); link; link = cameBy.get(link.back.to)) room = Math.min(room, link.room);
    for (let link = cameBy.get(end); link; link = cameBy.get(link.back.to)) { link.room -= room; link.back.room += room; }
  }
}

// Where two parts of the sculpture touch they are one surface. Opens the seam between them and closes both sides with
// a lid in the colour found there, so that they can move apart. The limb follows the line `near`; whatever is more than
// `slim` away from it (above the hand) or beyond `farX` belongs to the body.
export function separate(mesh, { below, near, radius, slim: [slimRadius, slimAbove], farX, colours, stain = 0 }) {
  const ids = weld(mesh.positions), points = [];
  ids.forEach((id, i) => { points[id] = mesh.positions[i]; });
  const faces = mesh.faces.map(face => face.map(i => ids[i])), outside = face => face.some(id => points[id][1] > below);
  const side = shortestSeam(points, faces, face => {
    if (outside(face)) return null;
    const centre = [0, 1, 2].map(k => face.reduce((sum, id) => sum + points[id][k], 0) / 3), { off } = along(centre, near);
    if (off < radius) return 'near';
    return centre[0] > farX || centre[1] > slimAbove && off > slimRadius ? 'far' : 'between';
  });
  // Edges of the near side whose other face is on the far side; faces outside the region do not count.
  const owner = new Map(), seam = new Map();
  faces.forEach((face, f) => face.forEach((a, i) => owner.set(`${a}_${face[(i + 1) % 3]}`, f)));
  for (const f of side) {
    faces[f].forEach((a, i) => {
      const b = faces[f][(i + 1) % 3], other = owner.get(`${b}_${a}`);
      if (side.has(other) || outside(faces[other])) return;
      if (seam.has(a)) throw new Error('The seam crosses itself');
      seam.set(a, { a, b, near: f, far: other });
    });
  }
  const isSeam = (a, b) => seam.get(a)?.b === b || seam.get(b)?.b === a;

  // The seam in pieces: closed loops, or a slit that ends at the edge of the region, where the parts stay joined.
  const pieces = [], left = new Map(seam), entered = new Set([...seam.values()].map(({ b }) => b));
  while (left.size) {
    const piece = [], first = left.get([...left.keys()].find(a => !entered.has(a)) ?? left.keys().next().value);
    for (let edge = first; edge && left.delete(edge.a); edge = left.get(edge.b)) piece.push(edge);
    const last = piece.at(-1);
    if (last.b !== first.a) piece.push({ ...last, a: last.b, b: first.a });
    pieces.push(piece);
  }

  const positions = [...mesh.positions], normals = [...mesh.normals], uvs = [...mesh.uvs], split = ids.slice();
  const copies = new Map(), twins = new Map(), result = mesh.faces.map(face => [...face]), around = new Map();
  let next = points.length;
  const add = (position, normal, uv, id) => { positions.push(position); normals.push(normal); uvs.push(uv); split.push(id); return positions.length - 1; };
  faces.forEach((face, f) => { for (const id of face) if (seam.has(id) || entered.has(id)) around.set(id, [...around.get(id) ?? [], f]); });
  for (const [id, fan] of around) {
    // The faces around this vertex that hang together with the near side without crossing the seam.
    const group = fan.filter(f => side.has(f)), seen = new Set(group);
    for (const f of group) {
      const at = faces[f].indexOf(id);
      for (const other of [faces[f][(at + 1) % 3], faces[f][(at + 2) % 3]]) {
        if (isSeam(id, other)) continue;
        for (const g of [owner.get(`${id}_${other}`), owner.get(`${other}_${id}`)]) if (!seen.has(g)) { seen.add(g); group.push(g); }
      }
    }
    if (group.length === fan.length) continue; // the end of a slit
    twins.set(id, next++);
    for (const f of group) {
      const corner = faces[f].indexOf(id), i = mesh.faces[f][corner];
      if (!copies.has(i)) copies.set(i, add(mesh.positions[i], mesh.normals[i], mesh.uvs[i], twins.get(id)));
      result[f][corner] = copies.get(i);
    }
  }
  // One lid per piece and side. Its triangles take their colour from the other side of the limb, or for the far side
  // from the first place in `colours` that is meant for their height.
  const isNearCorner = mesh.positions.map(() => false), LEAP = 0.12;
  for (const f of side) for (const i of mesh.faces[f]) isNearCorner[i] = true;
  const colourAt = (place, wantNear) => {
    let best = -1, closest = Infinity;
    mesh.positions.forEach((position, i) => {
      if (isNearCorner[i] !== wantNear || around.has(ids[i])) return;
      const gap = distance(position, place);
      if (gap < closest) { closest = gap; best = i; }
    });
    return mesh.uvs[best];
  };
  const scar = [...twins.keys()]; // what stays behind on the body
  for (const piece of pieces) {
    const middle = [0, 1, 2].map(k => piece.reduce((sum, { a }) => sum + points[a][k], 0) / piece.length);
    let lid = [0, 0, 0]; // points out of the far side
    for (const { a, b } of piece) {
      const [p, q] = [a, b].map(id => points[id].map((value, k) => value - middle[k]));
      lid = lid.map((value, k) => value + p[(k + 1) % 3] * q[(k + 2) % 3] - p[(k + 2) % 3] * q[(k + 1) % 3]);
    }
    const size = Math.hypot(...lid);
    lid = lid.map(value => value / size);
    for (const isNear of [true, false]) {
      const centre = next++, own = id => (isNear ? twins.get(id) ?? id : id), normal = lid.map(value => (isNear ? -value : value));
      if (!isNear) scar.push(centre);
      for (const edge of piece) {
        const [a, b] = isNear ? [edge.b, edge.a] : [edge.a, edge.b], half = points[a].map((value, k) => (value + points[b][k]) / 2);
        const place = isNear ? half.map((value, k) => value + LEAP * lid[k]) : colours.find(({ above = -Infinity }) => half[1] > above).at, uv = colourAt(place, isNear);
        const soft = id => { // half the lid's own direction, half that of the surface around it
          const sum = normal.map((value, k) => value + mesh.normals[ids.indexOf(id)][k]), long = Math.hypot(...sum);
          return long > 0.2 ? sum.map(value => value / long) : normal;
        };
        result.push([add(middle, normal, uv, centre), add(points[a], soft(a), uv, own(a)), add(points[b], soft(b), uv, own(b))]);
      }
    }
  }
  // The body is stained dark where the limb pressed against it: plain colour for the faces within `stain` of the seam.
  const seamPoints = [...seam.keys()].map(id => points[id]);
  faces.forEach((face, f) => {
    if (side.has(f) || outside(face)) return;
    const middle = [0, 1, 2].map(k => face.reduce((sum, id) => sum + points[id][k], 0) / 3);
    if (!seamPoints.some(place => distance(place, middle) < stain)) return;
    const uv = colourAt(colours.find(({ above = -Infinity }) => middle[1] > above).at, false);
    result[f] = result[f].map(i => add(positions[i], normals[i], uv, split[i]));
  });
  // In the crease the light directions still belong to the joined surface, and some point into the body. Along the cut
  // they come from the surfaces as they are now.
  const cut = new Set([...scar, ...twins.values()]), sums = new Map();
  split.forEach((id, i) => { if (i >= mesh.positions.length && id >= points.length) cut.add(id); });
  for (const face of result) {
    const [p, q, r] = face.map(i => positions[i]), u = q.map((value, k) => value - p[k]), v = r.map((value, k) => value - p[k]);
    const across = [0, 1, 2].map(k => u[(k + 1) % 3] * v[(k + 2) % 3] - u[(k + 2) % 3] * v[(k + 1) % 3]); // as long as the face is large
    for (const i of face) if (cut.has(split[i])) sums.set(split[i], (sums.get(split[i]) ?? [0, 0, 0]).map((value, k) => value + across[k]));
  }
  split.forEach((id, i) => {
    const sum = sums.get(id), long = sum && Math.hypot(...sum);
    if (long > 1e-12) normals[i] = sum.map(value => value / long);
  });
  return { positions, normals, uvs, faces: result, ids: split, scar, seams: pieces.map(piece => piece.map(({ a }) => points[a])) };
}

// Cuts a limb off where it leaves the body, so that the joints can carry it somewhere else without dragging the body's
// skin along. The cut is the plane through `at` that faces `out`; the limb is what hangs together with `tip` beyond it.
// Faces across the plane go with the limb. The body's hole gets a lid. The limb gets a stub that reaches `into` the body from the middle of the cut, `narrow`
// times as wide, and keeps the two looking joined. Where the sculpture put it, the limb looks as before.
export function detach(mesh, { at, out, tip, into, narrow, colour }) {
  const ids = mesh.ids ?? weld(mesh.positions), points = [];
  ids.forEach((id, i) => { points[id] = mesh.positions[i]; });
  const faces = mesh.faces.map(face => face.map(i => ids[i])), links = neighbours(faces, points.length);
  const long = Math.hypot(...out), axis = out.map(value => value / long);
  const beyond = id => axis.reduce((sum, value, k) => sum + value * (points[id][k] - at[k]), 0) > 0;
  const limb = new Set([nearest(points, tip)]);
  for (const id of limb) for (const other of links[id]) if (beyond(other)) limb.add(other);
  // Faces that cross the plane go with the limb, so that the rim lies flat on the body and leaves no stump there.
  const mine = faces.map(face => face.some(id => limb.has(id))), owner = new Map();
  faces.forEach((face, f) => face.forEach((a, i) => owner.set(`${a}_${face[(i + 1) % 3]}`, f)));
  // The rim: edges of the limb, as corners of the mesh, whose other face stays with the body.
  const rim = [];
  faces.forEach((face, f) => face.forEach((a, i) => {
    const j = (i + 1) % 3, other = owner.get(`${face[j]}_${a}`);
    if (mine[f] && !mine[other]) rim.push([mesh.faces[f][i], mesh.faces[f][j]]);
  }));
  if (!rim.length || rim.length > 64) throw new Error('The cut does not run across the limb alone');

  const positions = [...mesh.positions], normals = [...mesh.normals], uvs = [...mesh.uvs], split = [...ids], result = mesh.faces.map(face => [...face]);
  let next = split.reduce((most, id) => Math.max(most, id), 0) + 1;
  const add = (position, normal, uv, id) => { positions.push(position); normals.push(normal); uvs.push(uv); split.push(id); return positions.length - 1; };
  const centre = [0, 1, 2].map(k => rim.reduce((sum, [a]) => sum + mesh.positions[a][k], 0) / rim.length), plain = mesh.uvs[nearest(mesh.positions, colour)];
  const deep = place => place.map((value, k) => centre[k] + (value - centre[k]) * narrow + into[k]);
  // Corners on the rim move with the limb from now on, so the limb gets its own.
  const copies = new Map(), twins = new Map(), inner = new Map();
  const own = i => {
    if (!twins.has(ids[i])) twins.set(ids[i], next++);
    if (!copies.has(i)) copies.set(i, add(mesh.positions[i], mesh.normals[i], mesh.uvs[i], twins.get(ids[i])));
    return copies.get(i);
  };
  const sunk = i => {
    if (!inner.has(ids[i])) inner.set(ids[i], add(deep(mesh.positions[i]), mesh.normals[i], mesh.uvs[i], next++));
    return inner.get(ids[i]);
  };
  const onRim = new Set(rim.map(([a]) => ids[a]));
  faces.forEach((face, f) => face.forEach((id, k) => { if (mine[f] && onRim.has(id)) result[f][k] = own(mesh.faces[f][k]); }));
  const flush = Math.max(...rim.map(([a]) => axis.reduce((sum, value, k) => sum + value * (mesh.positions[a][k] - centre[k]), 0)));
  const lid = add(centre.map((value, k) => value + axis[k] * flush / 2), axis, plain, next++), end = add(centre.map((value, k) => value + into[k]), axis.map(value => -value), plain, next++);
  for (const [a, b] of rim) {
    result.push([lid, add(mesh.positions[a], axis, plain, ids[a]), add(mesh.positions[b], axis, plain, ids[b])]);
    const [p, q, r, t] = [own(a), own(b), sunk(a), sunk(b)];
    result.push([q, p, r], [q, r, t], [end, t, r]);
  }
  // The light directions on the rim still belong to the joined surface. Those left on the body come from it and the lid.
  const sums = new Map();
  for (const face of result) {
    const [p, q, r] = face.map(i => positions[i]), u = q.map((value, k) => value - p[k]), v = r.map((value, k) => value - p[k]);
    const across = [0, 1, 2].map(k => u[(k + 1) % 3] * v[(k + 2) % 3] - u[(k + 2) % 3] * v[(k + 1) % 3]); // as long as the face is large
    for (const i of face) if (onRim.has(split[i])) sums.set(split[i], (sums.get(split[i]) ?? [0, 0, 0]).map((value, k) => value + across[k]));
  }
  split.forEach((id, i) => {
    const sum = sums.get(id), size = sum && Math.hypot(...sum);
    if (size > 1e-12) normals[i] = sum.map(value => value / size);
  });
  return { ...mesh, positions, normals, uvs, faces: result, ids: split };
}

// Weights per welded vertex: an array with one number per bone.
export function skinWeights(points, faces, { bones, trunk, limbs, smoothing }) {
  const links = neighbours(faces, points.length), index = new Map(bones.map(({ name }, i) => [name, i])), at = name => bones[index.get(name)].at;
  const shares = limbs.map(({ bones: chain, blend, tip, floor, reach, radius }) => {
    const joints = [...chain.map(at), tip], starts = [0], surface = surfaceDistance(points, links, limbSeeds(points, links, tip, floor));
    for (let i = 1; i < joints.length; i += 1) starts.push(starts[i - 1] + distance(joints[i - 1], joints[i]));
    return points.map((point, i) => {
      if (surface[i] >= reach[1]) return null;
      const { at: position, off } = along(point, joints);
      // Near the body, what lies away from the limb's own line belongs to the body.
      const total = (1 - smoothstep(...reach, surface[i])) * (1 - smoothstep(...radius, off) * smoothstep(reach[0] - 0.12, reach[0], surface[i])), parts = [];
      let rest = total;
      for (let k = chain.length - 1; k > 0; k -= 1) {
        const share = smoothstep(starts[k] - blend[k], starts[k] + blend[k], position);
        parts.push([index.get(chain[k]), rest * share]);
        rest *= 1 - share;
      }
      parts.push([index.get(chain[0]), rest]);
      return { total, parts };
    });
  });
  let weights = points.map(([, y], i) => {
    const row = new Float64Array(bones.length), mine = shares.map(share => share[i]).filter(Boolean), total = mine.reduce((sum, share) => sum + share.total, 0);
    let rest = Math.max(0, 1 - total);
    for (let k = trunk.length - 1; k > 0; k -= 1) {
      const share = smoothstep(trunk[k - 1][1], trunk[k][1], y);
      row[index.get(trunk[k][0])] += rest * share;
      rest *= 1 - share;
    }
    row[index.get(trunk[0][0])] += rest;
    for (const { parts } of mine) for (const [bone, share] of parts) row[bone] += share / Math.max(1, total);
    return row;
  });
  // Averaging with the neighbours on the surface removes steps, and cannot leak across a gap.
  for (let pass = 0; pass < smoothing; pass += 1) {
    const before = weights;
    weights = before.map((row, i) => row.map((value, bone) => value * 0.5 + 0.5 * links[i].reduce((sum, j) => sum + before[j][bone], 0) / links[i].length));
  }
  return weights;
}

// Hands most of the scar's weight to a helper bone, which can draw it into the body once the limb has moved away.
export function tuck(weights, scar, bone, share = 0.6) {
  for (const id of scar) weights[id] = weights[id].map((value, i) => value * (1 - share) + (i === bone ? share : 0));
}

// The four strongest bones as whole numbers that add up to `whole` exactly.
export function strongest(row, whole = 65535) {
  const top = [...row].map((value, bone) => [value, bone]).sort((a, b) => b[0] - a[0]).slice(0, 4);
  const total = top.reduce((sum, [value]) => sum + value, 0), values = top.map(([value]) => Math.round(value / total * whole));
  values[0] += whole - values.reduce((sum, value) => sum + value, 0);
  return { bones: top.map(([, bone], i) => (values[i] ? bone : 0)), values };
}
