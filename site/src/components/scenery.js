import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

// Backdrops for the chore characters. Each returns { group, animate(time, heading) }; +z faces the camera.
export const SEA_LEVEL = 0.2;

function mesh(geometry, material, [x, y, z], parent, scale = null) {
  const item = new THREE.Mesh(geometry, material);
  item.position.set(x, y, z);
  if (scale) item.scale.set(...scale);
  parent.add(item);
  return item;
}
const paint = (color, roughness = 0.8) => new THREE.MeshStandardMaterial({ color, roughness });

// A far picture painted on a canvas, 90 x 15 units with its bottom edge at the ground.
function backdrop(draw, z, parent, transparent = false) {
  const canvas = document.createElement('canvas');
  canvas.width = 2048;
  canvas.height = 342;
  draw(canvas.getContext('2d'), canvas.width, canvas.height);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return mesh(new THREE.PlaneGeometry(90, 15), new THREE.MeshBasicMaterial({ map, transparent, depthWrite: !transparent, fog: false }), [0, 7.5, z], parent);
}
function sky(stops) {
  return (context, width, height) => {
    const gradient = context.createLinearGradient(0, 0, 0, height);
    stops.forEach(([at, color]) => gradient.addColorStop(at, color));
    context.fillStyle = gradient;
    context.fillRect(0, 0, width, height);
  };
}
// A cumulus cloud in flat tones: the same puffs drawn again, smaller and nearer the light, for each lighter tone.
function cloud(context, x, base, size, tones) {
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

const WATER_VERTEX = `
  varying vec3 vWorld;
  void main() { vec4 world = modelMatrix * vec4(position, 1.0); vWorld = world.xyz; gl_Position = projectionMatrix * viewMatrix * world; }`;
// Flat bands of blue, thin foam lines, and a foam ring that follows the hull.
const WATER_FRAGMENT = `
  uniform float time; uniform float heading;
  uniform vec3 deep; uniform vec3 mid; uniform vec3 light; uniform vec3 haze;
  varying vec3 vWorld;
  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  void main() {
    vec2 p = vWorld.xz;
    float away = length(p - vec2(0.0, 6.0));
    float swell = noise(p * vec2(0.7, 1.6) + vec2(time * 0.25, time * 0.4)) * 0.65 + noise(p * vec2(1.7, 3.6) - vec2(time * 0.3, 0.0)) * 0.35;
    vec3 color = mix(deep, mid, smoothstep(0.42, 0.45, swell));
    color = mix(color, light, smoothstep(0.64, 0.67, swell));
    float line = abs(noise(p * vec2(1.1, 2.6) + vec2(-time * 0.2, time * 0.3)) - 0.5);
    color = mix(color, vec3(1.0), (1.0 - smoothstep(0.012, 0.022, line)) * step(0.5, swell) * (1.0 - smoothstep(7.0, 16.0, away)));
    float c = cos(heading), s = sin(heading);
    vec2 hull = vec2(p.x * c - p.y * s, p.x * s + p.y * c) / vec2(0.72, 1.4);
    float ring = length(hull) + (noise(p * 5.0 + time * 0.8) - 0.5) * 0.28;
    color = mix(color, vec3(1.0), smoothstep(0.7, 0.74, ring) * (1.0 - smoothstep(1.05, 1.09, ring)));
    float ripple = smoothstep(1.24, 1.27, ring) * (1.0 - smoothstep(1.33, 1.36, ring));
    color = mix(color, vec3(1.0), ripple * 0.7);
    gl_FragColor = vec4(mix(color, haze, smoothstep(12.0, 44.0, away)), 1.0);
    #include <colorspace_fragment>
  }`;

function sea() {
  const group = new THREE.Group();
  backdrop(sky([[0, '#1668d8'], [0.45, '#3f9cf0'], [0.8, '#9fdcff'], [1, '#d9f5ff']]), -40, group);
  const clouds = backdrop((context, width, height) => {
    const tones = ['#a9cdf0', '#dcecfb', '#ffffff'];
    for (const [x, base, size] of [[0.3, 0.93, 34], [0.42, 0.96, 62], [0.6, 0.95, 78], [0.7, 0.96, 40], [0.12, 0.95, 60], [0.88, 0.95, 66], [0.5, 0.42, 14], [0.36, 0.36, 18], [0.66, 0.3, 16]]) cloud(context, x * width, base * height, size, tones);
  }, -39, group, true);
  const uniforms = {
    time: { value: 0 }, heading: { value: 0 },
    deep: { value: new THREE.Color('#0b6fc4') }, mid: { value: new THREE.Color('#1c93dd') }, light: { value: new THREE.Color('#5cc8f2') }, haze: { value: new THREE.Color('#a4dcf7') },
  };
  mesh(new THREE.PlaneGeometry(110, 46), new THREE.ShaderMaterial({ uniforms, vertexShader: WATER_VERTEX, fragmentShader: WATER_FRAGMENT }), [0, SEA_LEVEL, -16.5], group).rotation.x = -Math.PI / 2;
  for (const [x, z, width, height, color] of [[-7.5, -27, 3.4, 2.1, '#4fae7b'], [-10, -29, 3, 1.4, '#6cc391'], [9, -33, 4.2, 1.8, '#7cc7b4']]) {
    mesh(new THREE.SphereGeometry(1, 20, 12), paint(color), [x, 0, z], group, [width, height, 1.5]);
    mesh(new THREE.SphereGeometry(1, 20, 8), paint('#f7e3b0'), [x, 0.05, z + 0.5], group, [width * 1.15, 0.45, 1.6]);
  }
  return { group, animate: (time, heading) => { uniforms.time.value = time; uniforms.heading.value = heading; clouds.position.x = Math.sin(time * 0.03) * 3; } };
}

function house(parent, { x, z, width, height, wall, roof, door }) {
  const home = new THREE.Group();
  home.position.set(x, 0, z);
  parent.add(home);
  mesh(new RoundedBoxGeometry(width, height, 1.6, 4, 0.12), paint(wall), [0, height / 2, 0], home);
  // A four-sided cone turned by 45 degrees is a pyramid roof; it overhangs the walls a little.
  const top = mesh(new THREE.ConeGeometry(0.78, 1, 4), paint(roof), [0, height + 0.4, 0], home, [width * 1.02, 0.95, 1.75]);
  top.geometry.rotateY(Math.PI / 4);
  mesh(new RoundedBoxGeometry(0.22, 0.6, 0.22, 2, 0.04), paint('#b9705a'), [width * 0.27, height + 0.6, 0.1], home);
  const white = paint('#fffaf0'), glass = paint('#8fd3f0', 0.2);
  const pane = (px, py) => {
    mesh(new RoundedBoxGeometry(0.46, 0.54, 0.1, 3, 0.05), white, [px, py, 0.81], home);
    mesh(new RoundedBoxGeometry(0.34, 0.42, 0.1, 3, 0.05), glass, [px, py, 0.84], home);
  };
  for (let y = 1.55; y < height - 0.3; y += 0.85) for (const side of [-1, 1]) pane(side * width * 0.24, y);
  pane(width * 0.24, 0.72);
  mesh(new RoundedBoxGeometry(0.46, 0.95, 0.1, 3, 0.05), paint(door), [-width * 0.24, 0.48, 0.82], home);
  mesh(new RoundedBoxGeometry(0.72, 0.1, 0.36, 2, 0.04), paint(door), [-width * 0.24, 1.08, 0.95], home);
}

function town() {
  const group = new THREE.Group();
  backdrop((context, width, height) => {
    sky([[0, '#5bb8f5'], [0.6, '#a9e0fb'], [1, '#fff1d6']])(context, width, height);
    for (const [x, base, size] of [[0.41, 0.5, 26], [0.58, 0.4, 32], [0.5, 0.26, 18], [0.2, 0.45, 34], [0.8, 0.5, 30]]) cloud(context, x * width, base * height, size, ['#dcecf8', '#ffffff']);
    // Far roofs, already faded into the sky.
    context.fillStyle = '#b5cfe6';
    for (let i = 0, x = 0; x < width; i += 1) { const w = 34 + (i * 37) % 30, h = 70 + (i * 53) % 85; context.fillRect(x, height - h, w - 3, h); x += w; }
  }, -40, group);
  const flat = (width, depth, color, y, z) => {
    const ground = mesh(new THREE.PlaneGeometry(width, depth), paint(color, 0.95), [0, y, z], group);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
  };
  flat(90, 46, '#a5d977', -0.02, -17);
  flat(90, 8, '#cfae86', 0, 2.2);
  const joint = paint('#b08e68', 0.95);
  for (let x = -9.6; x <= 9.6; x += 1.2) mesh(new THREE.PlaneGeometry(0.035, 8), joint, [x, 0.004, 2.2], group).rotation.x = -Math.PI / 2;
  for (let z = -0.8; z <= 5; z += 1.2) mesh(new THREE.PlaneGeometry(24, 0.035), joint, [0, 0.004, z], group).rotation.x = -Math.PI / 2;
  flat(90, 2.6, '#667089', 0.004, -3.3);
  flat(90, 1.1, '#cfae86', 0.006, -5.2);
  const dash = new THREE.PlaneGeometry(0.7, 0.09), white = paint('#ffffff');
  for (let x = -12; x <= 12; x += 1.5) mesh(dash, white, [x, 0.012, -3.3], group).rotation.x = -Math.PI / 2;
  mesh(new RoundedBoxGeometry(60, 0.14, 0.16, 2, 0.05), paint('#e2cba8'), [0, 0.05, -1.95], group);

  [
    { x: -6.6, z: -7.6, width: 2.1, height: 2.2, wall: '#b9a3e3', roof: '#6f5aa8', door: '#ffd166' },
    { x: -4, z: -7.4, width: 2.1, height: 2.9, wall: '#ffb4a2', roof: '#d9604c', door: '#3d8f8a' },
    { x: -1.5, z: -7.7, width: 2, height: 2, wall: '#fff0c9', roof: '#4d9dc4', door: '#e4576b' },
    { x: 1.1, z: -7.5, width: 2.2, height: 3, wall: '#9adbc5', roof: '#3f8f7c', door: '#f28c5b' },
    { x: 3.7, z: -7.6, width: 2, height: 2.3, wall: '#ffc6d9', roof: '#c25584', door: '#4a78c2' },
    { x: 6.3, z: -7.5, width: 2.1, height: 2.8, wall: '#a9d3f5', roof: '#4a6fa8', door: '#f6b83c' },
  ].forEach(options => house(group, options));
  const leaf = paint('#5dbb63'), leafLight = paint('#86d072'), trunk = paint('#9a6a4a');
  for (const [x, size] of [[-5.3, 0.9], [-2.75, 1.1], [2.45, 1], [5, 1.1]]) {
    mesh(new THREE.CylinderGeometry(0.07, 0.1, 0.9, 10), trunk, [x, 0.45, -5.4], group);
    mesh(new THREE.SphereGeometry(0.5 * size, 20, 16), leaf, [x, 1.25, -5.4], group);
    mesh(new THREE.SphereGeometry(0.34 * size, 20, 16), leafLight, [x - 0.15, 1.6, -5.3], group);
  }
  const car = new THREE.Group();
  car.position.set(0, 0, -3.8);
  group.add(car);
  mesh(new RoundedBoxGeometry(1.5, 0.42, 0.75, 4, 0.16), paint('#ef5d60', 0.35), [0, 0.42, 0], car);
  mesh(new RoundedBoxGeometry(0.85, 0.42, 0.66, 4, 0.16), paint('#d9f1fb', 0.2), [-0.08, 0.74, 0], car);
  for (const x of [-0.45, 0.45]) mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.8, 20), paint('#39405a'), [x, 0.2, 0], car).rotation.x = Math.PI / 2;
  return { group, animate: time => { car.position.x = ((time * 1.3) % 26) - 13; car.position.y = Math.abs(Math.sin(time * 9)) * 0.02; } };
}

export const SCENERY = { sea, town };
