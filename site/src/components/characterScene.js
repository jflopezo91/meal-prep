import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const HEIGHT = 2.4;
const CHEER_MS = 1800;
const SAIL_ANGLE = 0.75;

function part(geometry, color, [x, y, z], parent, scale = null) {
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color, roughness: 0.55 }));
  mesh.position.set(x, y, z);
  if (scale) mesh.scale.set(...scale);
  parent.add(mesh);
  return mesh;
}
const ball = radius => new THREE.SphereGeometry(radius, 32, 24);

// Copito: a frost creature shaped like an ice pop, with a coral scarf, mittens and a tuft of ice crystals.
function copito() {
  const root = new THREE.Group();
  const SKIN = 0x8cc4ff, CORAL = 0xff6f61, NAVY = 0x27346b;
  const outline = new THREE.SplineCurve([[0, 0.12], [0.5, 0.15], [0.76, 0.4], [0.81, 0.8], [0.77, 1.4], [0.72, 2], [0.54, 2.42], [0.28, 2.61], [0, 2.67]].map(([x, y]) => new THREE.Vector2(x, y)));
  part(new THREE.LatheGeometry(outline.getPoints(48).map(point => point.setX(Math.max(point.x, 0))), 64), SKIN, [0, 0, 0], root);

  const eyes = [-1, 1].map(side => {
    const eye = new THREE.Group();
    eye.position.set(side * 0.25, 2.02, 0.62);
    eye.rotation.y = side * 0.3;
    root.add(eye);
    part(ball(0.17), 0x1b2145, [0, 0, 0], eye, [0.85, 1.15, 0.5]).material.roughness = 0.12;
    part(ball(0.055), 0xffffff, [0.045, 0.08, 0.075], eye, [1, 1, 0.5]);
    part(ball(0.028), 0xffffff, [-0.05, -0.07, 0.078], eye, [1, 1, 0.5]);
    part(ball(0.12), 0xffa9b8, [side * 0.2, -0.25, 0.07], eye, [1, 0.6, 0.45]);
    return eye;
  });
  part(new THREE.TorusGeometry(0.13, 0.03, 12, 32, Math.PI), 0x1b2145, [0, 1.9, 0.76], root).rotation.set(-0.1, 0, Math.PI);

  part(new THREE.TorusGeometry(0.74, 0.13, 20, 64), CORAL, [0, 1.44, 0], root, [1, 1, 1.25]).rotation.x = Math.PI / 2;
  const tail = part(new THREE.CapsuleGeometry(0.15, 0.4, 8, 20), CORAL, [0.34, 1.14, 0.8], root, [1, 1, 0.45]);
  tail.rotation.set(-0.05, 0.35, 0.15);
  part(ball(0.17), 0xffd9d2, [0.34, 1.42, 0.79], root, [1, 0.9, 0.6]);

  const arms = [-1, 1].map(side => {
    const arm = new THREE.Group();
    arm.position.set(side * 0.74, 1.2, 0.08);
    root.add(arm);
    part(new THREE.CapsuleGeometry(0.13, 0.28, 8, 20), SKIN, [0, -0.2, 0], arm);
    part(ball(0.21), CORAL, [0, -0.48, 0], arm, [0.9, 1.05, 0.9]);
    part(ball(0.09), CORAL, [-side * 0.17, -0.4, 0.08], arm);
    return arm;
  });
  for (const side of [-1, 1]) part(ball(0.3), NAVY, [side * 0.36, 0.13, 0.16], root, [0.95, 0.6, 1.3]);

  const tuft = new THREE.Group();
  tuft.position.set(0, 2.58, 0);
  root.add(tuft);
  for (const [x, y, tilt, size] of [[0, 0.22, 0, 1], [-0.2, 0.12, 0.5, 0.72], [0.2, 0.12, -0.5, 0.72]]) {
    const crystal = part(new THREE.OctahedronGeometry(0.17), 0x67e8f9, [x, y, 0], tuft, [size * 0.8, size * 2, size * 0.8]);
    crystal.rotation.z = tilt;
    Object.assign(crystal.material, { flatShading: true, roughness: 0.1, transparent: true, opacity: 0.88 });
  }

  // `cheer` runs from 1 to 0 after a chore is marked done.
  root.userData.animate = (time, cheer) => {
    const blink = time % 3.7 < 0.14 ? 0.1 : 1;
    for (const eye of eyes) eye.scale.y = blink;
    const wave = Math.max(0, Math.sin(time * 0.7)); // waves for a few seconds, then rests
    arms[0].rotation.z = -0.35 - Math.sin(time * 2) * 0.08 - cheer * 2.1;
    arms[1].rotation.z = 0.35 + Math.min(1, wave * 3) * 1.9 + wave * Math.sin(time * 9) * 0.28 + cheer * (1 - Math.min(1, wave * 3)) * 2.1;
    tuft.rotation.z = Math.sin(time * 2.4) * 0.07;
    tail.rotation.z = 0.15 + Math.sin(time * 2) * 0.08;
    const squash = Math.sin(time * 4) * 0.012;
    root.scale.set(1 - squash, 1 + squash, 1 - squash);
  };
  root.userData.animate(1.2, 0);
  return root;
}

