// The parts of the sea stage that are painted once on canvases, in the manner of a colour woodblock print.
// All sizes are in painting units; the callers scale the context, so a picture can be made at any resolution.

const TAU = Math.PI * 2;
const LINE = '#2b4a8c';

// Repeatable random numbers: the picture is the same on every visit.
function random(seed) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

export function canvas(width, height, unitsWide, draw) {
  const element = document.createElement('canvas');
  element.width = width;
  element.height = height;
  const context = element.getContext('2d');
  context.scale(width / unitsWide, width / unitsWide);
  draw(context);
  return element;
}

// A brush stroke: a filled ribbon along `points`, as wide at each point as `width(0..1)` says.
function stroke(context, points, width, color) {
  const left = [], right = [];
  points.forEach(([x, y], index) => {
    const [ax, ay] = points[Math.max(0, index - 1)], [bx, by] = points[Math.min(points.length - 1, index + 1)];
    const length = Math.hypot(bx - ax, by - ay) || 1, half = width(index / (points.length - 1)) / 2;
    const nx = -(by - ay) / length * half, ny = (bx - ax) / length * half;
    left.push([x + nx, y + ny]);
    right.unshift([x - nx, y - ny]);
  });
  context.fillStyle = color;
  context.beginPath();
  for (const [x, y] of [...left, ...right]) context.lineTo(x, y);
  context.fill();
}

// --- Clouds -----------------------------------------------------------------

// A lobe is a circle pressed out of true by hand: `bend` holds the phases of its wobble.
function rim(lobe, angle, r = lobe.r) {
  const wobble = 1 + 0.055 * Math.sin(2 * angle + lobe.bend[0]) + 0.03 * Math.sin(3 * angle + lobe.bend[1]);
  return [lobe.x + Math.cos(angle) * r * wobble, lobe.y + Math.sin(angle) * r * wobble * lobe.squash];
}
const inside = (lobe, [x, y]) => Math.hypot(x - lobe.x, (y - lobe.y) / lobe.squash) < lobe.r * 0.99;

function lobePath(context, lobes, { grow = () => 0, dx = 0, dy = 0, size = 1 } = {}) {
  context.beginPath();
  for (const lobe of lobes) {
    const r = lobe.r * size + grow(lobe);
    for (let step = 0; step <= 40; step++) {
      const [x, y] = rim(lobe, step / 40 * TAU, r);
      if (step) context.lineTo(x + dx, y + dy); else context.moveTo(x + dx, y + dy);
    }
    context.closePath();
  }
}

// Lobes along the upper edge of an ellipse; `sizes` mixes big and small so that no two neighbours match.
function billow(next, { at: [x, y, rx, ry], sizes, from = -3.6, to = 0.45 }) {
  const bend = () => [next() * TAU, next() * TAU], total = sizes.reduce((sum, size) => sum + size, 0);
  const lobes = [{ x, y, r: rx * 0.92, squash: ry / rx, bend: bend(), core: true }];
  let passed = 0;
  for (const size of sizes) {
    const angle = from + (to - from) * (passed + size / 2) / total, out = 1 - size * 0.45;
    passed += size;
    lobes.push({ x: x + Math.cos(angle) * rx * out, y: y + Math.sin(angle) * ry * out, r: size * Math.sqrt(rx * ry) * (0.94 + next() * 0.14), squash: 0.84 + next() * 0.14, bend: bend(), angle });
  }
  return lobes;
}

// Where a lobe's outline dips behind its neighbour the brush carries on inwards: a short tail, or a full curl.
function tail(context, lobes, lobe, way, turns, weight, color) {
  let angle = lobe.angle;
  while (Math.abs(angle - lobe.angle) < Math.PI && !lobes.some(other => other !== lobe && inside(other, rim(lobe, angle)))) angle += way * 0.05;
  const points = [], start = angle - way * 0.35, sweep = turns * TAU + 0.35;
  for (let step = 0; step <= 48; step++) {
    const t = step / 48;
    points.push(rim(lobe, start + way * sweep * t, lobe.r * (turns > 0.6 ? 1 - 0.82 * t ** 1.15 : 1 - 0.28 * t)));
  }
  stroke(context, points, t => weight * Math.min(1, 0.25 + t * 4) * (1 - t) ** 0.6 + 0.3, color);
}

