import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { backdrop, cloud, mesh, paint, release, sky, studioLight } from './common.js';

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

export function townStage({ renderer, scene, camera }) {
  const stopLight = studioLight(renderer, scene);
  const place = town();
  scene.add(place.group);
  camera.position.set(0, 1.7, 6);
  camera.lookAt(0, 1.2, 0);
  return {
    pose(shown, { time, cheer, spin }) {
      shown.rotation.y = Math.sin(time * 0.8) * 0.35 - spin * spin * Math.PI * 2; // one full turn that slows down
      shown.position.y = Math.abs(Math.sin(time * 2)) * 0.05 + cheer * Math.abs(Math.sin(time * 8)) * 0.3;
    },
    update(time) { place.animate(time); },
    draw() { renderer.render(scene, camera); },
    dispose() { release(place.group); stopLight(); },
  };
}
