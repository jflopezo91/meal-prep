import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const HEIGHT = 2.4;

function part(geometry, color, [x, y, z], parent, scale = null) {
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color, roughness: 0.55 }));
  mesh.position.set(x, y, z);
  if (scale) mesh.scale.set(...scale);
  parent.add(mesh);
  return mesh;
}
const ball = radius => new THREE.SphereGeometry(radius, 32, 24);

// Tuerca: a teal box robot with a screen for a face and a bolt on its antenna.
function tuerca() {
  const root = new THREE.Group();
  part(new THREE.BoxGeometry(1.1, 0.8, 0.8), 0x0f766e, [0, 0.75, 0], root);
  part(new THREE.BoxGeometry(1.5, 1, 1), 0x2dd4bf, [0, 1.75, 0], root);
  part(new THREE.BoxGeometry(1.2, 0.7, 0.06), 0x134e4a, [0, 1.75, 0.51], root);
  for (const side of [-1, 1]) {
    part(new THREE.BoxGeometry(0.16, 0.26, 0.05), 0xccfbf1, [side * 0.28, 1.8, 0.56], root);
    part(new THREE.CylinderGeometry(0.1, 0.1, 0.7, 16), 0x5eead4, [side * 0.7, 0.75, 0], root);
    part(new THREE.BoxGeometry(0.35, 0.35, 0.55), 0x115e59, [side * 0.3, 0.18, 0.08], root);
  }
  part(new THREE.CylinderGeometry(0.04, 0.04, 0.35, 12), 0x115e59, [0, 2.4, 0], root);
  part(new THREE.CylinderGeometry(0.16, 0.16, 0.12, 6), 0xfb7185, [0, 2.6, 0], root);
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
const STAND_INS = { tuerca, pomo };

// Any model, whatever its size or origin, stands centred on the floor at the same height.
function fit(object) {
  const box = new THREE.Box3().setFromObject(object);
  const size = box.getSize(new THREE.Vector3()), centre = box.getCenter(new THREE.Vector3());
  const scale = HEIGHT / Math.max(size.x, size.y, size.z, 0.001);
  object.position.sub(new THREE.Vector3(centre.x, box.min.y, centre.z));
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

// Draws a character in `container`; returns a function that removes it. Throws when WebGL is unavailable.
export function mountCharacter(container, character) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  // Out of the layout: a canvas in the flow would keep its box from shrinking (e.g. when a phone rotates back).
  Object.assign(renderer.domElement.style, { position: 'absolute', inset: '0' });
  container.append(renderer.domElement);
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x94a3b8, 2.4));
  const sun = new THREE.DirectionalLight(0xffffff, 2.2);
  sun.position.set(2, 4, 5);
  scene.add(sun);
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 50);
  camera.position.set(0, 1.7, 5.6);
  camera.lookAt(0, 1.2, 0);

  let shown = fit(STAND_INS[character]());
  let mixer = null, stopped = false;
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
      shown.rotation.y = Math.sin(time * 0.8) * 0.5;
      shown.position.y = mixer ? 0 : Math.abs(Math.sin(time * 2)) * 0.06;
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
    if (model.animations.length && !still) { mixer = new THREE.AnimationMixer(model.scene); mixer.clipAction(model.animations[0]).play(); }
    draw();
  }).catch(() => {}); // the stand-in stays

  return () => {
    stopped = true;
    observer.disconnect();
    renderer.setAnimationLoop(null);
    release(shown);
    renderer.dispose();
    renderer.domElement.remove();
  };
}