// One mass of cloud: ink edge, then flat tones laid from shadow to light, each shifted towards the sun.
function mass(context, next, shape, look) {
  const [x, y, rx, ry] = shape.at, { tones, weight } = look, span = Math.min(rx, ry);
  const lobes = billow(next, shape);
  const lit = lobe => lobe.core ? 0.3 : Math.max(0, Math.cos(lobe.angle + 0.8)); // 1 on the sun side
  // The line is the same shape printed larger and a little down-left, so it swells there, thins out in the light and breaks.
  const weights = new Map(lobes.map(lobe => [lobe, lit(lobe) > 0.7 && next() < 0.4 ? -weight : weight * (0.55 + next() * 0.75) * (1 - lit(lobe) * 0.65)]));
  context.fillStyle = look.line;
  lobePath(context, lobes, { grow: lobe => weights.get(lobe), dx: -weight * 0.3, dy: weight * 0.25 });
  context.fill();

  context.save();
  lobePath(context, lobes);
  context.clip();
  const fill = color => { context.fillStyle = color; context.fillRect(x - rx * 2, y - ry * 2.5, rx * 4, ry * 5); };
  fill(tones.shadow);
  const layer = (color, shift, size) => {
    context.save();
    // A second, larger rounded edge keeps the lower left of the whole mass in this layer's shade.
    context.beginPath();
    context.ellipse(x + rx * (0.25 + shift * 1.6), y - ry * (0.35 + shift * 1.7), rx * 1.28, ry * 1.12, -0.35, 0, TAU);
    context.clip();
    context.fillStyle = color;
    lobePath(context, lobes, { dx: span * shift, dy: -span * shift * 0.9, size });
    context.fill();
    context.restore();
  };
  layer(tones.mid, 0.08, 0.98);
  layer(tones.lit, 0.21, 0.95);
  // Bokashi: the shadow colour is wiped out towards the light; the sunny side takes a breath of peach.
  const fold = context.createLinearGradient(x - rx * 0.9, y + ry * 0.9, x + rx * 0.05, y - ry * 0.25);
  tones.fold.forEach((color, index) => fold.addColorStop(index / (tones.fold.length - 1), color));
  fill(fold);
  const warm = context.createRadialGradient(x + rx, y - ry * 0.1, 0, x + rx, y - ry * 0.1, span * 0.95);
  tones.warm.forEach((color, index) => warm.addColorStop(index, color));
  fill(warm);
  context.restore();

  const rims = lobes.filter(lobe => !lobe.core);
  for (const [index, way, turns] of shape.tails ?? []) tail(context, lobes, rims[index], way, turns, weight * (turns > 0.6 ? 1.25 : 1), look.line);
}

const BRIGHT = { shadow: '#9dbfe8', mid: '#d3e6f4', lit: '#fff9ea', fold: ['rgba(92,134,204,1)', 'rgba(115,155,215,0.5)', 'rgba(140,180,228,0)'], warm: ['rgba(255,205,170,0.8)', 'rgba(255,223,194,0)'] };
const PALE = { shadow: '#a9cbe8', mid: '#cfe4ef', lit: '#f8f3e8', fold: ['rgba(120,162,214,0.9)', 'rgba(140,180,224,0.4)', 'rgba(170,200,230,0)'], warm: ['rgba(255,212,186,0.7)', 'rgba(255,220,196,0)'] };

