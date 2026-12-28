import * as THREE from 'three';
import { backdrop, cloud, mesh, paint, release, sky, studioLight } from './common.js';

const SEA_LEVEL = 0.2;
const SAIL_ANGLE = 0.75;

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

export function seaStage({ renderer, scene, camera }) {
  const stopLight = studioLight(renderer, scene);
  const place = sea();
  scene.add(place.group);
  camera.position.set(0, 1.7, 6);
  camera.lookAt(0, 1.2, 0);
  return {
    // A model file sails, seen from the side; the stand-in turns and hops.
    pose(shown, { time, cheer, spin, isModel }) {
      const sway = Math.sin(time * 0.8) * 0.35 - spin * spin * Math.PI * 2;
      if (!isModel) {
        shown.rotation.y = sway;
        shown.position.y = Math.abs(Math.sin(time * 2)) * 0.05 + cheer * Math.abs(Math.sin(time * 8)) * 0.3;
        return;
      }
      shown.rotation.set(Math.sin(time * 1.1) * 0.05, SAIL_ANGLE + sway, Math.sin(time * 0.9) * 0.06 + cheer * Math.sin(time * 7) * 0.08);
      shown.position.y = SEA_LEVEL - 0.3 + Math.sin(time * 1.4) * 0.05 + cheer * 0.12;
    },
    update(time, shown) { place.animate(time, shown?.rotation.y ?? SAIL_ANGLE); },
    draw() { renderer.render(scene, camera); },
    dispose() { release(place.group); stopLight(); },
  };
}
