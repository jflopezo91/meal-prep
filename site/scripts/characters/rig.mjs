// Gives a sculpted character joints: node scripts/characters/rig.mjs input.glb output.glb [config.json]
// The shape at rest, the texture and the colours stay as they are. The config lists the joints (in the model's own
// units), how far along the surface each limb reaches, places where the sculpture is stuck together, and limbs to take
// out of their sockets so that they can be moved.
import fs from 'node:fs';
import { readAccessor, readGlb, writeGlb } from './glb.mjs';
import { detach, separate, skinWeights, strongest, tuck, weld } from './skin.mjs';

const pack = (rows, bytes, write) => {
  const width = rows[0].length, data = Buffer.alloc(rows.length * width * bytes);
  rows.forEach((row, i) => row.forEach((value, j) => data[write](value, (i * width + j) * bytes)));
  return data;
};

export function rig(file, config) {
  const model = readGlb(file), { gltf } = model;
  if (gltf.skins?.length) throw new Error('This model already has joints');
  if (gltf.meshes.length !== 1 || gltf.meshes[0].primitives.length !== 1) throw new Error('Expected one mesh with one material');
  const primitive = gltf.meshes[0].primitives[0], flat = readAccessor(model, primitive.indices).flat();
  let mesh = { faces: Array.from({ length: flat.length / 3 }, (_, i) => flat.slice(i * 3, i * 3 + 3)) };
  for (const [key, name] of [['positions', 'POSITION'], ['normals', 'NORMAL'], ['uvs', 'TEXCOORD_0']]) mesh[key] = readAccessor(model, primitive.attributes[name]);
  if (config.cuts?.length > 1) throw new Error('Only one cut is supported');
  if (config.cuts?.length) mesh = separate(mesh, config.cuts[0]);
  for (const socket of config.sockets ?? []) mesh = detach(mesh, socket);

  const ids = mesh.ids ?? weld(mesh.positions), points = [];
  ids.forEach((id, i) => { points[id] = mesh.positions[i]; });
  const rows = skinWeights(points, mesh.faces.map(face => face.map(i => ids[i])), config);
  const { bones } = config;
  if (config.tuck) tuck(rows, mesh.scar, bones.findIndex(({ name }) => name === config.tuck));
  const weights = rows.map(row => strongest(row));

  const parentOf = bones.map(({ parent }) => bones.findIndex(({ name }) => name === parent));
  const views = [], accessors = [];
  const store = (data, target) => views.push({ data, ...(target && { target }) }) - 1;
  const accessor = (rows, bytes, write, componentType, type, target, extra) => accessors.push({ bufferView: store(pack(rows, bytes, write), target), componentType, count: type === 'SCALAR' ? rows.length * 3 : rows.length, type, ...extra }) - 1;
  const bounds = pick => [0, 1, 2].map(k => mesh.positions.reduce((best, position) => pick(best, position[k]), mesh.positions[0][k]));
  const indices = mesh.positions.length < 65536 ? accessor(mesh.faces, 2, 'writeUInt16LE', 5123, 'SCALAR', 34963) : accessor(mesh.faces, 4, 'writeUInt32LE', 5125, 'SCALAR', 34963);
  const attributes = {
    POSITION: accessor(mesh.positions, 4, 'writeFloatLE', 5126, 'VEC3', 34962, { min: bounds(Math.min), max: bounds(Math.max) }),
    NORMAL: accessor(mesh.normals, 4, 'writeFloatLE', 5126, 'VEC3', 34962),
    TEXCOORD_0: accessor(mesh.uvs, 4, 'writeFloatLE', 5126, 'VEC2', 34962),
    JOINTS_0: accessor(ids.map(id => weights[id].bones), 1, 'writeUInt8', 5121, 'VEC4', 34962),
    WEIGHTS_0: accessor(ids.map(id => weights[id].values), 2, 'writeUInt16LE', 5123, 'VEC4', 34962, { normalized: true }),
  };
  const inverseBindMatrices = accessor(bones.map(({ at: [x, y, z] }) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -x, -y, -z, 1]), 4, 'writeFloatLE', 5126, 'MAT4');
  const images = gltf.images.map(image => ({ ...image, bufferView: store(model.views[image.bufferView]) }));
  const nodes = [{ name: 'body', mesh: 0, skin: 0 }, ...bones.map(({ name, at }, i) => {
    const children = parentOf.flatMap((parent, child) => (parent === i ? [child + 1] : []));
    const translation = at.map((value, k) => value - (parentOf[i] < 0 ? 0 : bones[parentOf[i]].at[k]));
    return { name, translation, ...(children.length && { children }) };
  })];
  const output = {
    ...gltf, accessors, images, nodes,
    asset: { version: '2.0', generator: 'rig.mjs' },
    scenes: [{ nodes: [0, 1] }],
    skins: [{ joints: bones.map((_, i) => i + 1), skeleton: 1, inverseBindMatrices }],
    meshes: [{ primitives: [{ ...primitive, indices, attributes }] }],
  };
  return { file: writeGlb(output, views), seams: mesh.seams ?? [], vertices: mesh.positions.length, triangles: mesh.faces.length };
}

if (process.argv[1] && import.meta.filename === fs.realpathSync(process.argv[1])) {
  const [, , input, output, settings = new URL('./copito.rig.json', import.meta.url)] = process.argv;
  if (!output) { console.error('Usage: node rig.mjs input.glb output.glb [config.json]'); process.exit(1); }
  const result = rig(fs.readFileSync(input), JSON.parse(fs.readFileSync(settings)));
  fs.writeFileSync(output, result.file);
  console.log(`${output}: ${result.file.length} bytes, ${result.vertices} vertices, ${result.triangles} triangles, seams opened: ${result.seams.map(seam => `${seam.length} edges near ${seam[0].map(value => value.toFixed(2))}`).join('; ') || 'none'}`);
}
