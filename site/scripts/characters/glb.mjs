// Reads and writes binary glTF files with a single buffer.
const COMPONENTS = { 5121: [1, 'readUInt8'], 5123: [2, 'readUInt16LE'], 5125: [4, 'readUInt32LE'], 5126: [4, 'readFloatLE'] };
const WIDTH = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

export function readGlb(file) {
  if (file.toString('latin1', 0, 4) !== 'glTF') throw new Error('Not a GLB file');
  const length = file.readUInt32LE(12);
  const gltf = JSON.parse(file.subarray(20, 20 + length)), binary = file.subarray(28 + length);
  const views = gltf.bufferViews.map(({ byteOffset = 0, byteLength }) => binary.subarray(byteOffset, byteOffset + byteLength));
  return { gltf, views };
}
export function readAccessor({ gltf, views }, index) {
  const { bufferView, byteOffset = 0, componentType, type, count } = gltf.accessors[index];
  const [bytes, read] = COMPONENTS[componentType], width = WIDTH[type];
  const stride = gltf.bufferViews[bufferView].byteStride ?? bytes * width;
  return Array.from({ length: count }, (_, i) => Array.from({ length: width }, (__, j) => views[bufferView][read](byteOffset + i * stride + j * bytes)));
}
export function writeGlb(gltf, views) {
  let offset = 0;
  const chunks = [];
  const bufferViews = views.map(({ data, ...rest }) => {
    const view = { buffer: 0, byteOffset: offset, byteLength: data.length, ...rest }, padding = Buffer.alloc((4 - data.length % 4) % 4);
    chunks.push(data, padding);
    offset += data.length + padding.length;
    return view;
  });
  const text = Buffer.from(JSON.stringify({ ...gltf, bufferViews, buffers: [{ byteLength: offset }] }));
  const json = Buffer.concat([text, Buffer.alloc((4 - text.length % 4) % 4, 32)]), header = Buffer.alloc(20), binaryHeader = Buffer.alloc(8);
  header.write('glTF', 0);
  [2, 28 + json.length + offset, json.length].forEach((value, i) => header.writeUInt32LE(value, 4 + i * 4));
  header.write('JSON', 16);
  binaryHeader.writeUInt32LE(offset, 0);
  binaryHeader.write('BIN\0', 4);
  return Buffer.concat([header, json, binaryHeader, ...chunks]);
}
