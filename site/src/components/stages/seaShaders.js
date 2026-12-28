// Shaders of the sea stage. They mix and write sRGB values directly, like printing inks, so the hex colours of the palette
// arrive on screen unchanged; none of them uses three's lights or colour conversion.

const COMMON = `
  float hash(float n) { return fract(sin(n * 91.345) * 47453.5453); }`;

// ---------------------------------------------------------------------------
// Sky, clouds, land and mist in one opaque plane, 48 x 18 units, its lower edge on the horizon.
export const SKY_VERTEX = `
  varying vec2 vPlace;
  void main() { vPlace = vec2(position.x, uv.y * 18.0); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
export const SKY_FRAGMENT = `
  uniform float time; uniform float aspect; uniform sampler2D clouds; uniform sampler2D land; uniform sampler2D paper; uniform float grit;
  varying vec2 vPlace;
  ${COMMON}
  vec3 bokashi(float y) {
    vec3 c = mix(vec3(0.071, 0.200, 0.498), vec3(0.106, 0.361, 0.733), smoothstep(0.02, 0.15, y));
    c = mix(c, vec3(0.243, 0.624, 0.878), smoothstep(0.11, 0.31, y));
    c = mix(c, vec3(0.608, 0.847, 0.902), smoothstep(0.28, 0.45, y));
    c = mix(c, vec3(0.984, 0.902, 0.776), smoothstep(0.41, 0.54, y));
    return mix(c, vec3(1.0, 0.725, 0.627), smoothstep(0.52, 0.62, y));
  }
  // A printed mist band: rounded ends, a crisp upper edge, a lower edge that fades out.
  float band(vec2 p, vec2 centre, vec2 size) {
    p -= centre;
    float edge = size.y - length(vec2(max(abs(p.x) - size.x + size.y, 0.0), p.y));
    return smoothstep(0.0, fwidth(p.y) * 1.5, edge) * smoothstep(-size.y, size.y * 0.35, p.y);
  }
  void main() {
    vec2 p = vPlace;
    float grain = texture2D(paper, gl_FragCoord.xy / 256.0).r - 0.5;
    float y = 0.62 - p.y * 0.0369; // share of the picture, from the top
    float wipe = sin(p.x * 0.31 + 0.8) * 0.5 + sin(p.x * 0.83 + 2.1) * 0.3 + (texture2D(paper, vec2(p.x * 0.004, p.y * 0.11)).r - 0.5) * 1.6;
    vec3 color = bokashi(y + wipe * 0.012);

    vec4 ground = texture2D(land, vec2(p.x / 48.0 + 0.5, p.y / 6.0));
    float inLand = step(p.y, 5.9), foot = smoothstep(0.1, 2.3, p.y);
    color = mix(color, mix(vec3(0.70, 0.80, 0.88), vec3(0.58, 0.72, 0.86), foot), smoothstep(0.3, 0.7, ground.r) * inLand * (0.25 + 0.7 * foot));
    color = mix(color, mix(vec3(0.74, 0.80, 0.86), vec3(0.42, 0.60, 0.78), foot), smoothstep(0.3, 0.7, ground.g) * inLand * (0.2 + 0.75 * foot));

    float slow = time * 0.0898; // one swing in 70 s
    vec3 mist = vec3(1.0, 0.945, 0.863);
    float veil = max(band(p, vec2(-9.0 + 0.6 * sin(slow), 1.25), vec2(5.2, 0.34)), band(p, vec2(-5.6 + 0.6 * sin(slow), 0.88), vec2(4.2, 0.30)));
    color = mix(color, mist, veil * 0.78);

    // Each cloud drifts by itself; the sky between them is empty, so the cut at x = -5.8 is never seen.
    // In a narrow picture the great cloud moves in, or its peak would be cut off by the edge.
    float narrow = 1.0 - smoothstep(1.0, 1.5, aspect), shift = -4.0 * narrow;
    float drift = p.x < -5.8 ? 0.5 * sin(time * 0.0785 + 1.0) : shift + 0.35 * sin(time * 0.0698);
    vec4 cloud = texture2D(clouds, vec2((p.x - drift) / 48.0 + 0.5, p.y / 18.0)); // premultiplied
    // There it also stands behind the edge of the main sail, which needs shade to stay readable.
    cloud.rgb = mix(cloud.rgb, vec3(0.50, 0.66, 0.87) * cloud.a, narrow * 0.62 * step(-5.8, p.x) * (1.0 - smoothstep(4.8, 8.2, p.x)));
    color = color * (1.0 - cloud.a) + cloud.rgb;

    float base = max(band(p, vec2(9.5 + shift - 0.6 * sin(slow), 1.5), vec2(7.6, 0.42)), band(p, vec2(5.4 + shift - 0.6 * sin(slow), 0.95), vec2(5.0, 0.36)));
    color = mix(color, mist, base * 0.8);

    float shore = smoothstep(0.2, 0.42, ground.b) * inLand, pine = smoothstep(0.62, 0.85, ground.b) * inLand;
    color = mix(color, mix(vec3(0.60, 0.74, 0.80), vec3(0.31, 0.525, 0.65), smoothstep(0.1, 1.7, p.y)), shore);
    color = mix(color, vec3(0.141, 0.341, 0.478), pine * 0.92);

    color += grain * 0.07 * grit;
    color += (hash(dot(gl_FragCoord.xy, vec2(0.129, 0.782))) - 0.5) / 255.0;
    gl_FragColor = vec4(color, 1.0);
  }`;

// ---------------------------------------------------------------------------
// The water: overlapping rows of swell, like stage waves cut from paper, spaced by the logarithm of the distance so that
// they crowd towards the horizon and never shimmer. Foam is laid out around the hull in the ship's own coordinates.
export const WATER_VERTEX = `
  varying vec3 vWorld;
  void main() { vec4 world = modelMatrix * vec4(position, 1.0); vWorld = world.xyz; gl_Position = projectionMatrix * viewMatrix * world; }`;
export const WATER_FRAGMENT = `
  uniform float time; uniform float heading; uniform float eye; uniform float afloat; uniform sampler2D paper; uniform float grit;
  varying vec3 vWorld;
  ${COMMON}
  vec2 slope(vec2 p) { float a = hash(dot(p, vec2(1.0, 57.0))) * 6.2832; return vec2(cos(a), sin(a)); }
  float noise(vec2 p) { // gradient noise, about -0.7 to 0.7
    vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
    return mix(mix(dot(slope(i), f), dot(slope(i + vec2(1, 0)), f - vec2(1, 0)), u.x),
               mix(dot(slope(i + vec2(0, 1)), f - vec2(0, 1)), dot(slope(i + vec2(1, 1)), f - vec2(1, 1)), u.x), u.y);
  }
  const float ROWS = 2.8; // rows each time the distance doubles
  // Height of the crest of row 'id' above its own base line, 0 to 1.
  float crest(float x, float id) {
    float away = exp2(id / ROWS);
    float s = x / pow(away, 0.78) * 4.2 + hash(id) * 40.0 + time * (0.10 + 0.08 * hash(id + 7.0));
    float a = 0.5 + 0.5 * sin(s + 0.45 * sin(s + 0.6)), b = 0.5 + 0.5 * sin(s * 0.43 + hash(id + 3.0) * 6.0);
    return a * a * (0.5 + 0.5 * b) + 0.10 * sin(s * 2.3 + 1.0) * a;
  }
  void main() {
    float d = max(eye - vWorld.z, 0.5), grain = texture2D(paper, gl_FragCoord.xy / 256.0).r - 0.5;
    float depth = log2(d);
    vec3 color = mix(vec3(0.071, 0.325, 0.624), vec3(0.110, 0.510, 0.776), smoothstep(1.3, 2.75, depth));
    color = mix(color, vec3(0.310, 0.749, 0.839), smoothstep(2.6, 4.1, depth));
    color = mix(color, vec3(0.749, 0.914, 0.878), smoothstep(4.0, 5.6, depth));
    color = mix(color, vec3(1.0, 0.80, 0.70), smoothstep(5.0, 7.5, depth) * 0.45);

    // The frontmost row whose crest rises above this pixel is the one we see.
    float r = depth * ROWS + time * -0.05, pixel = fwidth(depth) * ROWS;
    float id = floor(r) - 1.0, under = 0.0, behind = -9.0, p = 0.0, q = 0.0;
    const float AMP = 1.7;
    for (int i = 0; i < 3; i++) {
      q = p; p = crest(vWorld.x, id);
      under = id + AMP * p - r;
      if (under > 0.0) break;
      behind = under; id += 1.0;
    }
    float near = 1.0 - smoothstep(0.10, 0.28, pixel);
    float lens = smoothstep(0.28, 0.62, p), front = smoothstep(0.28, 0.62, q);
    float aa = pixel * 0.7;
    vec3 body = color;
    float hollow = near * 0.8 * front * smoothstep(-0.75, 0.0, behind); // shade wiped upwards from the crest in front
    body = mix(body, vec3(0.075, 0.227, 0.510), hollow);
    float face = 1.0 - smoothstep(0.46 * lens - aa, 0.46 * lens + aa, under);
    body = mix(body, mix(vec3(0.247, 0.725, 0.847), color, 0.25), face * lens * near);
    float lip = 1.0 - smoothstep(0.2 * lens - aa, 0.2 * lens + aa, under);
    body = mix(body, vec3(0.455, 0.878, 0.824), lip * smoothstep(0.5, 0.9, p) * near);
    float cap = 0.13 * smoothstep(0.62, 0.95, p);
    body = mix(body, vec3(1.0, 0.988, 0.949), (1.0 - smoothstep(cap - aa, cap + aa, under)) * step(0.01, cap) * near);
    // Printed lines that repeat the crest below it, thick in the middle and gone at the ends.
    float beat = under * 3.4 - 1.95, thick = 0.13 * smoothstep(0.35, 0.8, p);
    float rule = (1.0 - smoothstep(thick - aa * 2.0, thick + aa * 2.0, abs(fract(beat) - 0.5))) * step(0.0, beat) * step(beat, 2.0);
    body = mix(body, vec3(0.059, 0.184, 0.431), rule * smoothstep(0.35, 0.7, p) * 0.75 * (1.0 - smoothstep(0.08, 0.17, pixel)));
    vec3 deep = mix(color, vec3(0.075, 0.227, 0.510), hollow);
    color = mix(deep, body, smoothstep(0.0, aa * 2.0, under)); // softens the upper edge of the row

    if (abs(vWorld.x) < 8.0 && vWorld.z > -8.0) {
      float c = cos(heading), s = sin(heading), beatTime = floor(time * 8.0) / 8.0;
      vec2 l = vec2(vWorld.x * c - vWorld.z * s, vWorld.x * s + vWorld.z * c); // y runs from stern to bow
      float g = pow(pow(abs(l.x) / 0.62, 2.5) + pow(abs(l.y + 0.08) / 1.14, 2.5), 0.4), e = (g - 1.0) * 0.75;
      // Seen this low, foam lying in front of the hull has to be wider to show at all.
      float reach = 1.0 + 1.6 * smoothstep(-0.2, 0.9, vWorld.z);
      float n = noise(vec2(l.x * 2.6, l.y * 2.0 + beatTime * 0.9) + 3.0), m = noise(vec2(l.x * 5.5 - 9.0, l.y * 4.2 + beatTime * 1.6));
      float aa2 = clamp(fwidth(e) * 0.8, 0.004, 0.3), soft = clamp(fwidth(n) * 2.0, 0.06, 0.6);
      color = mix(color, vec3(0.063, 0.173, 0.420), 0.72 * (1.0 - smoothstep(0.02, 0.34 * reach, e - 0.05 * n)));

      float back = 0.95 - l.y; // distance aft of the bow
      float arm = abs(l.x) - (0.44 + 0.52 * back), taper = clamp(1.0 - back / 3.2, 0.0, 1.0) * step(0.0, back);
      float wide = 0.48 * reach * taper * (0.8 + 0.6 * n);
      float bow = smoothstep(-wide - aa2, -wide + aa2, arm) * (1.0 - smoothstep(-aa2, aa2, arm)) * step(0.01, taper);
      float hug = smoothstep(0.0, aa2, e) * (1.0 - smoothstep(-aa2, aa2, e - (0.05 + 0.13 * reach * smoothstep(-0.12, 0.3, n))));

      float aft = -1.0 - l.y, half_ = 0.34 + 0.2 * max(aft, 0.0), across = abs(l.x) / half_;
      float lace = smoothstep(-soft, soft, 0.30 + n * 0.8 + m * 0.9 - aft * 0.10 - 0.35 * across + 0.5 * smoothstep(0.55, 0.95, across));
      // Far behind the ship the lace draws out into three thin streaks.
      float side = l.x / half_, fine = clamp(fwidth(side), 0.02, 0.4), thin = 0.15 * clamp(1.0 - (aft - 2.0) / 4.0, 0.0, 1.0);
      float streak = 1.0 - smoothstep(thin - fine, thin + fine, min(min(abs(side + 0.78), abs(side + 0.05)), abs(side - 0.7)));
      lace = mix(lace, streak * step(0.001, thin), smoothstep(1.8, 3.2, aft));
      // During the celebration spin the stern swings towards us; a wake across the foreground would hide everything.
      float wake = smoothstep(0.1, 0.55, c) * step(0.0, aft) * (1.0 - smoothstep(0.92, 1.0, across + n * 0.25)) * (1.0 - smoothstep(4.0, 6.0, aft));
      float foam = max(max(bow, hug * 0.98), wake * lace) * afloat;
      float teal = max(max(1.0 - smoothstep(0.0, 0.5 * reach, abs(arm + 0.1)) , 0.0) * taper, wake) * afloat;
      color = mix(color, vec3(0.455, 0.878, 0.824), teal * 0.55);
      color = mix(color, mix(vec3(0.749, 0.890, 0.925), vec3(1.0, 0.988, 0.949), smoothstep(-0.35, 0.05, m)), foam);
      float below = bow * smoothstep(-0.35, 0.0, arm / max(wide, 0.01)) * afloat; // the blade's outer edge, in shade
      color = mix(color, vec3(0.749, 0.890, 0.925), below);
    }

    // Sun glints: a few flat lozenges below the sun.
    vec2 cell = vec2(vWorld.x / d * 26.0, depth * 9.0), at = fract(cell) - 0.5; cell = floor(cell);
    float spark = step(0.86, hash(cell.x + cell.y * 31.0)) * smoothstep(3.0, 5.0, cell.x) * (1.0 - smoothstep(12.0, 15.0, cell.x)) * smoothstep(2.7, 3.2, depth) * (1.0 - smoothstep(4.6, 5.2, depth));
    float shine = 0.5 + 0.5 * sin(time * 1.7 + hash(cell.x * 3.0 + cell.y) * 6.28);
    color = mix(color, vec3(1.0, 0.953, 0.812), spark * step(abs(at.x) * 0.9 + abs(at.y) * 1.3, 0.42 * shine) * 0.9);

    gl_FragColor = vec4(color + grain * 0.07 * grit, 1.0);
  }`;

// ---------------------------------------------------------------------------
// The low swell between us and the ship: a strip whose top edge undulates.
export const SWELL_VERTEX = `
  varying vec2 vPlace;
  void main() { vPlace = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
export const SWELL_FRAGMENT = `
  uniform float time; uniform sampler2D paper; uniform float grit;
  varying vec2 vPlace;
  ${COMMON}
  void main() {
    float x = vPlace.x, step8 = floor(time * 8.0) / 8.0, from = x + 0.7;
    // One long back rising from the left and a shorter face falling to the right, over a gentle roll.
    float hill = exp(-from * from / (from < 0.0 ? 0.9 : 0.42)), roll = 0.5 + 0.5 * sin(x * 2.1 + 0.6);
    float top = -0.10 + 0.24 * hill + 0.05 * roll, under = top - vPlace.y, px = fwidth(vPlace.y);
    if (under < -px) discard;
    float down = under / (top + 0.36); // 0 at the lip, 1 at the lower edge of the picture: lines drawn at equal shares fan out
    vec3 color = mix(vec3(0.11, 0.46, 0.74), vec3(0.063, 0.173, 0.420), smoothstep(0.02, 0.62, down));
    float lit = 0.17 * smoothstep(0.05, 0.8, hill + 0.25 * roll), aa = fwidth(down) * 0.7;
    color = mix(color, vec3(0.247, 0.725, 0.847), 1.0 - smoothstep(lit - aa, lit + aa, down));
    for (int i = 0; i < 3; i++) {
      float k = float(i), along = i == 0 ? (x + 0.75) / 0.8 : i == 1 ? (x - 0.15) / 0.62 : (x + 0.35) / 0.7;
      float wide = 0.017 * max(1.0 - along * along, 0.0);
      color = mix(color, vec3(0.247, 0.561, 0.784), (1.0 - smoothstep(wide - aa, wide + aa, abs(down - 0.27 - k * (0.09 + 0.02 * k) - 0.015 * sin(x * 1.3 + k * 2.0)))) * step(0.001, wide) * 0.6);
    }
    float lip = (0.006 + 0.022 * hill) * (0.75 + 0.35 * sin(x * 21.0 + sin(x * 8.0) * 2.0 + step8));
    // Solid foam only around the top; a few dashes further out and none in front of the bow.
    lip *= max(1.0 - smoothstep(0.45, 0.62, abs(from)), smoothstep(0.25, 0.8, sin(x * 19.0 + 0.5)) * (1.0 - smoothstep(0.25, 0.45, x)));
    color = mix(color, vec3(1.0, 0.988, 0.949), (1.0 - smoothstep(lip - px * 0.5, lip + px * 0.5, under)) * smoothstep(0.0, 0.003, lip));
    color += (texture2D(paper, gl_FragCoord.xy / 256.0).r - 0.5) * 0.07 * grit;
    gl_FragColor = vec4(color, smoothstep(-px, 0.0, under));
  }`;

// ---------------------------------------------------------------------------
// Splash cards. 'place' is the foot of the card, either in the ship's coordinates or, when look.w is 1, in the world.
export const CLAW_VERTEX = `
  attribute vec3 place; attribute vec4 look; attribute vec2 crop; // look: signed width, height, phase, fixed to the world; crop: part of the picture
  uniform float time; uniform float heading; uniform float level; uniform vec3 sway;
  varying vec2 vUv;
  void main() {
    float step8 = floor(time * 8.0) / 8.0, rise = 0.5 + 0.5 * sin(step8 * 2.856 + look.z);
    float c = cos(heading), s = sin(heading);
    vec3 foot = look.w > 0.5 ? place + sway : vec3(place.x * c + place.z * s, level + place.y, -place.x * s + place.z * c);
    // Spray is thrown aft, so the ship's own cards turn over when the bow swings to the other side.
    vec2 size = vec2(look.x * (look.w > 0.5 ? 1.0 : clamp(s * 3.0, -1.0, 1.0)), look.y * (0.75 + 0.25 * rise));
    vec3 corner = foot + vec3((position.x + 0.08 * rise * uv.y) * size.x, uv.y * size.y, 0.0);
    vUv = vec2(crop.x + uv.x * crop.y, uv.y);
    gl_Position = projectionMatrix * viewMatrix * vec4(corner, 1.0);
  }`;
export const CLAW_FRAGMENT = `
  uniform sampler2D claws; varying vec2 vUv;
  void main() {
    vec4 ink = texture2D(claws, vUv); // premultiplied
    ink *= smoothstep(0.0, 0.12, vUv.y); // the foot melts into the foam on the water
    if (ink.a < 0.01) discard;
    gl_FragColor = ink;
  }`;

// ---------------------------------------------------------------------------
// Petals fall from the upper right to the lower left; the vertex shader moves them, so nothing is updated per frame.
export const PETAL_VERTEX = `
  attribute vec4 seed; // start of the path 0..1, height, depth, size
  uniform float time; uniform float aspect; uniform float eye;
  varying vec2 vUv; varying float vShade;
  ${COMMON}
  void main() {
    float speed = 0.135 + 0.055 * hash(seed.x * 9.0), path = fract(seed.x + time * speed), away = eye - seed.z;
    float half_ = 0.287 * away;
    vec3 centre = vec3((1.25 - 2.5 * path) * half_ * aspect, 0.0, seed.z);
    centre.y = 1.18 + half_ * (seed.y - path * 0.75) + 0.10 * sin(time * 1.3 + seed.x * 20.0);
    float turn = time * (0.8 + seed.y) + seed.x * 30.0, flip = time * 1.7 + seed.x * 50.0;
    vec2 p = position.xy * vec2(1.0, 0.45 + 0.55 * abs(cos(flip))) * seed.w * away;
    vShade = step(0.0, cos(flip)); vUv = uv * 2.0 - 1.0;
    centre.xy += vec2(p.x * cos(turn) - p.y * sin(turn), p.x * sin(turn) + p.y * cos(turn));
    gl_Position = projectionMatrix * viewMatrix * vec4(centre, 1.0);
  }`;
export const PETAL_FRAGMENT = `
  varying vec2 vUv; varying float vShade;
  void main() {
    // Two arcs meet at the stem; a notch is cut from the wide end.
    float t = vUv.y * 0.5 + 0.5, wide = 0.62 * pow(t, 0.6) * sqrt(max(1.0 - t * t * t * t, 0.0)) * 1.25;
    float shape = min(wide - abs(vUv.x), 0.95 - t + abs(vUv.x) * 0.9);
    float alpha = smoothstep(0.0, fwidth(shape) * 1.2, shape);
    if (alpha < 0.01) discard;
    vec3 color = mix(vec3(0.949, 0.549, 0.639), vec3(1.0, 0.788, 0.824), clamp(vShade * 0.75 + step(0.0, vUv.x) * 0.35, 0.0, 1.0));
    gl_FragColor = vec4(color, alpha);
  }`;

// ---------------------------------------------------------------------------
// The ship's brush line: its own shape drawn once more in indigo, pushed outwards on screen and back in depth, so it only
// shows where the ship ends or steps back. 'outward' is the smoothed normal.
export const INK_VERTEX = `
  attribute vec3 outward;
  uniform vec2 pixel; // size of a CSS pixel in clip space
  uniform vec2 range; uniform float push; // thinnest and widest line in pixels; how far back it lies
  void main() {
    vec4 view = modelViewMatrix * vec4(position, 1.0);
    vec3 normal = normalize(normalMatrix * outward);
    vec4 clip = projectionMatrix * view, back = projectionMatrix * (view - vec4(0.0, 0.0, push, 0.0));
    vec3 q = position * 0.0022;
    float brush = 0.5 + 0.25 * sin(q.x * 2.1 + q.y * 1.7) + 0.25 * sin(q.y * 2.9 - q.z * 2.3 + 1.0);
    float width = mix(range.x, range.y, brush) * (1.0 + 0.25 * max(0.0, dot(normal.xy, vec2(-0.7, -0.7))));
    vec2 way = normal.xy / max(length(normal.xy), 0.2);
    gl_Position = vec4(clip.xy + way * width * pixel * clip.w, back.z / back.w * clip.w, clip.w);
  }`;
export const INK_FRAGMENT = `void main() { gl_FragColor = vec4(0.078, 0.133, 0.310, 1.0); }`;
