import * as THREE from 'three';
import { release } from './common.js';
import { townActor } from './townActor.js';
import { PICTURES, SUN_FROM, daylight, painted, placeCamera, randomiser } from './townShared.js';
import tall1 from '../../assets/town/tall.webp';
import tall2 from '../../assets/town/tall@2x.webp';
import wide1 from '../../assets/town/wide.webp';
import wide2 from '../../assets/town/wide@2x.webp';
import panorama1 from '../../assets/town/panorama.webp';
import panorama2 from '../../assets/town/panorama@2x.webp';

// A small shopping lane on a late morning. The street never changes, so it is a picture rendered ahead of time (see
// scripts/town/); only the character, its shadow and a few drifting details are drawn each frame.

// He walks in on a visit's first look at the town. Coming back within five minutes finds him already standing there.
const AGAIN_AFTER = 5 * 60 * 1000;
let lastArrival = -Infinity;

const { smoothstep } = THREE.MathUtils;
const FILES = { tall: [tall1, tall2], wide: [wide1, wide2], panorama: [panorama1, panorama2] };
const SHADE = '#4a3f66';
const WAITING = ['#829fa9', '#9ba4a2', '#958f87', '#937b6d', '#d0b39b', '#e3c5aa'];

// The picture fills the canvas, cropped to its shape. Its colours are final, so it skips tone mapping.
const PICTURE_VERTEX = /* glsl */`
uniform vec2 view; varying vec2 vUv;
void main() { vUv = (uv - 0.5) * view + 0.5; gl_Position = vec4(position.xy, 1.0, 1.0); }`;
const PICTURE_FRAGMENT = /* glsl */`
uniform sampler2D map; varying vec2 vUv;
void main() {
  gl_FragColor = vec4(texture2D(map, vUv).rgb, 1.0);
  #include <colorspace_fragment>
}`;

const blob = (inner = 0) => painted(128, 128, (context, size) => {
  const fade = context.createRadialGradient(size / 2, size / 2, size / 2 * inner, size / 2, size / 2, size / 2);
  for (let i = 0; i <= 8; i += 1) fade.addColorStop(i / 8, `rgba(255,255,255,${(1 - i / 8) ** 2 * (1 + i / 4)})`);
  context.fillStyle = fade;
  context.fillRect(0, 0, size, size);
});
// Draws many faint shifted copies, as a wide lens would.
function defocus(width, height, radius, draw) {
  const sharp = document.createElement('canvas');
  Object.assign(sharp, { width, height });
  draw(sharp.getContext('2d'), width, height);
  return painted(width, height, context => {
    context.globalCompositeOperation = 'lighter';
    context.globalAlpha = 1 / 40;
    for (let i = 0; i < 40; i += 1) { const r = Math.sqrt((i + 0.5) / 40) * radius; context.drawImage(sharp, Math.cos(i * 2.4) * r, Math.sin(i * 2.4) * r); }
  });
}
// A twig with leaves that hangs into the picture from the upper left corner.
const twig = () => defocus(384, 384, 9, (context, size) => {
  const random = randomiser(4);
  const spray = (x, y, angle, length) => {
    context.strokeStyle = '#4a5a3c';
    context.lineWidth = 5;
    context.beginPath();
    context.moveTo(x, y);
    context.lineTo(x + Math.cos(angle) * length, y + Math.sin(angle) * length);
    context.stroke();
    for (let i = 0; i < 15; i += 1) {
      const t = (i + 1) / 15, side = i % 2 ? 1 : -1;
      context.save();
      context.translate(x + Math.cos(angle) * length * t, y + Math.sin(angle) * length * t);
      context.rotate(angle + side * random(0.5, 1.1));
      const long = size * 0.19 * (1.1 - t * 0.45), wide = long * 0.27;
      const fill = context.createLinearGradient(0, -wide, 0, wide);
      fill.addColorStop(0, side > 0 ? '#2f8450' : '#93c94f');
      fill.addColorStop(1, side > 0 ? '#1f6446' : '#459a48');
      context.fillStyle = fill;
      context.beginPath();
      context.moveTo(0, 0);
      context.bezierCurveTo(long * 0.3, -wide * 1.3, long * 0.75, -wide, long, 0);
      context.bezierCurveTo(long * 0.75, wide, long * 0.3, wide * 1.3, 0, 0);
      context.fill();
      context.restore();
    }
  };
  spray(0, size * 0.1, 0.12, size * 0.72);
  spray(0, size * 0.06, 0.62, size * 0.62);
  spray(size * 0.04, 0, 1.2, size * 0.5);
});
const dapple = () => defocus(256, 256, 10, (context, size) => {
  const random = randomiser(9);
  context.fillStyle = '#ffffff';
  for (let i = 0; i < 46; i += 1) {
    const reach = Math.sqrt(random()) * size * 0.34, angle = random(0, 6.3);
    context.save();
    context.translate(size / 2 + Math.cos(angle) * reach, size / 2 + Math.sin(angle) * reach);
    context.rotate(random(0, 3));
    context.beginPath();
    context.ellipse(0, 0, size * 0.07, size * 0.03, 0, 0, Math.PI * 2);
    context.fill();
    context.restore();
  }
});

