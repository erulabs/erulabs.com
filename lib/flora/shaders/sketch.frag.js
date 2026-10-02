import { NOISE_GLSL } from './noise.glsl.js'

// Coloured pencil, laid down in short strokes.
//
// The strokes live in each organ's own surface coordinates (vUV, in bind-space
// pixels: along the organ, then across it), so they follow the form the way an
// illustrator's do -- radiating up a petal from its throat, slanting out from a
// leaf's midrib -- and they travel with the plant as it sways instead of
// swimming over it. Only the paper tooth stays in screen space, because that
// belongs to the paper.
//
// Tone decides how many strokes land, never how dark one is: each stroke has
// its own threshold, and a darker region is simply one where more of them clear
// it. A second, cooler pencil cross-hatches the shadows on top.
export const SKETCH_FRAG = /* glsl */ `
precision highp float;

${NOISE_GLSL}

uniform vec3 uPaper;
uniform vec3 uKeyDir;
uniform vec3 uFillDir;
uniform float uBlushAmount;
uniform float uBlushSpread;
uniform float uFoliageAmount;
uniform float uPixelRatio;
uniform float uScale;
uniform float uStrokeScale;
uniform float uTime;
uniform float uBoilHz;
uniform float uStrokeBoil;

varying vec3 vHSV;
varying vec3 vNormalView;
varying float vParam;
varying float vKind;
varying float vAO;
varying float vHatchSeed;
varying float vArc;
varying float vAcross;
varying vec2 vUV;
varying vec3 vAccent;
varying vec4 vStyle;

// One family of short parallel strokes. Rows run across 'ang'; each row is cut
// into dashes of jittered length with their own pressure, lean and threshold.
float strokes(vec2 uv, float ang, float spacing, float len, float tone, float seed) {
  float c = cos(ang);
  float s = sin(ang);
  float a = c * uv.x + s * uv.y;
  float b = -s * uv.x + c * uv.y;
  float rowF = b / spacing;
  float row = floor(rowF);
  float pitch = len * 1.3;
  float aF = (a + hash21(vec2(row, seed)) * pitch * 5.0) / pitch;
  float cell = floor(aF);
  float h1 = hash21(vec2(cell, row + seed * 3.7));
  float h2 = hash21(vec2(row - seed, cell * 1.31 + 0.5));
  float t = fract(aF) / mix(0.6, 0.92, h1);
  float inside = 1.0 - smoothstep(0.9, 1.0, t);
  // Each stroke wanders off its row a little and leans as it goes.
  float centre = 0.5 + (h2 - 0.5) * 0.34 + (t - 0.5) * (h1 - 0.5) * 0.36;
  float d = abs(fract(rowF) - centre) * spacing;
  float press = sin(3.14159 * clamp(t, 0.0, 1.0));
  float w = spacing * mix(0.2, 0.33, h2) * (0.35 + 0.65 * sqrt(press));
  float aa = max(fwidth(b), 1e-3) * 0.75;
  float body = (1.0 - smoothstep(w - aa, w + aa, d)) * inside;
  float thresh = hash21(vec2(cell + seed * 5.1, row * 0.73 + 2.0));
  // Light tone is light pressure as well as fewer strokes. Thresholding alone
  // gives a pale petal a few full-strength dashes scattered like rain.
  float pressure = mix(0.4, 1.0, smoothstep(0.1, 0.8, tone));
  return body * smoothstep(thresh * 0.85 - 0.1, thresh * 0.85 + 0.05, tone) * mix(0.7, 1.0, h1) * pressure;
}

// Tiny marks in every direction: pollen, florets, a protea's silk.
float stipple(vec2 uv, float cell, float tone, float seed) {
  vec2 g = uv / cell;
  vec2 id = floor(g);
  vec2 f = fract(g);
  float h = hash21(id + seed);
  float h2 = hash21(id * 1.7 + seed + 4.0);
  vec2 ctr = vec2(h, h2) * 0.56 + 0.22;
  float ang = h * 6.2832;
  vec2 dir = vec2(cos(ang), sin(ang));
  vec2 q = f - ctr;
  float along = dot(q, dir);
  float across = dot(q, vec2(-dir.y, dir.x));
  float dd = length(vec2(max(abs(along) - 0.16, 0.0), across)) * cell;
  float r = mix(0.45, 0.85, h2);
  float aa = max(fwidth(uv.x), 1e-3) * 0.75;
  float mark = 1.0 - smoothstep(r - aa, r + aa, dd);
  float thresh = hash21(id * 2.3 + seed * 1.1);
  return mark * smoothstep(thresh - 0.08, thresh + 0.04, tone);
}

// Leopard spots for an orchid lip, a tiger lily's throat.
float spots(vec2 uv, float cell, float density) {
  vec2 g = uv / cell;
  vec2 id = floor(g);
  float h = hash21(id + 7.0);
  float h2 = hash21(id * 1.3 + 3.0);
  vec2 ctr = vec2(h, h2) * 0.5 + 0.25;
  float r = mix(0.12, 0.3, hash21(id * 2.1)) * cell;
  float d = length((fract(g) - ctr) * cell * vec2(1.0, 1.35));
  float aa = max(fwidth(uv.x), 1e-3) * 0.75;
  return (1.0 - smoothstep(r - aa, r + aa, d)) * step(hash21(id * 4.7 + 1.0), density);
}

void main() {
  vec3 N = normalize(vNormalView);
  float backFace = gl_FrontFacing ? 0.0 : 1.0;
  if (backFace > 0.5) N = -N;

  // Paper tooth, in CSS pixels so the grain looks the same on a retina display.
  // Pencil only catches the high points of it.
  vec2 sp = gl_FragCoord.xy / uPixelRatio;
  float tooth = vnoise(sp * 0.90) * 0.55 + vnoise(sp * 2.70) * 0.30 + vnoise(sp * 6.10) * 0.15;
  float stick = smoothstep(0.24, 0.7, tooth);
  float grain = mix(0.55, 1.0, stick);

  float key = dot(N, uKeyDir) * 0.5 + 0.5;
  float fill = dot(N, uFillDir) * 0.5 + 0.5;
  float lum = clamp(key * 0.72 + fill * 0.28, 0.0, 1.0);
  lum *= mix(0.62, 1.0, vAO);
  float shade = clamp(1.0 - lum, 0.0, 1.0);
  float grazing = pow(1.0 - abs(N.z), 2.0);

  // KIND_STEM = 0, KIND_LEAF = 1, KIND_PETAL = 2, KIND_RECEPTACLE = 3, KIND_STAMEN = 4.
  float isStem = 1.0 - step(0.5, abs(vKind));
  float isLeaf = 1.0 - step(0.5, abs(vKind - 1.0));
  float isPetal = 1.0 - step(0.5, abs(vKind - 2.0));
  float isReceptacle = 1.0 - step(0.5, abs(vKind - 3.0));
  float isStamen = 1.0 - step(0.5, abs(vKind - 4.0));
  float mode = vStyle.w;
  float isStipple = (1.0 - step(0.5, abs(mode - 1.0))) + isReceptacle;
  float isThreads = 1.0 - step(0.5, abs(mode - 2.0));
  float isGlossy = 1.0 - step(0.5, abs(mode - 3.0));

  // Which hand-drawn take this frame is. Strokes shift a pixel or two and lean a
  // hair between takes -- the same drawing, redrawn, not a new one.
  float take = mod(floor(uTime * uBoilHz), 4.0);
  vec2 jit = (vec2(hash21(vec2(take, 3.1)), hash21(vec2(take, 7.7))) - 0.5) * 2.4 * uStrokeBoil;
  float lean = (hash21(vec2(take, 1.3)) - 0.5) * 0.08 * uStrokeBoil;
  // Companions are drawn smaller, so their strokes are authored larger to land
  // at the same size on the page. Past that, strokes shrink with the drawing as
  // the header collapses and give way to a flat wash once they'd alias.
  vec2 uv = (vUV + jit) / uStrokeScale;
  float lod = smoothstep(0.32, 0.62, uScale);

  // Foliage is authored as a botanist's dark green; a green pencil on white
  // paper is lighter and brighter than that, or the leaves read as grey.
  float isGreen = isLeaf + isStem;
  vec3 hsv = vHSV;
  hsv.y = mix(hsv.y, clamp(hsv.y * 1.25 + 0.12, 0.0, 0.85), isGreen);
  hsv.z = mix(hsv.z, clamp(hsv.z * 1.3 + 0.08, 0.45, 0.78), isGreen);
  vec3 pigment = hsv2rgb(vec3(fract(hsv.x), hsv.y, hsv.z));
  // The shadow pencil is a cooler, deeper one -- shade a rose with violet, a
  // leaf with blue-green -- rather than the same colour pressed harder.
  float coolHue = hsv.x + (fract(hsv.x - 0.72 + 0.5) - 0.5) * -0.16;
  vec3 shadowPigment = hsv2rgb(vec3(fract(coolHue), clamp(hsv.y * 1.05 + 0.12, 0.0, 1.0), hsv.z * 0.56));
  vec3 accent = hsv2rgb(vec3(fract(vAccent.x), vAccent.y, vAccent.z));

  // ---- How much pencil each organ wants ------------------------------------
  float radial = 1.0 - smoothstep(0.0, max(uBlushSpread, 0.001), vParam);
  float petalTone = uBlushAmount * (0.36 + 0.52 * radial) * mix(0.85, 1.25, vHSV.y);
  petalTone *= mix(1.0, 0.65, backFace) * mix(1.0, 0.75, grazing);
  float leafTone = uFoliageAmount * (0.58 + 0.42 * shade);
  float stemTone = uFoliageAmount * 0.85 + 0.1;
  float stamenTone = 0.95;
  float centreTone = 0.85;
  float tone = isPetal * petalTone + isLeaf * leafTone + isStem * stemTone + isStamen * stamenTone + isReceptacle * centreTone;
  tone = clamp(tone + shade * 0.18, 0.0, 1.0);

  // ---- Stroke direction ------------------------------------------------------
  // Along a petal; out from a leaf's midrib toward its tip, mirrored either side
  // of it; along a stalk.
  float side = vUV.y >= 0.0 ? 1.0 : -1.0;
  float ang = lean + (vHatchSeed - 5.0) * 0.012;
  ang += isLeaf * side * 0.72;
  float spacing = mix(2.7, 2.4, isStem + isStamen);
  float len = mix(11.0, 15.0, isStem + isStamen);
  spacing = mix(spacing, 1.9, isThreads);
  len = mix(len, 26.0, isThreads);

  float main = strokes(uv, ang, spacing, len, tone, vHatchSeed);
  float stip = stipple(uv, 3.2, tone, vHatchSeed) + stipple(uv + 1.6, 3.2, tone * 0.85, vHatchSeed + 2.0);
  main = mix(main, min(stip, 1.0), clamp(isStipple, 0.0, 1.0));

  // A light even layer under the strokes, so a coloured shape reads as filled in
  // rather than as a bundle of lines.
  // Stippled organs are made of their marks; a heavy wash under them turns a
  // globe of florets into a grey ball.
  float wash = tone * mix(0.38, 0.55, isThreads + isStamen) * mix(1.0, 0.7, clamp(isStipple, 0.0, 1.0));
  float cover = clamp(wash + main * 0.78, 0.0, 1.0);
  // At logo size the strokes would alias into moire: fall back to their mean.
  cover = mix(clamp(wash + tone * 0.32, 0.0, 1.0), cover, lod);

  // Leaves: a pale midrib the pencil went round rather than over.
  float midrib = exp(-abs(vAcross) * 22.0) * isLeaf;
  cover *= 1.0 - midrib * 0.55;

  // Glossy (anthurium, hibiscus leaves): a streak of paper left bare where the
  // key light would glint.
  vec3 H = normalize(uKeyDir + vec3(0.0, 0.0, 1.0));
  float spec = pow(max(dot(N, H), 0.0), 22.0) * isGlossy;
  cover *= 1.0 - smoothstep(0.25, 0.75, spec) * 0.85;

  vec3 color = mix(uPaper, pigment, cover * grain);

  // ---- Shadow pencil: a cooler cross-hatch in the dark side ------------------
  float shadowTone = shade * 1.35 - 0.42 + (1.0 - vAO) * 0.55;
  shadowTone *= 1.0 - isThreads * 0.5 - clamp(isStipple, 0.0, 1.0) * 0.45;
  float cross = strokes(uv + 3.7, ang + 0.95, spacing * 1.12, len * 0.85, shadowTone, vHatchSeed + 11.0);
  cross = mix(clamp(shadowTone, 0.0, 1.0) * 0.4, cross, lod);
  color = mix(color, shadowPigment, cross * 0.62 * grain);

  // ---- Markings --------------------------------------------------------------
  // Veins: long thin strokes of the accent pencil running out from the throat.
  float veinTone = vStyle.y * (1.0 - smoothstep(0.08, 0.7, vParam)) * 1.3;
  float veins = strokes(uv * vec2(1.0, 1.6), 0.0, 4.6, 30.0, veinTone, vHatchSeed + 23.0);
  color = mix(color, accent, clamp(veins, 0.0, 1.0) * 0.85 * grain * lod);

  float spotMask = vStyle.x * (1.0 - smoothstep(0.25, 0.85, vParam));
  float dots = spots(uv, 7.0, spotMask);
  color = mix(color, accent, dots * 0.9 * grain);

  // A picotee: the rim (or for an organ seen end-on, the tip) in the accent.
  float rim = max(smoothstep(0.58, 0.95, abs(vAcross)) * smoothstep(0.25, 0.7, vParam), smoothstep(0.82, 0.98, vParam));
  float edgeTone = vStyle.z * rim * 1.4;
  float edge = strokes(uv + 1.3, ang + 0.3, spacing, len * 0.8, edgeTone, vHatchSeed + 31.0);
  edge = mix(clamp(edgeTone, 0.0, 1.0) * 0.6, edge, lod);
  color = mix(color, accent, clamp(edge + edgeTone * 0.25, 0.0, 1.0) * 0.8 * grain);

  // Threads: each filament of a corona gets a dark parting line from its
  // neighbour, so the crown reads as hundreds of hairs, not a painted ring.
  float parting = isThreads * smoothstep(0.55, 0.95, abs(vAcross)) * smoothstep(0.15, 0.6, vParam);
  color = mix(color, shadowPigment, parting * 0.5);

  // Pollen and florets get the odd darker fleck.
  float fleck = stipple(uv * 0.8 + 5.0, 4.5, isStipple * (shade * 0.55 - 0.05), vHatchSeed + 41.0);
  color = mix(color, shadowPigment, clamp(fleck, 0.0, 1.0) * 0.6 * lod);

  // A final whisper of contact shade gives overlaps depth without turning the
  // illustration into hard-edged CGI.
  color *= mix(0.94, 1.0, vAO + isPetal * 0.08);
  gl_FragColor = vec4(color, 1.0);
}
`
