import * as THREE from 'three';

// How the character moves in the town: it trots in from the left, overshoots its mark, steps back and waves; then it
// stands there, breathing and looking about, and jumps for joy when a chore is done. Feet come first: the animation
// decides where each sole stands, and the body follows. Lengths are world units, angles degrees added to the rest pose
// (x leans forward, y turns to the character's own left, z leans to its own right). Its left is +x.

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const ease = (low, high, value) => { const t = clamp((value - low) / (high - low), 0, 1); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;
const RADIANS = Math.PI / 180;
// Turns a point on the ground around the character's own upright axis.
export const turned = ([x, z], degrees) => {
  const sin = Math.sin(degrees * RADIANS), cos = Math.cos(degrees * RADIANS);
  return [x * cos + z * sin, z * cos - x * sin];
};

// A smooth line through [time, value] keys that never swings past them; flat before the first and after the last.
export function curve(keys) {
  const slopes = keys.slice(1).map(([t, v], i) => (v - keys[i][1]) / (t - keys[i][0]));
  const tangents = keys.map((_, i) => { const a = slopes[i - 1] ?? 0, b = slopes[i] ?? 0; return a * b > 0 ? 2 * a * b / (a + b) : 0; });
  return time => {
    if (time <= keys[0][0]) return keys[0][1];
    const i = keys.findIndex(([t]) => t >= time);
    if (i < 0) return keys.at(-1)[1];
    const [from, a] = keys[i - 1], [to, b] = keys[i], span = to - from, t = (time - from) / span;
    return a + (b - a) * t * t * (3 - 2 * t) + span * t * (1 - t) * (tangents[i - 1] * (1 - t) - tangents[i] * t);
  };
}
const table = (times, rows) => Object.fromEntries(Object.entries(rows).map(([name, values]) => [name, curve(values.map((value, i) => [times[i], value]))]));

// ---- The walk: one step, from the left foot's contact to the right foot's. The next step is its mirror image.
const PHASES = [0, 0.15, 0.35, 0.6, 0.8];
const both = values => [...values, ...values], mirrored = values => [...values, ...values.map(value => -value)];
// Repeats [steps since a left contact, value] keys every two steps.
const looped = keys => {
  const line = curve([-2, 0, 2].flatMap(start => keys.map(([at, value]) => [start + at, value])));
  return steps => line(((steps % 2) + 2) % 2);
};
const STEPS = Object.fromEntries(Object.entries({
  hipsUp: both([-0.01, -0.035, -0.005, 0.02, 0.025]), // a light bounce on every step
  squash: both([0.01, 0.025, 0.005, -0.012, -0.008]),
  hipsX: both([5, 7, 6, 4, 4]),
  hipsY: mirrored([-6, -4, 0, 4, 6]),
  hipsZ: mirrored([-1, -2, -2, -1, 0.5]), // stays upright: only a hint of leaning over the standing foot
  hipsSide: mirrored([0.006, 0.014, 0.012, 0.005, -0.002]),
  chestX: both([-1, 1, 0.5, -0.5, -1]),
  chestY: mirrored([4, 3, 0, -3, -4]),
}).map(([name, values]) => [name, looped(values.map((value, i) => [Math.floor(i / 5) + PHASES[i % 5], value]))]));
// The arms over one stride, against the legs: the right one is forward when the left foot lands, and the other way round.
// Each elbow folds just after its arm gets to the front and opens behind; the hands tilt later still. Forward is -x for
// both upper arms and the right forearm, but +x at the left forearm, as that arm hangs from a raised rest pose. The left
// angles were solved so that, with its shoulder down (leftDown), it mirrors the right arm half a stride away; its swing
// is then a little larger, so that it reads as clearly in the turned body. So the two rows differ.
const ARM_PHASES = [0, 0.2, 0.5, 0.8, 1, 1.2, 1.5, 1.8];
const ARMS = Object.fromEntries(Object.entries({
  rightArmX: [-13, -15, -4, 11, 17, 18, 4, -9],
  rightArmZ: [-12, -10, -13, -17, -18, -16, -13, -14],
  rightForearmX: [-15, -24, -21, -8, 0, 3, 0, -7],
  rightForearmZ: [-4, -2, -6, -9, -8, -5, -6, -8],
  rightHandX: [6, -4, -10, -8, -6, 4, 10, 10],
  rightHandZ: [2, -2, 0, 3, 3, -1, -3, 0],
  leftArmX: [30, 30, 9, -12, -22, -22, -9, 2], // further forward than back, or the glove hides behind the body
  leftArmY: [-4, -3, 0, 5, 13, 11, 11, 18],
  leftArmZ: [-121, -123, -125, -125, -129, -131, -126, -119],
  leftForearmX: [3, 7, 8, 16, 18, 36, 23, 11],
  leftForearmZ: [-26, -26, -26, -26, -37, -35, -37, -32],
  leftHandX: [6, -7, -12, -12, -7, 0, 8, 9],
  leftHandZ: [-18, -17, -15, -18, -18, -17, -18, -18],
  leftForearmY: [-22, -13, -14, -13, -18, -16, -23, -12],
  leftHandY: [6, -1, 2, 2, 7, -7, 2, 13],
  leftDown: [1, 1, 1, 1, 1, 1, 1, 1],
}).map(([name, values]) => [name, looped(values.map((value, i) => [ARM_PHASES[i], value]))]));
const VARIETY = [1, 0.96, 1.04, 0.98];
const PLANTED = 0.6; // of a step; then both feet are in the air for a moment
const HEADING = 52, SLOWING = 0.4, BRAKING = 3; // steps
const NOTICES = 0.56, TURNS = 0.27; // seconds before the last contact

// ---- The stop: seconds after the last contact, E. He runs past his mark, hangs over his left foot for a moment, then
// the right foot comes down, the left one hops back beside it, and the arm goes up, elbow first.
const CATCH = 0.12, TIP = 0.32, RIGHT_DOWN = 0.44, LEFT_UP = 0.46, LEFT_DOWN = 0.6, WAVE_AT = 0.7, SETTLED = 0.85, ARRIVED = 1.6;
const STOP = table([0, CATCH, TIP, 0.38, RIGHT_DOWN, LEFT_DOWN, WAVE_AT, SETTLED], {
  heading: [40, 38, 34, 32, 24, 0, 0, 0],
  hipsUp: [0, -0.03, -0.02, -0.02, -0.02, 0, -0.055, 0],
  hipsSide: [0, 0.06, 0.06, 0.04, 0, 0, 0, 0],
  hipsX: [6, 12, 11, 5, -3, 0, 3, 0],
  hipsZ: [-4, -8, -7, -2, 3, -2, 0, 0],
  spineY: [-6, -6, -6, -5, -3, 0, 0, 0],
  chestX: [2, 6, 5, 0, -5, -2, 4, 0],
  chestY: [-16, -16, -16, -14, -9, 0, 0, 0],
  squash: [0, 0, 0, 0, 0.005, 0, 0.03, 0],
});

// Both arms paddle to keep him up. The left one scoops forward and turns the scoop into the wave; its elbow comes up in
// front, so the hand stays in a narrow picture. This and FLUNG start where the walk's arms are at a left contact.
const RAISED = table([0, CATCH, 0.2, 0.27, 0.37, 0.49, 0.63, 0.73, SETTLED], {
  leftArmX: [30, 8, -10, -4, 0, 0, 0, 0, 0],
  leftArmY: [-4, 0, -4, 16, 28, 9, 0, 0, 0],
  leftArmZ: [-121, -118, -117, -116, -112, -72, -15, -5, 0],
  leftForearmX: [3, 10, 24, 10, 0, 0, 0, 0, 0],
  leftForearmZ: [-26, -34, -36, -28, 34, 55, 4, -7, 0],
  leftHandX: [6, -10, 4, 8, 0, 0, 0, 0, 0],
  leftHandZ: [-18, -14, -8, -10, 8, 10, 2, -3, 0],
  leftForearmY: [-22, -18, -12, -6, 0, 0, 0, 0, 0],
  leftHandY: [6, 0, 0, 0, 0, 0, 0, 0, 0],
  leftDown: [1, 1, 1, 1, 0.88, 0.42, 0.06, 0, 0],
});

// The hanging arm is flung out for balance, drops when the right foot is down, and swings out.
const FLUNG = table([0, 0.1, 0.22, 0.34, 0.46, 0.6, 0.76, 0.95, 1.16, 1.38, ARRIVED], {
  rightArmX: [-13, 4, 18, 13, -5, -17, 9, -8, 5, -2, 0],
  rightArmZ: [-12, -22, -28, -27, -16, -2, -10, -2, -4, -1, 0],
  rightForearmX: [-15, -22, -12, -14, -20, -10, 2, -8, 1, -2, 0],
  rightForearmZ: [-4, -11, -11, -8, 4, 4, -5, 2, -1, 0, 0],
  rightHandX: [6, -8, 6, 12, 4, -14, -10, 9, -6, 3, 0],
  rightHandZ: [2, 10, -14, -16, 10, 10, -6, 3, -2, 0, 0],
});

// ---- The jump for joy.
const TAKE_OFF = 0.34, LANDING = 0.9, JOY = 1.6, JUMP = 1.44;
const JOYFUL = table([0, 0.24, TAKE_OFF, 0.62, LANDING, 1, 1.2, JOY], {
  hipsUp: [0, -0.1, 0.03, 0, 0.02, -0.1, 0.025, 0],
  hipsY: [0, -10, 8, 6, 0, 0, 0, 0],
  chestY: [0, -14, 8, 10, 12, 5, -3, 0],
  hipsX: [0, 9, -3, 0, 3, 9, -2, 0],
  chestX: [0, 7, -7, -3, 2, 8, -4, 0],
  leftArmZ: [0, -55, 0, -20, -4, -18, 3, 0],
  leftForearmZ: [0, 25, 0, 20, 0, -10, 5, 0],
  squash: [0, 0.04, -0.03, 0, -0.02, 0.05, -0.01, 0],
});

// Thrown up by the jump, still in the air when he lands, then it drops and swings out.
const CALM = 1.85, THROWN = table([0, 0.24, 0.38, 0.56, 0.75, 0.93, 1.08, 1.24, 1.42, 1.62, CALM], {
  rightArmX: [0, 4, -8, -14, -10, -8, 9, -8, 4, -2, 0], // out to the side in the crouch, or the hip hides the glove
  rightArmZ: [0, -20, -22, -35, -26, -20, -2, -11, -2, -4, 0],
  rightForearmX: [0, -20, -18, -24, -20, -14, 2, -18, 6, -3, 0],
  rightForearmZ: [0, 0, -8, -22, -14, -10, 5, -4, 1, 0, 0],
  rightHandX: [0, 2, 12, -8, -6, 0, -12, 2, 6, -4, 0],
  rightHandZ: [0, 0, 14, -12, -14, -12, 12, -6, 3, -2, 0],
});

// Everything about one arrival that is fixed before it starts. `soles` are the feet's places at rest, relative to the
// character's middle: [left, right], each [x, z].
export function planArrival(aspect, soles) {
  const furthest = mix(0.05, 0.2, clamp((aspect - 1) / 0.59, 0, 1)); // a narrow picture has no room for a big overshoot
  const start = -(0.2867 * aspect * 6.35 + 1.45), steps = Math.ceil((furthest - 0.07 - start) / 0.5 + BRAKING * (1 - SLOWING) / 2), step = 0.185, end = steps * step;
  // Slows down over the last steps, and comes to rest in CATCH seconds after the last contact.
  const glide = SLOWING * CATCH / 2 / step, length = (furthest - start) / (steps - BRAKING * (1 - SLOWING) / 2 + glide), speed = length / step, brake = end - BRAKING * step, mark = furthest - glide * length;
  const settle = curve([[CATCH, furthest], [TIP, furthest * 0.93], [0.38, furthest * 0.6], [RIGHT_DOWN, furthest * 0.25], [LEFT_DOWN, 0]]);
  const x = time => {
    if (time <= brake) return start + speed * time;
    const late = time - brake;
    if (time <= end) return start + speed * (brake + late - late * late / (BRAKING * step) * (1 - SLOWING) / 2);
    const after = time - end;
    return after < CATCH ? mark + speed * SLOWING * (after - after * after / (2 * CATCH)) : settle(after);
  };
  const z = time => -0.35 * (1 - ease(0, 1, (x(Math.min(time, end)) - start) / (mark - start)));
  const turn = curve([[end - TURNS, HEADING], [end, STOP.heading(0)]]), heading = time => (time < end ? turn(time) : STOP.heading(time - end));
  // Which foot lands at each contact, where, and until when it stays.
  const prints = [];
  for (let i = -1; i <= steps; i += 1) {
    const middle = i === steps ? end + CATCH : (i + PLANTED / 2) * step, foot = (steps - i) % 2, yaw = heading(middle), [dx, dz] = turned(soles[foot], yaw);
    prints.push({ foot, at: i * step, until: i === steps ? end + LEFT_UP : (i + PLANTED) * step, x: x(middle) + dx, z: z(middle) + dz, yaw });
  }
  prints.push({ foot: 1, at: end + RIGHT_DOWN, until: Infinity, x: soles[1][0], z: soles[1][1], yaw: 0 }, { foot: 0, at: end + LEFT_DOWN, until: Infinity, x: soles[0][0], z: soles[0][1], yaw: 0 });
  const [hangX, hangZ] = turned(soles[1], STOP.heading(CATCH)); // where the right foot trails while he balances on the left one
  return { start, steps, step, end, x, z, heading, prints, hang: { x: furthest + hangX - 0.16, z: hangZ + 0.02 } };
}

const tiptoe = curve([[0, 0], [0.16, 16], [0.6, 2], [0.86, -7], [1, 0]]); // the sole's pitch through a swing
// Where a foot is at a moment of the arrival.
export function footAt(plan, foot, time) {
  const mine = plan.prints.filter(print => print.foot === foot);
  let i = mine.findLastIndex(print => print.at <= time);
  if (i < 0) i = 0;
  const from = mine[i], to = mine[i + 1];
  if (time <= from.until || !to) {
    // While it bears weight a foot may pivot on the spot when the body turns further than the ankle can.
    const yaw = from.until > plan.end && to ? clamp(from.yaw, plan.heading(time) - 14, plan.heading(time) + 14) : from.yaw;
    return { x: from.x, z: from.z, up: 0, yaw, pitch: 0, planted: true };
  }
  const u = clamp((time - from.until) / (to.at - from.until), 0, 1), go = mix(u, ease(0, 1, u), 0.75), startYaw = from.until > plan.end ? clamp(from.yaw, plan.heading(from.until) - 14, plan.heading(from.until) + 14) : from.yaw;
  const up = (to.at > plan.end - 1.5 * plan.step ? 0.06 : 0.09) * Math.sin(Math.PI * u) ** 0.8;
  let x = mix(from.x, to.x, go), z = mix(from.z, to.z, go);
  if (foot === 1 && to.at > plan.end) { // caught in the air while he balances on the other foot
    const after = time - plan.end, leaves = -0.4 * plan.step, line = (atCatch, atTip, last = 0) => curve([[leaves, 0], [CATCH, atCatch], [TIP, atTip], [RIGHT_DOWN, last]])(after);
    const out = line(1, 1, 1), back = ease(TIP, RIGHT_DOWN, after), { hang } = plan;
    x = mix(mix(from.x, hang.x, out), to.x, back);
    z = mix(mix(from.z, hang.z, out), to.z, back);
    return { x, z, up: line(0.21, 0.2), yaw: mix(mix(from.yaw, plan.heading(time), out), 0, back), pitch: line(20, 19), planted: false };
  }
  return { x, z, up, yaw: mix(startYaw, to.yaw, go), pitch: tiptoe(u), planted: false };
}

const EMPTY = { x: 0, z: 0, up: 0, heading: 0, hipsUp: 0, hipsSide: 0, hipsX: 0, hipsY: 0, hipsZ: 0, spineY: 0, spineZ: 0, chestX: 0, chestY: 0, chestZ: 0, breath: 0, squash: 0, rightArmX: 0, rightArmZ: 0, rightForearmX: 0, rightForearmZ: 0, rightHandX: 0, rightHandY: 0, rightHandZ: 0, leftArmX: 0, leftArmY: 0, leftArmZ: 0, leftForearmX: 0, leftForearmY: 0, leftForearmZ: 0, leftHandX: 0, leftHandY: 0, leftHandZ: 0, leftDown: 0 };
const add = (pose, more, share = 1) => { for (const name in more) if (name in EMPTY) pose[name] += more[name] * share; };
const read = (lines, time) => Object.fromEntries(Object.entries(lines).map(([name, line]) => [name, line(time)]));

function waving(time, waves, strength = 1, beat = 0.32) {
  const length = waves * beat, fade = t => ease(0, 0.1, t) * (1 - ease(length * 0.55, length, t)) * strength, lift = t => Math.sin(t / beat * Math.PI * 2) * fade(t);
  return { leftForearmZ: 11 * lift(time) - 6 * fade(time), // leans outwards, clear of the goggles
    leftHandZ: 9 * lift(time - 0.07), leftArmZ: 3 * lift(time), chestZ: -1.5 * lift(time) };
}

export function arrivalPose(plan, time, soles, waves = true) {
  const { end, step } = plan, after = time - end, walk = 1 - ease(end - 1.4 * step, end, time), pose = { ...EMPTY };
  const at = lag => (time - lag) / step - plan.steps; // steps before the last contact, a left one
  const bounce = mix(1, VARIETY[(Math.max(0, Math.floor(time / step))) % 4], Math.min(1, Math.max(0, (time / step) % 1) * 5) * walk);
  if (after < 0) {
    // The hips lead; the chest and head follow a moment later.
    const roll = STEPS.hipsZ(at(0)), behind = STEPS.hipsZ(at(0.035)) - roll;
    add(pose, {
      hipsUp: STEPS.hipsUp(at(0)) * bounce, squash: STEPS.squash(at(0)) * bounce, hipsX: STEPS.hipsX(at(0)), hipsY: STEPS.hipsY(at(0)), hipsZ: roll * bounce, hipsSide: STEPS.hipsSide(at(0)),
      spineZ: behind * 0.45, chestZ: behind * 0.45, chestX: STEPS.chestX(at(0.03)), chestY: STEPS.chestY(at(0.03)),
    }, walk);
    add(pose, { hipsX: 6, hipsZ: -4, chestX: 2 }, 1 - walk);
    // The arms swing fully until just before the last contact. They start a little smaller, except sideways (z), which
    // is also what keeps the left arm down.
    const arms = read(ARMS, at(0)), swing = mix(0.85, 1, ease(0, 0.75, time)), stopping = ease(end - 0.25 * step, end, time);
    for (const name in arms) if (!name.endsWith('Z') && name !== 'leftDown') arms[name] *= swing;
    add(pose, arms, 1 - stopping);
    add(pose, { ...read(FLUNG, 0), ...read(RAISED, 0) }, stopping);
    // First he looks where he is going. Then he sees the viewer: a small start, and the chest turns well before the hips do.
    const notice = ease(end - NOTICES, end - NOTICES + 0.18, time);
    add(pose, { spineY: -6 * notice, chestY: mix(-4, -16, notice), chestX: -5 * ease(end - NOTICES, end - NOTICES + 0.08, time) * (1 - ease(end - NOTICES + 0.1, end - NOTICES + 0.2, time)) });
  } else {
    add(pose, read(STOP, after));
    add(pose, read(RAISED, after));
    add(pose, read(FLUNG, after), waves ? 1 : 1 - ease(LEFT_DOWN, SETTLED, after)); // in a hurry it is quiet sooner
  }
  pose.heading = plan.heading(time);
  pose.x = plan.x(time);
  pose.z = plan.z(time);
  if (waves) add(pose, waving(after - WAVE_AT, 2.5));
  pose.feet = soles.map((_, foot) => footAt(plan, foot, time));
  return pose;
}

export function joyPose(time, soles) {
  const pose = { ...EMPTY }, flight = (time - TAKE_OFF) / (LANDING - TAKE_OFF), flying = flight > 0 && flight < 1;
  add(pose, read(JOYFUL, time));
  add(pose, read(THROWN, time));
  add(pose, waving(time - 1.22, 2, 0.9, 0.28));
  pose.up = flying ? JUMP * flight * (1 - flight) : 0;
  pose.heading = flying ? 360 * mix(flight, ease(0, 1, flight), 0.5) : 0;
  pose.feet = soles.map((sole, foot) => {
    if (!flying) return { x: sole[0], z: sole[1], up: 0, yaw: 0, pitch: 0, planted: true };
    const tuck = Math.sin(Math.PI * flight), [x, z] = turned([sole[0], sole[1] + (foot ? -0.06 : 0.06) * tuck], pose.heading);
    return { x, z, up: pose.up + 0.02 * tuck, yaw: pose.heading, pitch: 14 * tuck, planted: false };
  });
  return pose;
}

function standing(soles) {
  return { ...EMPTY, feet: soles.map(([x, z]) => ({ x, z, up: 0, yaw: 0, pitch: 0, planted: true })) };
}

// What the hanging arm does now and then: two pats on the side, a flick of the hand, a lazy swing.
const FIDGETS = [
  { rightArmZ: [0, -17, 1, -10, 1, 0], rightForearmZ: [0, -8, 4, -6, 4, 0], rightHandZ: [0, 12, -8, 9, -5, 0], times: [0, 0.3, 0.5, 0.66, 0.82, 1.3] },
  { rightForearmX: [0, -20, -26, -22, -12, 0], rightHandX: [0, 14, -20, 18, -6, 0], rightArmZ: [0, -5, -7, -6, -3, 0], times: [0, 0.26, 0.4, 0.52, 0.7, 1.2] },
  { rightArmX: [0, 11, -16, 8, -4, 0], rightForearmX: [0, 2, -14, 3, -3, 0], rightHandX: [0, -9, 8, -8, 4, 0], times: [0, 0.4, 0.95, 1.5, 2, 2.5] },
].map(({ times, ...rows }) => ({ length: times.at(-1), lines: table(times, rows) }));

// Never quite still: slow drifts that do not repeat together, and a swing after each shift of weight.
function makeHanging(seed) {
  let state = seed, fidget = null, next = 1.6, last = -1;
  const random = (low, high) => { state = (state * 16807) % 2147483647; return low + (high - low) * (state / 2147483647); };
  const drift = (time, a, b, phase) => 0.6 * Math.sin(time * Math.PI * 2 / a + phase) + 0.4 * Math.sin(time * Math.PI * 2 / b);
  return (time, sinceShift, way) => {
    if (fidget && time > fidget.at + fidget.length) fidget = null;
    if (time >= next && !fidget) {
      const kind = (last + 1 + Math.floor(random(0, last < 0 ? 3 : 2))) % 3; // never the same twice running
      fidget = { ...FIDGETS[kind], at: time, strength: random(0.75, 1.05) };
      last = kind;
      next = time + fidget.length + random(1.8, 5);
    }
    const swing = lag => { const u = Math.max(0, sinceShift - lag); return way * Math.exp(-1.5 * u) * Math.sin(u * Math.PI * 2 / 1.2); };
    const late = Math.sin((time - 0.35) * Math.PI * 2 / 3.4), pose = {
      rightArmX: 4 * drift(time, 4.3, 2.7, 1) + 4 * swing(0.12),
      rightArmZ: -2.5 - 1.6 * late - 4 * swing(0.1),
      rightForearmX: -3 + 6 * drift(time, 5.1, 3.1, 2.2) + 5 * swing(0.25),
      rightForearmZ: 1.5 * late - 3 * swing(0.25),
      rightHandX: 6 * drift(time, 3.7, 2.3, 0.4) + 6 * swing(0.38),
      rightHandY: 9 * drift(time, 7.3, 4.7, 3),
      rightHandZ: 3 * drift(time, 4.1, 6.1, 5) - 5 * swing(0.38),
    };
    if (fidget) for (const [name, line] of Object.entries(fidget.lines)) pose[name] += line(time - fidget.at) * fidget.strength;
    return pose;
  };
}

// The raised arm is never quite still either: slow drifts, and a sway after each shift of weight.
function raisedArm(time, sinceShift, way) {
  const drift = (size, period, phase) => size * Math.sin(time * Math.PI * 2 / period + phase);
  const sway = (size, lag) => { const u = Math.max(0, sinceShift - lag); return size * way * Math.exp(-1.8 * u) * Math.sin(u * Math.PI * 2 / 1.1); };
  return {
    leftArmZ: drift(2, 4.9, 0.6) + sway(2.5, 0.12),
    leftForearmZ: -5 + drift(3.5, 3.3, 2) + sway(3.5, 0.24),
    leftForearmX: drift(4.5, 5.7, 1),
    leftHandZ: drift(7.5, 2.9, 0.3) + sway(5, 0.36),
    leftHandX: drift(7.5, 4.3, 2.6),
  };
}

// Small things to do while standing: shifting weight, a glance, a little wave. Irregular, and never two at once.
export function makeIdle(seed = 7) {
  let state = seed, side = 0, from = 0, shiftAt = 0, nextShift = 2, gesture = null, nextGesture = 3.5, lastWave = 0, busyUntil = 0;
  const hanging = makeHanging(seed + 4);
  const random = (low, high) => { state = (state * 16807) % 2147483647; return low + (high - low) * (state / 2147483647); };
  return time => {
    if (gesture && time > gesture.at + gesture.length) { busyUntil = gesture.at + gesture.length + 1; gesture = null; }
    if (time >= nextShift && !gesture && time >= busyUntil) {
      from = mix(from, side, ease(shiftAt, shiftAt + 0.7, time));
      side = side > 0 ? -1 : 1;
      shiftAt = time;
      nextShift = time + random(3, 5);
    }
    if (time >= nextGesture && !gesture && time >= busyUntil && time > shiftAt + 0.7) {
      const wave = time - lastWave > 9 && random(0, 1) < 0.75;
      gesture = wave ? { wave, at: time, length: 0.6 } : { at: time, length: 1.65, way: random(0, 1) < 0.6 ? 1 : -1 };
      if (wave) lastWave = time;
      nextGesture = time + random(5, 8);
    }
    const breath = Math.sin(time * Math.PI * 2 / 3.4), late = Math.sin((time - 0.2) * Math.PI * 2 / 3.4), start = ease(0, 0.8, time);
    const lean = mix(from, side, ease(shiftAt, shiftAt + 0.7, time)); // +1 stands on its left leg
    const pose = { ...EMPTY, breath: breath * start, leftArmZ: late * start, hipsSide: lean * 0.035, hipsZ: -2.5 * lean, spineZ: 1.5 * lean };
    add(pose, hanging(time, time - shiftAt, side - from), start);
    add(pose, raisedArm(time, time - shiftAt, side - from), start);
    if (gesture?.wave) add(pose, waving(time - gesture.at, 1.5, 0.7, 0.4));
    else if (gesture) {
      const look = ease(0, 0.35, time - gesture.at) * (1 - ease(1.15, 1.65, time - gesture.at)) * gesture.way;
      add(pose, { chestY: 12 * look, spineY: 4 * look, chestX: 2 * Math.abs(look) });
    }
    return pose;
  };
}

// ---- Putting a pose on a model with joints.
const JOINTS = ['root', 'hips', 'spine', 'chest', 'shoulderL', 'upperArmL', 'forearmL', 'handL', 'upperArmR', 'forearmR', 'handR', 'legL', 'footL', 'legR', 'footR'];
const HANG = { forearm: { x: -13, z: 5 }, hand: { x: -6, z: 5 } }; // the sculpture holds this arm stiffly; at ease the elbow bends a little
const SHORTEST = 0.62, LONGEST = 1.12;
// The left arm was sculpted raised: its shoulder sits higher than the right one and its upper arm is shorter. Hanging
// (`leftDown` 1) the shoulder comes down by DROP, in the model's units, and the upper arm grows by LONGER of its length.
// Raised (0) it is as sculpted. The model is cut at that shoulder (rig.mjs), so no skin is dragged along.
const DROP = [-0.12, -0.12, -0.02], LONGER = 0.6;

function jointed(shown) {
  const bones = {};
  shown.traverse(node => { if (node.isBone) bones[node.name] = node; });
  if (!JOINTS.every(name => bones[name])) return null;
  shown.updateMatrixWorld(true);
  const scale = shown.scale.x, rest = {}, local = {};
  for (const name of JOINTS) { rest[name] = new THREE.Vector3().setFromMatrixPosition(bones[name].matrixWorld); local[name] = bones[name].position.clone(); }
  const tuck = bones.tuckR, tuckRest = tuck?.position.x;
  // The upper arm is stretched along its own line only, and the forearm is spared, so the glove keeps its shape.
  const along = local.forearmL.clone().normalize(), longer = new THREE.Matrix4(), shorter = new THREE.Matrix4(), unit = new THREE.Vector3(1, 1, 1), spot = new THREE.Vector3();
  const stretched = (target, k) => { const { x, y, z } = along, q = k - 1; return target.set(1 + q * x * x, q * x * y, q * x * z, 0, q * x * y, 1 + q * y * y, q * y * z, 0, q * x * z, q * y * z, 1 + q * z * z, 0, 0, 0, 0, 1); };
  bones.upperArmL.matrixAutoUpdate = bones.forearmL.matrixAutoUpdate = false;
  const legs = [['legL', 'footL'], ['legR', 'footR']].map(([leg, foot]) => {
    for (const name of [leg, foot]) bones[name].matrixAutoUpdate = false; // placed in the world, below
    return { leg: bones[leg], foot: bones[foot], hip: local[leg], down: rest[foot].clone().sub(rest[leg]), ankle: rest[foot] };
  });
  const middle = [rest.root.x, rest.root.z], soles = legs.map(({ ankle }) => [ankle.x - middle[0], ankle.z + 0.05 - middle[1]]);
  const size = new THREE.Vector3(scale, scale, scale), ONE = new THREE.Vector3(1, 1, 1);
  const euler = new THREE.Euler(0, 0, 0, 'YXZ'), matrix = new THREE.Matrix4(), hip = new THREE.Vector3(), reach = new THREE.Vector3(), quaternion = new THREE.Quaternion(), aim = new THREE.Quaternion(), stretch = new THREE.Vector3(), shift = new THREE.Vector3();
  const turn = (name, x, y, z) => bones[name].quaternion.setFromEuler(euler.set(x * RADIANS, y * RADIANS, z * RADIANS));
  const targets = legs.map(() => ({ ankle: new THREE.Vector3(), turn: new THREE.Quaternion(), grip: 0 }));

  return {
    soles,
    middle,
    apply(pose) {
      turn('root', 0, pose.heading, 0);
      turn('hips', pose.hipsX, pose.hipsY, pose.hipsZ);
      turn('spine', 0, pose.spineY, pose.spineZ);
      turn('chest', pose.chestX, pose.chestY, pose.chestZ);
      turn('shoulderL', pose.leftArmX, pose.leftArmY, pose.leftArmZ / 2); // two joints share the way down, so the shoulder does not pinch
      turn('upperArmL', 0, 0, pose.leftArmZ / 2);
      turn('forearmL', pose.leftForearmX, pose.leftForearmY, pose.leftForearmZ); // x bends this elbow; y twists it
      turn('handL', pose.leftHandX, pose.leftHandY, pose.leftHandZ);
      const down = clamp(pose.leftDown, 0, 1), length = 1 + LONGER * down;
      bones.shoulderL.position.copy(local.shoulderL).add(spot.fromArray(DROP).multiplyScalar(down));
      bones.upperArmL.matrix.compose(local.upperArmL, bones.upperArmL.quaternion, unit).multiply(stretched(longer, length));
      bones.forearmL.matrix.compose(spot.copy(local.forearmL).multiplyScalar(length), bones.forearmL.quaternion, unit).premultiply(stretched(shorter, 1 / length));
      bones.upperArmL.matrixWorldNeedsUpdate = bones.forearmL.matrixWorldNeedsUpdate = true;
      turn('upperArmR', pose.rightArmX, 0, pose.rightArmZ);
      turn('forearmR', HANG.forearm.x + pose.rightForearmX, 0, HANG.forearm.z + pose.rightForearmZ);
      turn('handR', HANG.hand.x + pose.rightHandX, pose.rightHandY, HANG.hand.z + pose.rightHandZ);
      // Where the arm touched the body in the sculpture, the body draws in a little while the arm is elsewhere.
      if (tuck) tuck.position.x = tuckRest + 0.025 / scale * ease(0.5, 6, Math.hypot(pose.rightArmX, pose.rightArmZ));
      bones.hips.position.copy(local.hips).add(shift.set(pose.hipsSide, pose.hipsUp, 0).divideScalar(scale));
      bones.hips.scale.set(1 + pose.squash * 0.5, 1 - pose.squash, 1 + pose.squash * 0.5);
      bones.chest.position.copy(local.chest).y += pose.breath * 0.006 / scale;
      bones.chest.scale.set(1 + pose.breath * 0.006, 1, 1 + pose.breath * 0.006);

      // The soles' places, as places for the ankles. A tilted sole turns on its toe or its heel.
      pose.feet.forEach((foot, i) => {
        const target = targets[i], edge = foot.pitch > 0 ? 0.24 : -0.2, { ankle } = legs[i];
        target.turn.setFromEuler(euler.set(foot.pitch * RADIANS, foot.yaw * RADIANS, 0));
        const [ex, ez] = turned([0, edge], foot.yaw);
        target.ankle.set(0, ankle.y, -0.05 - edge).applyQuaternion(target.turn).add(shift.set(middle[0] + foot.x + ex, foot.up, middle[1] + foot.z + ez));
        target.grip = foot.planted ? 1 : 1 - ease(0, 0.05, foot.up);
      });
      const offset = { x: pose.x, y: pose.up, z: pose.z };
      const place = () => {
        bones.root.position.copy(local.root).add(shift.copy(offset).divideScalar(scale));
        shown.updateMatrixWorld(true);
      };
      place();
      // Where a standing foot is out of reach, the body gives way, never the foot.
      for (let pass = 0; pass < 6; pass += 1) {
        let moved = 0;
        legs.forEach((leg, i) => {
          reach.subVectors(targets[i].ankle, hip.copy(leg.hip).applyMatrix4(bones.hips.matrixWorld));
          const length = reach.length(), full = -leg.down.y, off = length - clamp(length, full * SHORTEST, full * LONGEST);
          if (!off || !targets[i].grip) return;
          reach.multiplyScalar(off / length * targets[i].grip);
          offset.x += reach.x; offset.y += reach.y; offset.z += reach.z;
          moved = Math.max(moved, Math.abs(off * targets[i].grip));
          place();
        });
        if (moved < 1e-4) break;
      }
      legs.forEach((leg, i) => {
        const { ankle, turn: sole } = targets[i];
        reach.subVectors(ankle, hip.copy(leg.hip).applyMatrix4(bones.hips.matrixWorld));
        const length = reach.length(), full = leg.down.length(), kept = clamp(length, full * SHORTEST, full * LONGEST);
        if (pose.feet[i].planted) stretch.copy(ankle); else stretch.copy(hip).addScaledVector(reach, kept / length);
        // The leg points at the ankle and faces the way the body does.
        bones.hips.getWorldQuaternion(quaternion);
        reach.copy(stretch).sub(hip).applyQuaternion(aim.copy(quaternion).invert());
        aim.setFromUnitVectors(shift.copy(leg.down).normalize(), reach.clone().normalize());
        quaternion.multiply(aim);
        matrix.compose(hip, quaternion, ONE.set(scale, scale * reach.length() / full, scale));
        leg.leg.matrix.copy(bones.hips.matrixWorld).invert().multiply(matrix);
        leg.leg.matrixWorld.copy(matrix);
        leg.foot.matrix.copy(matrix).invert().multiply(matrix.compose(stretch, sole, size));
      });
      shown.updateMatrixWorld(true);
      return offset;
    },
  };
}

// ---- A model without joints waddles as a whole, tilting over the edge of the sole it stands on.
function rigid(shown) {
  const scale = shown.scale.x, soles = [[0.3, 0.08], [-0.3, 0.08]], middle = [0, 0], tilt = new THREE.Quaternion(), heading = new THREE.Quaternion(), pivot = new THREE.Vector3(), axis = new THREE.Vector3(0, 0, 1), up = new THREE.Vector3(0, 1, 0);
  const stand = (x, z, yaw, foot = 0, roll = 0, height = 0, squash = 0) => {
    const edge = soles[foot][0] + (foot ? -0.17 : 0.17);
    tilt.setFromAxisAngle(axis, (foot ? 1 : -1) * roll * RADIANS);
    heading.setFromAxisAngle(up, yaw * RADIANS);
    pivot.set(edge, 0, soles[foot][1]);
    shown.position.copy(pivot).sub(pivot.clone().applyQuaternion(tilt)).applyQuaternion(heading).add(pivot.set(x, height, z));
    shown.quaternion.copy(heading).multiply(tilt);
    shown.scale.set(scale * (1 + squash * 0.4), scale * (1 - squash), scale * (1 + squash * 0.4));
  };
  return {
    soles,
    middle,
    apply(pose, plan, time) {
      const offset = { x: pose.x, y: pose.up, z: pose.z };
      if (!plan) {
        stand(pose.x, pose.z, pose.heading, 0, 0, pose.up, pose.squash * 1.2 - pose.hipsUp * 0.35 - pose.breath * 0.004);
        return offset;
      }
      // Stands still for the first 55% of a step, then hops to the next place.
      const { step, steps, end } = plan, place = i => (i > steps + 1 ? [0, 0, 0] : i > steps ? [plan.x(end + RIGHT_DOWN), 0, 14] : [plan.x(i * step), plan.z(i * step), i > steps - 1 ? 38 : Math.min(50, plan.heading(i * step))]);
      const marks = [TIP, RIGHT_DOWN, LEFT_UP, LEFT_DOWN].map(after => end + after), i = time < end ? Math.floor(time / step) : time < marks[2] ? steps + (time >= marks[1] ? 1 : 0) : time < marks[3] ? steps + 1 : steps + 2;
      const [begin, hop, finish] = i < steps ? [i * step, (i + 0.55) * step, (i + 1) * step] : i === steps ? [end, marks[0], marks[1]] : i === steps + 1 ? [marks[1], marks[2], marks[3]] : [marks[3], Infinity, Infinity];
      const u = clamp((time - hop) / (finish - hop), 0, 1) || 0, a = place(i), b = place(i + 1), foot = Math.abs(steps - i) % 2, at = a.map((value, k) => mix(value, b[k], u));
      const height = 0.06 * 4 * u * (1 - u), roll = time < hop && hop < Infinity ? (i === steps ? 6 : 5) * Math.sin(Math.PI * (time - begin) / (hop - begin)) : 0;
      stand(at[0], at[1], at[2], foot, roll, height, i > steps + 1 ? pose.squash * 1.2 - pose.hipsUp * 0.35 : 0);
      pose.feet = soles.map((sole, k) => { const [x, z] = turned(sole, at[2]); return { x: at[0] + x, z: at[1] + z, up: height + (k !== foot ? Math.sin(roll * RADIANS) * 0.7 : 0), yaw: at[2] }; });
      return { x: at[0], y: height, z: at[1] };
    },
  };
}

// The character's acting. `play(delta)` moves it on by that many seconds; `state` tells the shadows and dust where the
// soles and the body are.
export function townActor(shown) {
  const body = jointed(shown) ?? rigid(shown), { soles, middle } = body;
  const state = { started: false, x: middle[0], z: middle[1], up: 0, feet: [], puffs: [], clock: 0 };
  let plan = null, time = 0, joy = -1, wanted = false, idle = makeIdle(), idleTime = 0, idleShare = 0;
  const puff = (x, z, count) => { for (let i = 0; i < count; i += 1) state.puffs.push({ x, z, born: state.clock, angle: i / count * Math.PI * 2 + 0.6 }); state.puffs = state.puffs.slice(-6); };
  const show = (pose, walk = null) => {
    const { x, y, z } = body.apply(pose, walk, time);
    Object.assign(state, { x: middle[0] + x, z: middle[1] + z, up: y, feet: pose.feet.map(foot => ({ ...foot, x: middle[0] + foot.x, z: middle[1] + foot.z })) });
  };
  const passed = (before, now, moment) => before < moment && now >= moment;
  return {
    state,
    home: middle[0], // his middle when he stands on the mark
    rest() { state.started = true; show(standing(soles)); },
    arrive(aspect) { state.started = true; plan = planArrival(aspect, soles); time = 0; show(arrivalPose(plan, 0, soles), plan); },
    greet() { state.started = true; plan = null; idleTime = 0; idle = makeIdle(11); time = -0.6; show(standing(soles)); }, // already there: a small wave
    celebrate() { if (joy < 0) wanted = true; },
    play(delta) {
      state.clock += delta;
      if (plan) {
        const before = time, settled = plan.end + SETTLED;
        time += delta * (wanted && time < settled ? 1.35 : 1);
        const [left, right] = [plan.prints.findLast(print => print.at <= plan.end + 0.01), plan.prints.at(-2)];
        if (passed(before, time, plan.end)) puff(middle[0] + left.x, middle[1] + left.z, 2);
        if (passed(before, time, plan.end + RIGHT_DOWN)) puff(middle[0] + right.x, middle[1] + right.z, 1);
        if (passed(before, time, plan.end + LEFT_DOWN)) puff(middle[0] + soles[0][0], middle[1] + soles[0][1], 1);
        if (time < plan.end + (wanted ? SETTLED : ARRIVED)) { show(arrivalPose(plan, time, soles, !wanted), plan); return; }
        plan = null;
        time = 0;
        idleTime = 0;
        idleShare = 0;
      }
      if (wanted && joy < 0) { wanted = false; joy = 0; }
      const pose = standing(soles);
      if (joy >= 0) {
        const before = joy;
        joy += delta;
        if (passed(before, joy, LANDING)) puff(middle[0], middle[1], 5);
        idleShare = Math.max(0, idleShare - delta / 0.15);
        const jump = joyPose(joy, soles);
        Object.assign(pose, jump);
        if (joy >= CALM) { joy = -1; wanted = false; idle = makeIdle(23); idleTime = 0; idleShare = 0; }
      } else idleShare = 1;
      idleTime += delta;
      add(pose, idle(idleTime), idleShare);
      if (time < 0) { time += delta; add(pose, waving(time + 0.6, 1.5, 0.7, 0.4)); }
      show(pose);
    },
  };
}