// Painted 2048 x 768; the lower edge is the horizon.
export function paintClouds(context) {
  const next = random(23);
  const hero = { tones: BRIGHT, line: LINE, weight: 6 }, far = { tones: PALE, line: '#6187bd', weight: 4 };
  const pile = (look, shapes) => shapes.forEach(shape => mass(context, next, shape, look));
  // From back to front. A tail is [lobe, direction, turns].
  pile(hero, [
    { at: [1865, 470, 92, 80], sizes: [0.4, 0.62, 0.3, 0.5] },
    { at: [1560, 265, 118, 92], sizes: [0.34, 0.56, 0.3, 0.72, 0.4, 0.26], tails: [[1, -1, 0.22], [3, 1, 0.22]] },
    { at: [1430, 345, 112, 84], sizes: [0.36, 0.64, 0.28, 0.5], tails: [[1, 1, 0.2]] },
    { at: [1690, 355, 150, 118], sizes: [0.3, 0.46, 0.28, 0.85, 0.36, 0.5, 0.24], tails: [[3, 1, 1.15], [1, 1, 0.18]] },
    { at: [1310, 500, 128, 96], sizes: [0.3, 0.62, 0.34, 0.54, 0.26], tails: [[1, -1, 0.26], [3, 1, 0.2]] },
    { at: [1840, 590, 160, 92], sizes: [0.28, 0.5, 0.3, 0.68, 0.36, 0.5], tails: [[3, 1, 0.24], [1, -1, 1.0]] },
    { at: [1520, 480, 172, 122], sizes: [0.26, 0.5, 0.3, 0.64, 0.24, 0.42, 0.3], tails: [[1, -1, 0.24], [3, -1, 0.22], [5, 1, 0.2]] },
    { at: [1180, 640, 150, 74], sizes: [0.34, 0.6, 0.3, 0.5, 0.36], tails: [[1, 1, 0.2]] },
    { at: [1705, 625, 180, 100], sizes: [0.26, 0.42, 0.66, 0.28, 0.5, 0.3], tails: [[2, -1, 0.45]] },
    { at: [1400, 660, 190, 92], sizes: [0.3, 0.44, 0.28, 0.62, 0.34, 0.46], tails: [[3, 1, 0.22]] },
  ]);
  pile(far, [
    { at: [455, 630, 88, 66], sizes: [0.4, 0.62, 0.3, 0.46] },
    { at: [575, 680, 120, 60], sizes: [0.36, 0.5, 0.3, 0.6, 0.34], tails: [[3, 1, 0.2]] },
    { at: [330, 680, 135, 76], sizes: [0.3, 0.44, 0.7, 0.32, 0.5], tails: [[2, 1, 1.1]] },
  ]);
  // The whole flank behind the sails leans into shade.
  const flank = context.createLinearGradient(1050, 700, 1560, 480);
  flank.addColorStop(0, 'rgba(96,138,206,0.62)');
  flank.addColorStop(1, 'rgba(130,170,224,0)');
  context.globalCompositeOperation = 'source-atop';
  context.fillStyle = flank;
  context.fillRect(1000, 0, 700, 768);
  // The feet dissolve into the haze over the horizon.
  const haze = context.createLinearGradient(0, 768 - 170, 0, 768 - 40);
  haze.addColorStop(0, 'rgba(0,0,0,0)');
  haze.addColorStop(1, 'rgba(0,0,0,1)');
  context.globalCompositeOperation = 'destination-out';
  context.fillStyle = haze;
  context.fillRect(0, 768 - 170, 2048, 170);
  context.globalCompositeOperation = 'source-over';
}

// --- Land -------------------------------------------------------------------

