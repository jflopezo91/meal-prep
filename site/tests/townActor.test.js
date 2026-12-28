import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { arrivalPose, curve, footAt, joyPose, makeIdle, planArrival, townActor } from '../src/components/stages/townActor.js';

const SOLES = [[0.28, 0.01], [-0.27, 0.01]];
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
