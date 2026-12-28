import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import * as THREE from 'three';
import { arrivalPose, curve, footAt, joyPose, makeIdle, planArrival, townActor } from '../src/components/stages/townActor.js';
import { placeCamera } from '../src/components/stages/townShared.js';

const SOLES = [[0.28, 0.01], [-0.27, 0.01]];
const RADIANS = Math.PI / 180;
const SHAPES = [240 / 256, 356 / 224, 2.56];

test('a curve passes through its keys and never swings past them', () => {
  const line = curve([[0, 0], [1, 5], [2, 5], [3, -1]]);
  assert.deepEqual([-1, 0, 1, 2, 3, 9].map(line), [0, 0, 5, 5, -1, -1]);
  for (let t = 0; t <= 3; t += 0.01) assert.ok(line(t) <= 5 + 1e-9 && line(t) >= -1 - 1e-9);
});

test('the walk alternates feet, ends on the left one and keeps steps within reach', () => {
  for (const aspect of SHAPES) {
    const plan = planArrival(aspect, SOLES), walk = plan.prints.filter(print => print.at <= plan.end + 1e-9);
    assert.equal(walk.at(-1).foot, 0);
    walk.slice(1).forEach((print, i) => assert.notEqual(print.foot, walk[i].foot));
    for (let i = 1; i <= plan.steps; i += 1) assert.ok(plan.x(i * plan.step) - plan.x((i - 1) * plan.step) < 0.55);
  }
});

test('a standing foot stays on its spot, and both end on the mark', () => {
  for (const aspect of SHAPES) {
    const plan = planArrival(aspect, SOLES);
    for (const foot of [0, 1]) {
      let spot = null;
      for (let time = 0; time < plan.end + 1; time += 1 / 240) {
        const { x, z, up, planted } = footAt(plan, foot, time);
        assert.ok(up >= 0);
        if (planted && spot) assert.deepEqual([x, z], spot);
        spot = planted ? [x, z] : null;
      }
      const last = footAt(plan, foot, plan.end + 1);
      assert.deepEqual([last.x, last.z, last.yaw], [...SOLES[foot], 0]);
    }
    const rest = arrivalPose(plan, plan.end + 1.6, SOLES);
    for (const [name, value] of Object.entries(rest)) if (name !== 'feet') assert.ok(Math.abs(value) < 1e-9, name);
  }
});

test('the jump turns only in the air and lands facing forward', () => {
  for (const time of [0, 0.2, 0.34, 0.9, 1.2]) assert.equal(joyPose(time, SOLES).heading, 0);
  assert.ok(joyPose(0.62, SOLES).up > 0.3);
});

test('idling never moves the feet and starts from rest', () => {
  const idle = makeIdle();
  assert.ok(Object.values(idle(0)).every(value => Math.abs(value) < 1e-9));
  for (let time = 0; time < 30; time += 1 / 30) assert.ok(Math.abs(idle(time).chestY) <= 12.001);
});

test('a model without joints walks in and ends upright on the mark', () => {
  const shown = new THREE.Group(), actor = townActor(shown);
  actor.arrive(1.59);
  const start = shown.position.x;
  for (let i = 0; i < 60 * 4; i += 1) actor.play(1 / 60);
  assert.ok(start < -3);
  assert.ok(shown.position.length() < 1e-6);
  assert.ok(Math.abs(shown.quaternion.w - 1) < 1e-6);
});

test('a chore done during the walk is celebrated after it', () => {
  const actor = townActor(new THREE.Group());
  let highest = 0;
  actor.arrive(1.59);
  actor.celebrate();
  for (let i = 0; i < 60 * 4; i += 1) { actor.play(1 / 60); highest = Math.max(highest, actor.state.up); }
  assert.ok(highest > 0.3);
});

// The middle of each glove, from its hand joint, measured on the model (which is not in the repository).
const GLOVES = [new THREE.Vector3(0.03, 0.223, 0.05), new THREE.Vector3(0.013, -0.225, 0.02)];

// The character's joints without its surface, sized as on the stage.
function skeleton() {
  const { bones } = JSON.parse(fs.readFileSync(new URL('../scripts/characters/copito.rig.json', import.meta.url)));
  const shown = new THREE.Group(), joints = {}, at = Object.fromEntries(bones.map(bone => [bone.name, new THREE.Vector3(...bone.at)]));
  for (const { name, parent } of bones) {
    joints[name] = Object.assign(new THREE.Bone(), { name });
    joints[name].position.copy(at[name]);
    if (parent) joints[name].position.sub(at[parent]);
    (parent ? joints[parent] : shown).add(joints[name]);
  }
  joints.root.position.y += 1;
  shown.scale.setScalar(1.2);
  return { shown, joints };
}

// How both arms look in the picture, 120 times a second from the start of the walk until `after` seconds past its end.
function watchArms(width, height, after) {
  const { shown, joints } = skeleton(), actor = townActor(shown), plan = planArrival(width / height, SOLES), camera = new THREE.PerspectiveCamera(32, width / height, 0.1, 50), frames = [];
  placeCamera(camera);
  camera.updateMatrixWorld();
  const place = name => new THREE.Vector3().setFromMatrixPosition(joints[name].matrixWorld);
  const seen = point => { const { x, y } = point.clone().project(camera); return [(x + 1) * width / 2, (1 - y) * height / 2]; };
  actor.arrive(width / height);
  for (let time = 0; time <= plan.end + after; time += 1 / 120) {
    const chest = seen(place('chest'));
    frames.push({ time: time - plan.end, arms: ['L', 'R'].map((side, i) => {
      const shoulder = place(`upperArm${side}`), elbow = place(`forearm${side}`), hand = GLOVES[i].clone().applyMatrix4(joints[`hand${side}`].matrixWorld);
      const from = seen(shoulder), to = seen(hand);
      return {
        x: to[0] - chest[0],
        y: to[1] - chest[1],
        swing: Math.atan2(to[0] - from[0], to[1] - from[1]) / RADIANS, // 0 is straight down
        bend: elbow.clone().sub(shoulder).angleTo(hand.clone().sub(elbow)) / RADIANS,
      };
    }) });
    actor.play(1 / 120);
  }
  return { plan, frames };
}
const range = values => Math.max(...values) - Math.min(...values);

