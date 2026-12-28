import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

// Drawing helpers shared by the stages; +z faces the camera.

export function mesh(geometry, material, [x, y, z], parent, scale = null) {
  const item = new THREE.Mesh(geometry, material);
  item.position.set(x, y, z);
  if (scale) item.scale.set(...scale);
  parent.add(item);
  return item;
}
export const paint = (color, roughness = 0.8) => new THREE.MeshStandardMaterial({ color, roughness });

// A far picture painted on a canvas, 90 x 15 units with its bottom edge at the ground.
export function backdrop(draw, z, parent, transparent = false) {
  const canvas = document.createElement('canvas');
  canvas.width = 2048;
  canvas.height = 342;
  draw(canvas.getContext('2d'), canvas.width, canvas.height);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return mesh(new THREE.PlaneGeometry(90, 15), new THREE.MeshBasicMaterial({ map, transparent, depthWrite: !transparent, fog: false }), [0, 7.5, z], parent);
}
export function sky(stops) {
  return (context, width, height) => {
    const gradient = context.createLinearGradient(0, 0, 0, height);
    stops.forEach(([at, color]) => gradient.addColorStop(at, color));
    context.fillStyle = gradient;
    context.fillRect(0, 0, width, height);
  };
}
// A cumulus cloud in flat tones: the same puffs drawn again, smaller and nearer the light, for each lighter tone.
export function cloud(context, x, base, size, tones) {
  const puffs = [[-1.5, 0.2, 0.42], [-0.95, 0.45, 0.6], [-0.3, 0.85, 0.75], [0.35, 1.15, 0.62], [0.75, 0.6, 0.7], [1.35, 0.3, 0.5], [0, 0.35, 0.8]];
  context.save();
  context.beginPath();
  context.rect(x - size * 3, 0, size * 6, base);
  context.clip();
  tones.forEach((tone, layer) => {
    context.fillStyle = tone;
    context.beginPath();
    for (const [dx, dy, radius] of puffs) {
      const cx = x + (dx - layer * 0.07) * size, cy = base - (dy + layer * 0.11) * size, r = radius * size * (1 - layer * 0.13);
      context.moveTo(cx + r, cy);
      context.arc(cx, cy, r, 0, Math.PI * 2);
    }
    context.fill();
  });
  context.restore();
}

export function release(object) {
  object.traverse(node => {
    node.geometry?.dispose();
    for (const material of [node.material].flat().filter(Boolean)) {
      for (const value of Object.values(material)) if (value?.isTexture) value.dispose();
      material.dispose();
    }
  });
}

// Plain studio light; returns a function that frees it.
export function studioLight(renderer, scene) {
  const pmrem = new THREE.PMREMGenerator(renderer), room = new RoomEnvironment();
  const environment = pmrem.fromScene(room, 0.04);
  room.dispose();
  pmrem.dispose();
  scene.environment = environment.texture;
  scene.environmentIntensity = 0.55;
  scene.add(new THREE.HemisphereLight(0xffffff, 0x94a3b8, 1));
  const sun = new THREE.DirectionalLight(0xffffff, 1.8);
  sun.position.set(2, 5, 4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.radius = 6;
  sun.shadow.normalBias = 0.03;
  Object.assign(sun.shadow.camera, { left: -3, right: 3, top: 4, bottom: -3, near: 0.5, far: 14 });
  scene.add(sun);
  const rim = new THREE.DirectionalLight(0xa5c8ff, 1.6); // a cool edge light lifts the character off the background
  rim.position.set(-3, 3, -4);
  scene.add(rim);
  return () => { sun.dispose(); environment.dispose(); };
}
