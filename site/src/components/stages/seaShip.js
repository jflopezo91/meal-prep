import * as THREE from 'three';
import { INK_FRAGMENT, INK_VERTEX } from './seaShaders.js';

// Three flat steps of light instead of a smooth falloff. Written into the shader: a gradient texture would be shared by all
// materials, and then freed once per material.
const STEPS = `
  vec3 getGradientIrradiance(vec3 normal, vec3 lightDirection) {
    float lit = dot(normal, lightDirection), edge = max(fwidth(lit), 0.01);
    return vec3(0.20 + 0.30 * smoothstep(-edge, edge, lit - 0.02) + 0.5 * smoothstep(-edge, edge, lit - 0.34));
  }`;
const KEPT = ['map', 'normalMap', 'emissiveMap', 'alphaMap'];

function printed(original) {
  const material = new THREE.MeshToonMaterial({
    color: original.color, transparent: original.transparent, opacity: original.opacity, alphaTest: original.alphaTest,
    side: original.side, vertexColors: original.vertexColors, emissive: original.emissive, emissiveIntensity: original.emissiveIntensity ?? 1,
  });
  for (const name of KEPT) if (original[name]) material[name] = original[name];
  material.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <gradientmap_pars_fragment>', STEPS)
      // The photographic textures are dim: their white is a mid grey. Stretch them to the full range, keeping the hue.
      .replace('#include <map_fragment>', `#include <map_fragment>
        float peak = max(max(diffuseColor.r, diffuseColor.g), max(diffuseColor.b, 0.001));
        diffuseColor.rgb *= smoothstep(-0.025, 0.27, peak) / peak;
        diffuseColor.rgb = max(mix(vec3(dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722))), diffuseColor.rgb, 1.12), 0.0);
        diffuseColor.rgb += vec3(0.030, 0.040, 0.072) * (1.0 - smoothstep(0.0, 0.15, peak)); // black prints as deep slate, so dark parts keep their detail`);
  };
  material.customProgramCacheKey = () => 'sea-print';
  for (const value of Object.values(original)) if (value?.isTexture && !KEPT.some(name => material[name] === value)) value.dispose();
  original.dispose();
  return material;
}

// All still parts of the model as one geometry in the coordinates of `root`, with a direction to push each corner outwards.
function silhouette(root, parts) {
  const total = parts.reduce((sum, part) => sum + (part.geometry.index ?? part.geometry.attributes.position).count, 0);
  const position = new Float32Array(total * 3), outward = new Float32Array(total * 3), index = new Uint32Array(total);
  const corners = new Map(), edges = new Map(), point = new THREE.Vector3(), matrix = new THREE.Matrix4(), toRoot = root.matrixWorld.clone().invert();
  const box = new THREE.Box3().setFromObject(root).applyMatrix4(toRoot), size = box.getSize(new THREE.Vector3()), grid = 8191 / Math.max(size.x, size.y, size.z);
  let vertices = 0, filled = 0;
  // Corners in the same place are joined, whatever part or face they belong to.
  const join = () => {
    const key = Math.round((point.x - box.min.x) * grid) + 8192 * (Math.round((point.y - box.min.y) * grid) + 8192 * Math.round((point.z - box.min.z) * grid));
    let found = corners.get(key);
    if (found === undefined) { found = vertices++; corners.set(key, found); point.toArray(position, found * 3); }
    return found;
  };
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), normal = new THREE.Vector3();
  const at = (target, id) => target.fromArray(position, id * 3);
  const push = (id, vector) => { for (let axis = 0; axis < 3; axis++) outward[id * 3 + axis] += vector.getComponent(axis); };
  for (const { geometry, matrixWorld } of parts) {
    const source = geometry.attributes.position, count = (geometry.index ?? source).count;
    matrix.multiplyMatrices(toRoot, matrixWorld);
    for (let corner = 0; corner + 2 < count; corner += 3) {
      const ids = [0, 1, 2].map(offset => {
        point.fromBufferAttribute(source, geometry.index ? geometry.index.getX(corner + offset) : corner + offset).applyMatrix4(matrix);
        return join();
      });
      if (ids[0] === ids[1] || ids[1] === ids[2] || ids[0] === ids[2]) continue;
      ids.forEach(id => { index[filled++] = id; });
      normal.crossVectors(at(b, ids[1]).sub(at(a, ids[0])), at(c, ids[2]).sub(a));
      if (normal.length()) normal.normalize();
      for (const id of ids) push(id, normal);
      ids.forEach((id, side) => {
        const other = ids[(side + 1) % 3], key = Math.min(id, other) * 1048576 + Math.max(id, other);
        edges.set(key, edges.has(key) ? null : [id, other, ids[(side + 2) % 3]]);
      });
    }
  }
  // Sails and flags are single sheets: at their free edges the line has to go sideways, away from the sheet.
  for (const edge of edges.values()) {
    if (!edge) continue;
    const [from, to, third] = edge;
    at(a, from); at(b, to).sub(a).normalize(); at(c, third).sub(a);
    c.addScaledVector(b, -c.dot(b)).normalize().multiplyScalar(-3);
    push(from, c);
    push(to, c);
  }
  const result = new THREE.BufferGeometry();
  result.setAttribute('position', new THREE.BufferAttribute(position.slice(0, vertices * 3), 3));
  result.setAttribute('outward', new THREE.BufferAttribute(outward.slice(0, vertices * 3), 3));
  result.setIndex(new THREE.BufferAttribute(index.slice(0, filled), 1));
  return result;
}

// Gives a model flat printed light and a brush outline. All that is added belongs to the model and is freed with it.
export function print(shown, pixel) {
  const materials = new Map(), parts = [];
  shown.updateMatrixWorld(true);
  shown.traverse(node => {
    if (!node.isMesh) return;
    const swap = original => {
      if (!materials.has(original)) materials.set(original, original.isMeshStandardMaterial ? printed(original) : original);
      return materials.get(original);
    };
    node.material = Array.isArray(node.material) ? node.material.map(swap) : swap(node.material);
    if (!node.isSkinnedMesh && !node.isInstancedMesh && !node.morphTargetInfluences) parts.push(node);
  });
  if (!parts.length) return;
  const line = (geometry, thin, thick, push) => new THREE.Mesh(geometry, new THREE.ShaderMaterial({
    uniforms: { pixel, range: { value: new THREE.Vector2(thin, thick) }, push: { value: push } }, vertexShader: INK_VERTEX, fragmentShader: INK_FRAGMENT, side: THREE.DoubleSide,
  }));
  // A fine line wherever the ship steps back a little, and a bold one, lying far behind, that only shows round the outside.
  const ink = line(silhouette(shown, parts), 0.2, 0.5, 0.05), contour = line(new THREE.BufferGeometry(), 0.7, 1.5, 0.7);
  for (const [name, attribute] of Object.entries(ink.geometry.attributes)) contour.geometry.setAttribute(name, attribute);
  contour.geometry.setIndex(ink.geometry.index);
  // One mesh casts the shadow of the whole ship, instead of one draw call per part.
  for (const part of parts) part.castShadow = false;
  ink.castShadow = true;
  shown.add(ink, contour);
}