test('both arms swing and fold alike in the last two strides, against each other', () => {
  for (const [width, height] of [[356, 224], [240, 256]]) {
    const { plan: { step }, frames } = watchArms(width, height, 0);
    for (const from of [-4 * step, -2 * step]) {
      const stride = frames.filter(({ time }) => time >= from - 1e-6 && time <= from + 2 * step + 1e-6);
      const [left, right] = [0, 1].map(i => ({ swing: range(stride.map(({ arms }) => arms[i].swing)), bend: range(stride.map(({ arms }) => arms[i].bend)) }));
      const found = `${width} px wide, from ${from.toFixed(2)} s: ${JSON.stringify({ left, right })}`;
      assert.ok(Math.min(left.swing, right.swing) >= 25 && Math.abs(left.swing - right.swing) <= 8, found);
      assert.ok(Math.min(left.bend, right.bend) >= 22 && Math.abs(left.bend - right.bend) <= 6, found);
      // He walks to the right, so a hand that goes forward goes right: opposite arms move apart and together.
      const middle = i => stride.reduce((sum, { arms }) => sum + arms[i].x, 0) / stride.length, centres = [middle(0), middle(1)];
      const together = stride.reduce((sum, { arms }) => sum + (arms[0].x - centres[0]) * (arms[1].x - centres[1]), 0);
      assert.ok(together < 0, `the arms go the same way: ${found}`);
    }
  }
});

test('neither arm freezes while he catches his balance', () => {
  for (const [width, height] of [[356, 224], [240, 256]]) {
    const { frames } = watchArms(width, height, 0.3), held = frames.filter(({ time }) => time >= 0.1 - 1e-6);
    const paths = [0, 1].map(i => held.slice(1).reduce((sum, { arms }, k) => sum + Math.hypot(arms[i].x - held[k].arms[i].x, arms[i].y - held[k].arms[i].y), 0));
    assert.ok(Math.min(...paths) >= 15 && Math.min(...paths) >= 0.65 * Math.max(...paths), `${width} px wide: ${paths}`);
  }
});

test('both arms rest alike through the walk, mirrored and half a stride apart', () => {
  for (const [width, height] of [[356, 224], [240, 256]]) {
    const { shown, joints } = skeleton(), actor = townActor(shown), plan = planArrival(width / height, SOLES), { step } = plan, sides = [[], []];
    actor.arrive(width / height);
    for (let time = 0; time <= plan.end - step; time += 1 / 120) {
      const inChest = joints.chest.matrixWorld.clone().invert(), place = (bone, point = new THREE.Vector3()) => point.clone().applyMatrix4(bone.matrixWorld).applyMatrix4(inChest);
      for (const [i, side] of ['L', 'R'].entries()) {
        // The right arm is half a stride behind the left one.
        const from = plan.end - (i ? 3 : 4) * step;
        if (time < from || time >= from + 2 * step) continue;
        const shoulder = place(joints[`upperArm${side}`]), elbow = place(joints[`forearm${side}`]), hand = place(joints[`hand${side}`], GLOVES[i]), mirror = i ? -1 : 1;
        sides[i].push({
          out: Math.atan2(mirror * (hand.x - shoulder.x), shoulder.y - hand.y) / RADIANS, // 0 hangs straight down
          shoulder: shoulder.y,
          hand: hand.y,
          length: shoulder.distanceTo(elbow) + elbow.distanceTo(hand),
          upper: shoulder.distanceTo(elbow),
        });
      }
      actor.play(1 / 120);
    }
    const [left, right] = sides.map(frames => Object.fromEntries(Object.keys(frames[0]).map(key => [key, frames.reduce((sum, frame) => sum + frame[key], 0) / frames.length])));
    const found = `${width} px wide: ${JSON.stringify({ left, right })}`;
    for (const [key, most] of Object.entries({ out: 4, shoulder: 0.05, hand: 0.05, length: 0.05, upper: 0.02 })) assert.ok(Math.abs(left[key] - right[key]) <= most, `${key}, ${found}`);
  }
});

test('the raised arm ends as it was sculpted', () => {
  const { shown, joints } = skeleton(), actor = townActor(shown), names = ['shoulderL', 'upperArmL', 'forearmL', 'handL'];
  const places = () => names.map(name => new THREE.Vector3().setFromMatrixPosition(joints[name].matrixWorld).applyMatrix4(joints.chest.matrixWorld.clone().invert()));
  actor.rest();
  const sculpted = places();
  actor.arrive(1.59);
  for (let i = 0; i < 60 * 6; i += 1) actor.play(1 / 60);
  // It still sways as it waves, but the shoulder is back and both lengths are the model's own.
  const now = places();
  assert.ok(now[0].distanceTo(sculpted[0]) < 1e-6 && now[1].distanceTo(sculpted[1]) < 0.02);
  [2, 3].forEach(i => assert.ok(Math.abs(now[i].distanceTo(now[i - 1]) - sculpted[i].distanceTo(sculpted[i - 1])) < 1e-6));
});
