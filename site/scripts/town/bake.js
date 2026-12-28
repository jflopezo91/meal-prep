import * as THREE from 'three';
import { PICTURES, SUN_FROM, daylight, placeCamera } from '../../src/components/stages/townShared.js';
import { buildSet } from './set.js';

// Renders the street for each card shape and posts the pictures to render.mjs. Every picture is the average of many
// renders, each with the lens, the sun and the sky light moved a little: that gives soft shadows, occlusion and depth
// of field.

const query = new URLSearchParams(window.location.search);
const SAMPLES = Number(query.get('samples')) || 96; // must share no factor with 7 and 11
const FOCUS = 6; // distance from the camera to the character
const APERTURE = 0.05;
const SUN_SPREAD = 0.028; // radians
const MAX_BYTES = 118000;

const GOLDEN = Math.PI * (3 - Math.sqrt(5));
// Point `index` of SAMPLES spread evenly over a disc; `step` shuffles the order.
function disc(index, step) {
  const i = (index * step) % SAMPLES, radius = Math.sqrt((i + 0.5) / SAMPLES);
  return [Math.cos(i * GOLDEN) * radius, Math.sin(i * GOLDEN) * radius];
}

const VERTEX = /* glsl */`
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const ADD = /* glsl */`
uniform sampler2D map; uniform float weight; varying vec2 vUv;
void main() { gl_FragColor = vec4(clamp(texture2D(map, vUv).rgb, 0.0, 16.0) * weight, 1.0); }`;
// Glow around the brightest parts, slightly darker corners, and the tone mapping the character gets too.
const FINISH = /* glsl */`
uniform sampler2D map; uniform vec2 reach; varying vec2 vUv;
void main() {
  vec3 color = texture2D(map, vUv).rgb, glow = vec3(0.0);
  for (int i = 0; i < 64; i++) {
    float angle = float(i) * 2.39996, radius = sqrt((float(i) + 0.5) / 64.0);
    glow += max(texture2D(map, vUv + vec2(cos(angle), sin(angle)) * radius * reach).rgb - 0.8, 0.0);
  }
  color += glow / 64.0 * 0.3;
  vec2 edge = (vUv - 0.5) * 2.0;
  color *= 1.0 - 0.1 * smoothstep(0.9, 2.0, dot(edge, edge));
  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
const flat = (fragmentShader, uniforms, options = {}) => new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader, uniforms, depthTest: false, depthWrite: false, ...options });

const renderer = new THREE.WebGLRenderer({ preserveDrawingBuffer: true });
renderer.shadowMap.enabled = true;
renderer.toneMapping = THREE.NeutralToneMapping;
document.body.append(renderer.domElement);
const environment = daylight(renderer);
const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
quad.frustumCulled = false;

async function bake({ aspect, slide }, width, height) {
  renderer.setSize(width, height);
  const camera = new THREE.PerspectiveCamera(32, aspect, 0.1, 50);
  placeCamera(camera);
  const lens = camera.clone();
  const target = depthBuffer => new THREE.WebGLRenderTarget(width, height, { type: THREE.HalfFloatType, depthBuffer });
  const single = target(true), sum = target(false);
  const add = flat(ADD, { map: { value: single.texture }, weight: { value: 1 / SAMPLES } }, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });
  const finish = flat(FINISH, { map: { value: sum.texture }, reach: { value: new THREE.Vector2(0.05 / aspect, 0.05) } });
  const { scene, sun, sky, skyColor, dispose } = buildSet(slide, environment.texture);

  const aim = (light, direction) => light.position.copy(direction).multiplyScalar(24).add(light.target.position);
  const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0), up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
  const sideways = new THREE.Vector3().crossVectors(SUN_FROM, new THREE.Vector3(0, 1, 0)).normalize(), upwards = new THREE.Vector3().crossVectors(sideways, SUN_FROM);
  const direction = new THREE.Vector3();
  renderer.setRenderTarget(sum);
  renderer.clear();
  for (let i = 0; i < SAMPLES; i += 1) {
    const [lx, ly] = disc(i, 1).map(value => value * APERTURE);
    const [sx, sy] = disc(i, 7).map(value => value * SUN_SPREAD);
    lens.position.copy(camera.position).addScaledVector(right, lx).addScaledVector(up, ly);
    // Moving the lens while skewing the projection keeps everything at the focus distance still.
    const projection = lens.projectionMatrix.copy(camera.projectionMatrix).elements;
    projection[8] = -projection[0] * lx / FOCUS + (((i * 0.7548776662) % 1) * 2 - 1) / width; // plus antialiasing jitter
    projection[9] = -projection[5] * ly / FOCUS + (((i * 0.5698402910) % 1) * 2 - 1) / height;
    lens.projectionMatrixInverse.copy(lens.projectionMatrix).invert();
    aim(sun, direction.copy(SUN_FROM).addScaledVector(sideways, sx).addScaledVector(upwards, sy).normalize());
    // One light per sample from somewhere in the sky, evenly over the hemisphere: together they are the soft sky light.
    const j = (i * 11) % SAMPLES, y = (j + 0.5) / SAMPLES, across = Math.sqrt(1 - y * y);
    aim(sky, direction.set(Math.cos(j * GOLDEN) * across, y, Math.sin(j * GOLDEN) * across));
    sky.color.copy(skyColor(y));
    renderer.setRenderTarget(single);
    renderer.render(scene, lens);
    renderer.autoClear = false;
    quad.material = add;
    renderer.setRenderTarget(sum);
    renderer.render(quad, camera);
    renderer.autoClear = true;
    if (i % 4 === 3) await new Promise(requestAnimationFrame);
  }
  renderer.setRenderTarget(null);
  quad.material = finish;
  renderer.render(quad, camera);
  for (const item of [single, sum, add, finish, { dispose }]) item.dispose();
}

async function save(name, width, height) {
  const canvas = document.createElement('canvas');
  Object.assign(canvas, { width, height });
  const context = canvas.getContext('2d');
  context.imageSmoothingQuality = 'high';
  context.drawImage(renderer.domElement, 0, 0, width, height);
  let blob = null;
  for (let quality = 0.95; quality > 0.5 && (!blob || blob.size > MAX_BYTES); quality -= 0.03) blob = await new Promise(done => { canvas.toBlob(done, 'image/webp', quality); });
  await fetch(`/save/${name}`, { method: 'POST', body: blob });
}

const only = query.get('only');
for (const spec of PICTURES.filter(({ name }) => !only || only === name)) {
  const width = Math.round(spec.aspect * spec.height);
  document.title = `Rendering ${spec.name}`;
  await bake(spec, width * 2, spec.height * 2);
  await save(`${spec.name}@2x.webp`, width * 2, spec.height * 2);
  await save(`${spec.name}.webp`, width, spec.height);
}
await fetch('/save/done', { method: 'POST' });
document.title = 'Done';
