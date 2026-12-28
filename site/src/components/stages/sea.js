import * as THREE from 'three';
import { mesh, release, studioLight } from './common.js';
import { canvas, paintClaws, paintClouds, paintLand, paintPaper } from './seaPaint.js';
import { print } from './seaShip.js';
import {
  CLAW_FRAGMENT, CLAW_VERTEX, PETAL_FRAGMENT, PETAL_VERTEX, SKY_FRAGMENT, SKY_VERTEX, SWELL_FRAGMENT, SWELL_VERTEX, WATER_FRAGMENT, WATER_VERTEX,
} from './seaShaders.js';

// A morning voyage as a colour woodblock print: wiped sky, one curling cloud, rows of swell, claw foam and petals.

const SEA_LEVEL = 0.2;
const DRAUGHT = 0.3; // how deep the hull sits
const SAIL_ANGLE = 0.75;
const EYE = new THREE.Vector3(0, 0.75, 6.2);
const START = 6; // seconds into the motion at time 0, the only moment seen with reduced motion

function print2d(element, { repeat = false, clear = false } = {}) {
  const texture = new THREE.CanvasTexture(element);
  texture.premultiplyAlpha = clear;
  texture.anisotropy = 2;
  if (repeat) texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  return texture; // no colour space: the shaders work in sRGB
}

// A flat card drawn once per entry of its attributes.
function cards(attributes, count) {
  const plane = new THREE.PlaneGeometry(1, 1), geometry = new THREE.InstancedBufferGeometry();
  geometry.index = plane.index;
  geometry.attributes = { ...plane.attributes };
  for (const [name, size, values] of attributes) geometry.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(values), size));
  geometry.instanceCount = count;
  return geometry;
}

function sea() {
  const group = new THREE.Group();
  const textures = {
    clouds: print2d(canvas(1536, 576, 2048, paintClouds), { clear: true }),
    land: print2d(canvas(2048, 256, 1024, paintLand)),
    paper: print2d(canvas(256, 256, 256, paintPaper), { repeat: true }),
    claws: print2d(canvas(768, 192, 768, paintClaws), { clear: true }),
  };
  const shared = {
    time: { value: START }, heading: { value: SAIL_ANGLE }, eye: { value: EYE.z }, afloat: { value: 0 }, aspect: { value: 1 },
    level: { value: SEA_LEVEL }, sway: { value: new THREE.Vector3() }, grit: { value: 1 }, ...Object.fromEntries(Object.entries(textures).map(([name, value]) => [name, { value }])),
  };
  const ink = (vertexShader, fragmentShader, options) => new THREE.ShaderMaterial({ uniforms: shared, vertexShader, fragmentShader, ...options });

  mesh(new THREE.PlaneGeometry(48, 18), ink(SKY_VERTEX, SKY_FRAGMENT, { depthTest: false, depthWrite: false }), [0, EYE.y + 9, -40], group).renderOrder = -10;
  mesh(new THREE.PlaneGeometry(700, 306), ink(WATER_VERTEX, WATER_FRAGMENT), [0, SEA_LEVEL, -147], group).rotation.x = -Math.PI / 2;
  const swell = mesh(new THREE.PlaneGeometry(7, 0.6), ink(SWELL_VERTEX, SWELL_FRAGMENT, { transparent: true, depthTest: false, depthWrite: false }), [0, 0, 2.4], group);
  swell.renderOrder = 2; // over the water plane, although its body reaches below it

  // Foot of each splash in the ship's coordinates (bow at +z), then width, height, phase, fixed to the world.
  // The long bow splash is mirrored: painted to the right, it sweeps aft.
  const splashes = mesh(cards([
    ['place', 3, [-0.5, -0.02, 1.06, 0.34, -0.02, 1.08, -0.95, 0.3, 2.39]],
    ['look', 4, [-0.78, 0.3, 0, 0, 0.3, 0.16, 2.1, 0, 0.34, 0.24, 1, 1]],
    ['crop', 2, [0, 2 / 3, 2 / 3, 1 / 3, 2 / 3, 1 / 3]],
  ], 3), ink(CLAW_VERTEX, CLAW_FRAGMENT, { transparent: true, premultipliedAlpha: true, depthWrite: false, side: THREE.DoubleSide }), [0, 0, 0], group);
  splashes.renderOrder = 1;
  splashes.visible = false;

  // Start of the path, height, depth, size. Only the first two pass in front of the ship.
  const petals = mesh(cards([['seed', 4, [
    0.12, 1.05, 2.4, 0.026, 0.62, 0.7, 1.9, 0.019, 0.33, 0.95, -2.4, 0.016, 0.49, 1.25, -2.8, 0.019, 0.80, 0.85, -2.2, 0.017, 0.94, 1.3, -2.6, 0.02, 0.22, 0.6, -2.5, 0.015,
  ]]], 7), ink(PETAL_VERTEX, PETAL_FRAGMENT, { transparent: true, depthWrite: false, side: THREE.DoubleSide }), [0, 0, 0], group);
  petals.renderOrder = 3;
  for (const item of [splashes, petals]) item.frustumCulled = false; // placed by their shaders

  return { group, shared, swell, splashes, petals, free: () => { release(group); for (const texture of Object.values(textures)) texture.dispose(); } };
}