// Drawn over the picture: shadows on the paving, leaves, petals and dust.
function liveLayers(scene) {
  const group = new THREE.Group();
  scene.add(group);
  const card = (geometry, options, position, parent = group) => {
    const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, ...options }));
    mesh.position.set(...position);
    parent.add(mesh);
    return mesh;
  };
  const floor = (width, depth) => new THREE.PlaneGeometry(width, depth).rotateX(-Math.PI / 2);
  const shadow = new THREE.Mesh(floor(16, 5.5), new THREE.ShadowMaterial({ color: SHADE, opacity: 0.45 }));
  shadow.position.set(0, 0.004, -0.6);
  shadow.receiveShadow = true;
  group.add(shadow);
  // Contact shadows: a dark one under each sole and a faint one under the body.
  const soft = blob(), dark = blob(0.5);
  const under = card(floor(1.35, 0.85), { map: soft, color: '#3b3550', opacity: 0 }, [0, 0.007, 0]);
  const soles = [0.008, 0.009].map(y => card(floor(0.54, 0.74).translate(0, 0, 0.03), { map: dark, color: '#3b3550', opacity: 0 }, [0, y, 0]));
  const puffs = Array.from({ length: 6 }, () => card(new THREE.PlaneGeometry(1, 1), { map: soft, color: '#fff4e6', opacity: 0 }, [0, 0, 0]));
  const shade = card(floor(2.6, 1.6), { map: dapple(), color: SHADE, opacity: 0.2 }, [-1.75, 0.006, 0.75]);

  const corner = new THREE.Group(); // swings around the picture's upper left corner
  group.add(corner);
  const leaves = card(new THREE.PlaneGeometry(0.95, 0.95).translate(0.475, -0.475, 0), { map: twig(), toneMapped: false }, [0, 0, 0], corner);
  leaves.renderOrder = 5;

  const petalShape = new THREE.CircleGeometry(0.035, 8).scale(1, 0.65, 1);
  const petals = ['#f58fa6', '#ffd9d2', '#f58fa6'].map((color, i) => card(petalShape, { color, side: THREE.DoubleSide }, [-1.3 - i * 0.2, -5, -1.4 - i * 0.3]));
  const random = randomiser(3);
  const dust = Array.from({ length: 9 }, () => {
    const mote = card(new THREE.PlaneGeometry(1, 1), { map: soft, color: '#fff6df', opacity: 0 }, [0, 0, 0]);
    mote.scale.setScalar(random(0.02, 0.045));
    return Object.assign(mote, { home: { x: random(0.95, 1.7) * (random() > 0.5 ? 1 : -1), y: random(0.3, 1.5), z: random(-1.2, 0.6), phase: random(0, 6.3) } });
  });

  return {
    group,
    frame(camera) { // the corner of the view at the leaves' distance
      const point = new THREE.Vector3(-1, 1, 0.5).unproject(camera).sub(camera.position);
      corner.position.copy(camera.position).addScaledVector(point, (1.8 - camera.position.z) / point.z);
      corner.position.x -= 0.03;
      corner.position.y += 0.05;
      corner.scale.setScalar(THREE.MathUtils.clamp(camera.aspect / 1.59, 0.78, 1) * 0.62);
    },
    animate(time, actor) { // `actor` tells where the character's soles and body are; null until he is there
      corner.rotation.z = Math.sin(time * 1.15) * 0.018 + Math.sin(time * 0.71 + 1) * 0.012;
      shade.position.x = -1.75 + Math.sin(time * 0.9) * 0.05;
      under.visible = Boolean(actor);
      for (const mesh of [...soles, ...puffs]) mesh.visible = Boolean(actor);
      if (actor) {
        under.position.set(actor.x, under.position.y, actor.z);
        under.material.opacity = 0.32 * (1 - 0.6 * smoothstep(actor.up, 0, 0.4));
        actor.feet.forEach(({ x, z, up, yaw }, i) => {
          soles[i].position.set(x, soles[i].position.y, z);
          soles[i].rotation.y = THREE.MathUtils.degToRad(yaw);
          soles[i].scale.setScalar(1 + 1.2 * up);
          soles[i].material.opacity = 0.75 * (1 - smoothstep(up, 0, 0.12));
        });
        puffs.forEach((puff, i) => {
          const dust = actor.puffs[i], age = dust ? (actor.clock - dust.born) / 0.4 : 1;
          puff.visible = age < 1;
          if (!puff.visible) return;
          const away = 0.2 + 0.12 * Math.sqrt(age);
          puff.position.set(dust.x + Math.cos(dust.angle) * away * 1.4, 0.05 + 0.06 * age, dust.z + Math.sin(dust.angle) * away);
          puff.scale.setScalar(0.14 + 0.2 * Math.sqrt(age));
          puff.material.opacity = 0.7 * (1 - age);
        });
      }
      petals.forEach((petal, i) => {
        const t = ((time + i * 4.1) % 12.3) / 7; // falls for 7 s, then rests out of sight
        petal.visible = t < 1;
        petal.position.set(-1.25 - i * 0.18 + Math.sin(t * 9 + i) * 0.14 + t * 0.3, 2.5 - t * 2.5, -1.4 - i * 0.3);
        petal.rotation.set(t * 11 + i, t * 7, t * 5);
        petal.material.opacity = Math.min(1, t * 6, (1 - t) * 8);
      });
      for (const mote of dust) {
        const { x, y, z, phase } = mote.home, t = (time * 0.045 + phase) % 1;
        mote.position.set(x + Math.sin(time * 0.3 + phase) * 0.08, y + t * 0.7, z);
        mote.material.opacity = Math.sin(t * Math.PI) * 0.35;
      }
    },
  };
}