// Pomo: a round violet owl with leaf-shaped ears.
function pomo() {
  const root = new THREE.Group();
  part(ball(1), 0x7c3aed, [0, 1.1, 0], root, [1, 1.05, 0.9]);
  part(ball(0.7), 0xddd6fe, [0, 0.9, 0.42], root, [0.95, 1, 0.75]);
  for (const side of [-1, 1]) {
    part(ball(0.27), 0xffffff, [side * 0.32, 1.55, 0.7], root, [1, 1, 0.6]);
    part(ball(0.13), 0x1e1b4b, [side * 0.3, 1.55, 0.86], root, [1, 1, 0.5]);
    part(ball(0.35), 0x5b21b6, [side * 0.98, 1, 0], root, [0.4, 1.4, 0.9]).rotation.z = side * 0.25;
    part(ball(0.3), 0x34d399, [side * 0.55, 2.15, 0], root, [0.45, 1.2, 0.35]).rotation.z = -side * 0.5;
    part(ball(0.2), 0xf59e0b, [side * 0.35, 0.08, 0.35], root, [1, 0.5, 1.4]);
  }
  part(new THREE.ConeGeometry(0.13, 0.3, 16), 0xf59e0b, [0, 1.32, 0.95], root).rotation.x = Math.PI / 2;
  return root;
}
const STAND_INS = { copito, pomo };

// Any model, whatever its size or origin, stands centred on the floor at the same height.
function fit(object) {
  const box = new THREE.Box3().setFromObject(object);
  const size = box.getSize(new THREE.Vector3()), centre = box.getCenter(new THREE.Vector3());
  const scale = HEIGHT / Math.max(size.x * 0.85, size.y, size.z * 0.85, 0.001);
  object.position.sub(new THREE.Vector3(centre.x, box.min.y, centre.z));
  object.traverse(node => {
    if (!node.isMesh) return;
    node.castShadow = true;
    node.receiveShadow = true;
    for (const material of [node.material].flat()) if (material.map) material.map.anisotropy = 8; // keeps textures sharp at an angle
  });
  const holder = new THREE.Group();
  holder.add(object);
  holder.scale.setScalar(scale);
  return holder;
}

function release(object) {
  object.traverse(node => {
    node.geometry?.dispose();
    for (const material of [node.material].flat().filter(Boolean)) {
      for (const value of Object.values(material)) if (value?.isTexture) value.dispose();
      material.dispose();
    }
  });
}

async function loadModel(url) {
  const response = await fetch(url);
  const data = response.ok ? await response.arrayBuffer() : null;
  // Servers may answer a missing file with the app's page, so check for a real GLB ("glTF" first).
  if (!data || data.byteLength < 12 || new TextDecoder().decode(data.slice(0, 4)) !== 'glTF') return null;
  return new GLTFLoader().parseAsync(data, '');
}