// Painted 1024 x 128, the lowest third of the sky, as three masks, one per colour channel: far range, near range, pine headland
// (half strength for the land, full strength for the trees). The shader gives them colour and mist.
export function paintLand(context) {
  const next = random(5);
  context.translate(0, -256);
  context.fillStyle = '#000';
  context.fillRect(0, 0, 1024, 384);
  const ridge = (color, points) => {
    context.fillStyle = color;
    context.beginPath();
    context.moveTo(points[0][0], 384);
    points.forEach(([x, y], index) => {
      if (!index) { context.lineTo(x, y); return; }
      // Broken slopes: small uneven steps between the peaks that were placed by hand.
      const [ax, ay] = points[index - 1], steps = Math.max(2, Math.round(Math.abs(x - ax) / 7));
      for (let step = 1; step <= steps; step++) {
        const t = step / steps, sag = Math.sin(t * Math.PI) * Math.abs(y - ay) * 0.16;
        context.lineTo(ax + (x - ax) * t, ay + (y - ay) * t + sag + (step < steps ? (next() - 0.5) * 3.4 : 0));
      }
    });
    context.lineTo(points.at(-1)[0], 384);
    context.fill();
  };
  context.globalCompositeOperation = 'lighter';
  ridge('#f00', [[40, 372], [120, 334], [168, 318], [196, 326], [262, 292], [284, 303], [330, 334], [372, 322], [470, 366], [560, 384]]);
  ridge('#0f0', [[90, 384], [180, 352], [222, 336], [262, 350], [330, 326], [352, 317], [392, 344], [430, 352], [520, 384]]);
  context.globalCompositeOperation = 'source-over';
  ridge('#000080', [[-10, 350], [60, 352], [120, 345], [176, 341], [214, 338], [228, 343], [234, 362], [246, 384]]);
  // Wind-bent pines: a leaning trunk and flat pads of foliage, seen only as shapes.
  for (const [x, y, size, lean] of [[74, 353, 20, 0.35], [96, 350, 14, 0.2], [142, 345, 25, 0.5], [160, 344, 15, -0.2], [186, 342, 19, 0.45], [210, 340, 28, 0.6], [222, 342, 13, 0.7]]) {
    const top = [x + lean * size, y - size];
    stroke(context, [[x, y + 2], [x + lean * size * 0.15, y - size * 0.4], top], t => size * 0.13 * (1 - t * 0.5), '#00f');
    context.fillStyle = '#00f';
    for (const [dx, dy, width] of [[0.1, 0, 0.42], [-0.32, 0.26, 0.36], [0.3, 0.36, 0.44], [-0.1, 0.52, 0.3]]) {
      context.beginPath();
      context.ellipse(top[0] + dx * size, top[1] + dy * size, width * size, size * 0.12, -0.08, 0, TAU);
      context.fill();
    }
  }
}

// --- Paper ------------------------------------------------------------------

// Washi: fine speckle and a few long fibres around middle grey, 256 x 256, repeating.
export function paintPaper(context) {
  const next = random(77), pixels = context.createImageData(256, 256);
  for (let index = 0; index < pixels.data.length; index += 4) {
    const value = 128 + (next() + next() + next() - 1.5) * 62;
    pixels.data.set([value, value, value, 255], index);
  }
  context.putImageData(pixels, 0, 0);
  context.lineCap = 'round';
  for (let fibre = 0; fibre < 80; fibre++) {
    const x = next() * 256, y = next() * 256, angle = next() * TAU, length = 8 + next() * 22, bend = (next() - 0.5) * 14;
    context.strokeStyle = next() < 0.65 ? 'rgba(235,235,235,0.5)' : 'rgba(60,60,60,0.3)';
    context.lineWidth = 0.5 + next() * 0.7;
    // Drawn again one tile over in each direction, so fibres continue across the seams.
    for (const ox of [-256, 0, 256]) for (const oy of [-256, 0, 256]) {
      context.beginPath();
      context.moveTo(x + ox, y + oy);
      context.quadraticCurveTo(x + ox + Math.cos(angle) * length / 2 - Math.sin(angle) * bend, y + oy + Math.sin(angle) * length / 2 + Math.cos(angle) * bend, x + ox + Math.cos(angle) * length, y + oy + Math.sin(angle) * length);
      context.stroke();
    }
  }
}

// --- Claw foam --------------------------------------------------------------