// Warm sun from the upper right, cool light from sky and water, a peach edge from behind.
function morningLight(scene) {
  const sun = new THREE.DirectionalLight('#ffebc8', 2.75);
  sun.position.set(3.5, 4.5, 3.5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.radius = 1.5;
  sun.shadow.normalBias = 0.03;
  Object.assign(sun.shadow.camera, { left: -2, right: 2, top: 2.6, bottom: -2, near: 0.5, far: 12 });
  const rim = new THREE.DirectionalLight('#ffc9b0', 0.9);
  rim.position.set(-3.5, 3, -4);
  scene.add(sun, rim, new THREE.HemisphereLight('#a9c4ff', '#4fb0cc', 1.6));
  return () => sun.dispose();
}

export function seaStage({ renderer, scene, camera }) {
  const place = sea(), pixel = { value: new THREE.Vector2() };
  let stopLight = () => {};
  scene.add(place.group);
  camera.position.copy(EYE);
  camera.far = 400;
  camera.lookAt(0, 1.18, 0);
  return {
    resize(width, height) {
      pixel.value.set(2 / width, 2 / height);
      place.shared.aspect.value = width / height;
      place.shared.grit.value = renderer.getPixelRatio() < 1.5 ? 0.55 : 1; // coarse pixels make the paper grain look like noise
      place.petals.geometry.instanceCount = width / height > 1.2 ? 7 : 5;
    },
    // A model gets printed light and an outline; the stand-in keeps the plain studio light it was made for.
    adopt(shown, isModel) {
      stopLight = isModel ? morningLight(scene) : studioLight(renderer, scene);
      if (isModel) print(shown, pixel);
      place.splashes.visible = isModel;
      place.shared.afloat.value = isModel ? 1 : 0;
    },
    // A model file sails, seen from the side; the stand-in turns and hops.
    pose(shown, { time, cheer, spin, isModel }) {
      if (!isModel) {
        shown.rotation.y = Math.sin(time * 0.8) * 0.35 - spin * spin * Math.PI * 2;
        shown.position.y = Math.abs(Math.sin(time * 2)) * 0.05 + cheer * Math.abs(Math.sin(time * 8)) * 0.3;
        return;
      }
      shown.rotation.set(Math.sin(time * 1.1) * 0.05, SAIL_ANGLE + Math.sin(time * 0.52) * 0.12 - spin * spin * Math.PI * 2, Math.sin(time * 0.9) * 0.06 + cheer * Math.sin(time * 7) * 0.08);
      shown.position.y = SEA_LEVEL - DRAUGHT + Math.sin(time * 1.4) * 0.05 + cheer * 0.12;
    },
    update(time, shown) {
      const now = time + START;
      place.shared.time.value = now;
      place.shared.heading.value = shown?.rotation.y ?? SAIL_ANGLE;
      const sway = place.shared.sway.value;
      sway.set(Math.sin(now * 0.7) * 0.15, Math.sin(now * 1.26) * 0.03, 0);
      place.swell.position.set(sway.x, SEA_LEVEL + sway.y, 2.4);
    },
    draw() { renderer.render(scene, camera); },
    dispose() { place.free(); stopLight(); },
  };
}