// The model has one texture and one roughness. Read from the texture's colour what each part is made of: glossy
// skin, brushed grey metal, dark rubber, or matt blue cloth. Only the shading changes, never the colours.
function dressMaterial(material) {
  material.roughness = 1;
  material.envMapIntensity = 0.9;
  material.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <roughnessmap_fragment>', /* glsl */`
      float high = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)), low = min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b));
      float colourful = (high - low) / max(high, 0.001);
      float cloth = smoothstep(0.02, 0.12, diffuseColor.b - diffuseColor.r);
      float grey = (1.0 - smoothstep(0.1, 0.3, colourful)) * smoothstep(0.04, 0.12, high);
      float roughnessFactor = mix(0.46, 0.27, grey);
      roughnessFactor = mix(roughnessFactor, 0.88, cloth);
    `);
  };
  material.needsUpdate = true;
}

export function townStage({ renderer, scene, camera }) {
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1;
  placeCamera(camera);

  // The same sun as in the picture. The softer light around it only matters to the character.
  scene.add(new THREE.HemisphereLight('#a9d0f4', '#f0c49a', 0.75));
  const sun = new THREE.DirectionalLight('#ffe8c2', 2.9);
  const light = (x, z) => { // follows him, so that his shadow is complete wherever he is
    sun.position.copy(SUN_FROM).multiplyScalar(9).add(new THREE.Vector3(x, 0, z));
    sun.target.position.set(0.4 + x, 0.8, -0.4 + z);
  };
  light(0, 0);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.radius = 4;
  sun.shadow.normalBias = 0.02;
  Object.assign(sun.shadow.camera, { left: -2.4, right: 2.4, top: 2.6, bottom: -2.4, near: 1, far: 16 });
  const rim = new THREE.DirectionalLight('#fff1dc', 1.8);
  rim.position.set(3.2, 3.6, -4.5);
  scene.add(sun, sun.target, rim);
  let environment = null;
  const layers = liveLayers(scene);

  // Until the picture arrives: its average colours from top to bottom.
  const waiting = painted(2, 128, (context, width, height) => {
    const fill = context.createLinearGradient(0, 0, 0, height);
    WAITING.forEach((color, i) => fill.addColorStop(i / (WAITING.length - 1), color));
    context.fillStyle = fill;
    context.fillRect(0, 0, width, height);
  });
  const uniforms = { map: { value: waiting }, view: { value: new THREE.Vector2(1, 1) } };
  const picture = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms, vertexShader: PICTURE_VERTEX, fragmentShader: PICTURE_FRAGMENT, depthTest: false, depthWrite: false, toneMapped: false }));
  picture.frustumCulled = false;
  picture.renderOrder = -1;
  scene.add(picture);

  // He waits out of sight until the street is there to walk into and enough of the card can be seen.
  let actor = null, last = null, seen = typeof IntersectionObserver === 'undefined', waited = 0, joys = 0;
  const watcher = seen ? null : new IntersectionObserver(entries => { seen = entries.at(-1).intersectionRatio >= 0.4; }, { threshold: [0, 0.4, 0.8] });
  watcher?.observe(renderer.domElement);

  let shownAspect = 0, wanted = '', stopped = false;
  const draw = () => renderer.render(scene, camera);
  const crop = () => {
    const change = shownAspect ? camera.aspect / shownAspect : 1;
    uniforms.view.value.set(Math.min(1, change), Math.min(1, 1 / change));
  };
  // Loads the picture for the current shape; the one on screen stays until the new one is decoded.
  const load = async () => {
    const { name, aspect } = PICTURES.find(option => camera.aspect <= option.aspect + 0.08) ?? PICTURES.at(-1);
    const url = FILES[name][renderer.getPixelRatio() > 1.2 ? 1 : 0];
    if (url === wanted) return;
    wanted = url;
    const image = new Image();
    image.fetchPriority = 'high';
    image.src = url;
    try { await image.decode(); } catch { if (wanted === url) wanted = ''; return; } // the next resize tries again
    if (stopped || wanted !== url) return;
    const map = new THREE.Texture(image);
    Object.assign(map, { colorSpace: THREE.SRGBColorSpace, generateMipmaps: false, minFilter: THREE.LinearFilter, needsUpdate: true });
    uniforms.map.value.dispose();
    uniforms.map.value = map;
    shownAspect = aspect;
    crop();
    if (still) draw(); // nothing else redraws a still picture
  };

  return {
    resize() {
      layers.frame(camera);
      crop();
      load();
    },
    adopt(shown, isModel) {
      actor = townActor(shown);
      environment = daylight(renderer); // made only now, so it does not hold up the picture
      scene.environment = environment.texture;
      scene.environmentIntensity = 0.5;
      if (isModel) shown.traverse(node => { if (node.isMesh) for (const material of [node.material].flat()) if (material.isMeshStandardMaterial) dressMaterial(material); });
    },
    pose(shown, { time, cheers }) {
      if (still) { if (!actor.state.started) actor.rest(); return; }
      const delta = Math.min(0.05, Math.max(0, time - (last ?? time))); // a pause never skips part of the walk
      last = time;
      if (cheers > joys) { joys = cheers; actor.celebrate(); }
      if (actor.state.started) actor.play(delta);
      else {
        waited += delta;
        if (seen && (shownAspect || waited > 1.2)) {
          if (performance.now() - lastArrival > AGAIN_AFTER) actor.arrive(camera.aspect); else actor.greet();
          lastArrival = performance.now();
        }
      }
      shown.visible = actor.state.started;
      light(actor.state.x - actor.home, actor.state.z);
    },
    update(time) { layers.animate(time, actor?.state.started ? actor.state : null); },
    draw,
    dispose() {
      stopped = true;
      watcher?.disconnect();
      uniforms.map.value.dispose();
      picture.geometry.dispose();
      picture.material.dispose();
      release(layers.group);
      sun.dispose();
      environment?.dispose();
    },
  };
}