// Splashes that break into hooked fingers, all bending to the right: a long low one (512 x 192), then a small one (256 x 192).
export function paintClaws(context) {
  const INK = '#1b3f86', FOAM = '#fffcf2', SHADE = '#bfe3ec';
  // A hook: starts along `angle` and bends more and more sharply to the right.
  const hook = (x, y, angle, length, bend) => {
    const points = [[x, y]];
    let heading = angle;
    for (let step = 0; step < 22; step++) {
      heading += bend * (0.35 + 1.3 * (step / 22) ** 1.4) / 22;
      points.push([points.at(-1)[0] + Math.cos(heading) * length / 22, points.at(-1)[1] + Math.sin(heading) * length / 22]);
    }
    return points;
  };
  // `lip` is the upper edge from foot to foot; a finger is [x, y, angle, length, width, bend]; `line` is the ink width.
  const splash = (left, { feet, lip, fingers, drops, line }) => {
    const shapes = fingers.map(([x, y, angle, length, width, bend]) => ({ points: hook(left + x, y, angle, length, bend), width }));
    const body = () => {
      context.beginPath();
      context.moveTo(left + feet[0], 196);
      lip.forEach(([cx, cy, x, y]) => context.quadraticCurveTo(left + cx, cy, left + x, y));
      context.lineTo(left + feet[1], 196);
      context.closePath();
    };
    const taper = (width, extra) => t => width * (1 - t) ** 0.62 * (1 + 0.25 * Math.sin(t * 5)) + extra * (1 - t * 0.45);
    context.fillStyle = context.strokeStyle = INK;
    context.lineWidth = line;
    context.lineJoin = 'round';
    body();
    context.stroke();
    for (const { points, width } of shapes) stroke(context, points, taper(width, line), INK);
    context.fillStyle = FOAM;
    body();
    context.fill();
    for (const { points, width } of shapes) stroke(context, points, taper(width, 0), FOAM);
    // One shade tone, and a few lines that follow the sweep of the water.
    context.save();
    body();
    context.clip();
    const shade = context.createLinearGradient(0, 118, 0, 192);
    shade.addColorStop(0, 'rgba(191,227,236,0)');
    shade.addColorStop(1, SHADE);
    context.fillStyle = shade;
    context.fillRect(left, 60, 512, 132);
    context.restore();
    for (const { points, width } of shapes) {
      const root = points.slice(0, 11).map(([x, y]) => [x + width * 0.18, y + width * 0.3]);
      stroke(context, [[root[0][0] - line * 2, 190], ...root], t => line * 0.4 * Math.sin(Math.PI * Math.min(1, t * 1.02)) + 0.2, '#6fa9cf');
    }
    for (const [x, y, r] of drops) {
      for (const [color, size] of [[INK, r + line / 3], [FOAM, r]]) {
        context.fillStyle = color;
        context.beginPath();
        context.ellipse(left + x, y, size, size * 0.86, 0.5, 0, TAU);
        context.fill();
      }
    }
  };
  splash(0, {
    feet: [12, 500], line: 13,
    lip: [[34, 120, 84, 100], [140, 78, 196, 104], [250, 128, 312, 146], [400, 168, 500, 190]],
    fingers: [[70, 116, -1.25, 82, 24, 2.7], [122, 104, -1.0, 168, 34, 2.9], [196, 116, -0.75, 122, 28, 2.8], [262, 140, -0.6, 132, 26, 2.7], [350, 164, -0.45, 70, 20, 2.4]],
    drops: [[330, 60, 9], [392, 96, 7], [448, 132, 6]],
  });
  splash(512, {
    feet: [14, 212], line: 11,
    lip: [[22, 168, 42, 150], [70, 114, 110, 118], [148, 124, 172, 160], [190, 180, 212, 190]],
    fingers: [[48, 150, -1.6, 58, 15, 2.5], [80, 130, -1.3, 104, 22, 3.0], [124, 134, -0.85, 92, 20, 3.0], [166, 160, -0.3, 54, 15, 2.6]],
    drops: [[200, 74, 6], [226, 104, 7]],
  });
}
