import * as THREE from 'three';
import { release } from './common.js';

// What the town stage and the tool that renders its pictures (scripts/town/) have to agree on.

export const SUN_FROM = new THREE.Vector3(-4.2, 6, 4.2).normalize();
// The rendered pictures. `slide` moves the two shops apart so that both can be seen in every shape of card.
export const PICTURES = [
  { name: 'tall', aspect: 0.9375, height: 256, slide: 0 },
  { name: 'wide', aspect: 1.8, height: 224, slide: 1 },
  { name: 'panorama', aspect: 2.56, height: 224, slide: 1.4 },
];
export function placeCamera(camera) {
  camera.position.set(0, 1.7, 6);
  camera.lookAt(0, 1.2, 0);
  camera.updateMatrixWorld(); // read before the first render would do it
}

export function randomiser(seed) {
  let state = seed;
  return (low = 0, high = 1) => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return low + (((t ^ (t >>> 14)) >>> 0) / 4294967296) * (high - low);
  };
}
export function painted(width, height, draw) {
  const canvas = document.createElement('canvas');
  Object.assign(canvas, { width, height });
  draw(canvas.getContext('2d'), width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

// Soft daylight with two bright panels, so goggles and eyes get clean highlights.
export function daylight(renderer) {
  const scene = new THREE.Scene();
  const panel = (geometry, color, strength, position) => {
    const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(strength), side: THREE.DoubleSide }));
    mesh.position.set(...position);
    mesh.lookAt(0, 0, 0);
    scene.add(mesh);
  };
  const dome = new THREE.SphereGeometry(10, 32, 16), colors = [];
  const top = new THREE.Color('#6fb4ec'), low = new THREE.Color('#e9efe6'), floor = new THREE.Color('#c9a88c'), mixed = new THREE.Color();
  for (let i = 0; i < dome.attributes.position.count; i += 1) {
    const height = dome.attributes.position.getY(i) / 10;
    if (height < -0.05) mixed.copy(floor); else mixed.lerpColors(low, top, Math.min(1, Math.max(0, height) * 1.5));
    colors.push(mixed.r, mixed.g, mixed.b);
  }
  dome.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  scene.add(new THREE.Mesh(dome, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
  panel(new THREE.PlaneGeometry(5, 4), '#fff6e6', 9, [-5, 5.5, 5]);
  panel(new THREE.PlaneGeometry(1, 6), '#fff1dc', 5, [7, 2.5, 2]);
  const pmrem = new THREE.PMREMGenerator(renderer), target = pmrem.fromScene(scene, 0.02);
  pmrem.dispose();
  release(scene);
  return target;
}