// Who made a model, from the details Sketchfab writes into its files; null when the file does not say.
function creditOf(model) {
  const { title, author, license, source } = model.asset?.extras ?? {};
  if (![title, author, license].every(value => typeof value === 'string' && value)) return null;
  const name = value => value.replace(/\s*\(https?:.*\)$/, '');
  return { title, author: name(author), license: name(license), source: typeof source === 'string' && source.startsWith('https://sketchfab.com/') ? source : null };
}

// Draws a character in `container`; returns { stop, cheer }. With `sails`, a model file floats on water, seen
// from the side, instead of hopping. onCredit receives the model file's credit, if it has one. Throws when WebGL is unavailable.
export function mountCharacter(container, character, { sails = false, onCredit } = {}) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.shadowMap.enabled = true;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  // Out of the layout: a canvas in the flow would keep its box from shrinking (e.g. when a phone rotates back).
  Object.assign(renderer.domElement.style, { position: 'absolute', inset: '0' });
  container.append(renderer.domElement);
  const scene = new THREE.Scene();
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
  const floor = new THREE.Mesh(new THREE.CircleGeometry(6, 48), new THREE.ShadowMaterial({ opacity: 0.22 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 50);
  camera.position.set(0, 1.7, 6);
  camera.lookAt(0, 1.2, 0);

  let shown = fit(STAND_INS[character]());
  let mixer = null, sea = null, stopped = false, cheerUntil = 0;
  scene.add(shown);
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const draw = () => renderer.render(scene, camera);
  const resize = () => {
    const { clientWidth: width, clientHeight: height } = container;
    if (!width || !height) return;
    renderer.setSize(width, height);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    draw();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(container);
  let last = performance.now();
  if (!still) {
    renderer.setAnimationLoop(() => {
      const now = performance.now(), time = now / 1000;
      mixer?.update((now - last) / 1000);
      last = now;
      const spin = Math.max(0, Math.min(1, (cheerUntil - now) / CHEER_MS));
      shown.rotation.y = Math.sin(time * 0.8) * 0.35 - spin * spin * Math.PI * 2; // one full turn that slows down
      const cheer = Math.max(0, Math.min(1, (cheerUntil - now) / 500)); // full, then eases out
      shown.children[0].userData.animate?.(time, cheer);
      if (sea) {
        shown.rotation.y += SAIL_ANGLE;
        shown.rotation.x = Math.sin(time * 1.1) * 0.05;
        shown.rotation.z = Math.sin(time * 0.9) * 0.06 + cheer * Math.sin(time * 7) * 0.08;
        shown.position.y = -0.12 + Math.sin(time * 1.4) * 0.05 + cheer * 0.12;
        draw();
        return;
      }
      shown.position.y = (mixer ? 0 : Math.abs(Math.sin(time * 2)) * 0.05) + cheer * Math.abs(Math.sin(time * 8)) * 0.3;
      draw();
    });
  }
  loadModel(`${import.meta.env.BASE_URL}characters/${character}.glb`).then(model => {
    if (!model) return;
    if (stopped) { release(model.scene); return; }
    scene.remove(shown);
    release(shown);
    shown = fit(model.scene);
    scene.add(shown);
    onCredit?.(creditOf(model));
    if (sails) {
      sea = part(new THREE.CylinderGeometry(1.42, 1.3, 0.22, 64), 0x38bdf8, [0, 0.1, 0], scene);
      Object.assign(sea.material, { transparent: true, opacity: 0.75, roughness: 0.15 });
      sea.receiveShadow = true;
      shown.rotation.y = SAIL_ANGLE;
    }
    if (model.animations.length && !still) { mixer = new THREE.AnimationMixer(model.scene); mixer.clipAction(model.animations[0]).play(); }
    draw();
  }).catch(() => {}); // the stand-in stays

  const stop = () => {
    stopped = true;
    observer.disconnect();
    renderer.setAnimationLoop(null);
    release(shown);
    release(floor);
    if (sea) release(sea);
    sun.dispose();
    environment.dispose();
    renderer.dispose();
    renderer.domElement.remove();
  };
  return { stop, cheer: () => { cheerUntil = performance.now() + CHEER_MS; } };
}
