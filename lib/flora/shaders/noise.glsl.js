// Shared GLSL helpers. Kept as a JS template literal deliberately: adding a
// raw-loader/glslify rule to next.config.ts would mean adding a `webpack` key,
// which opts the whole project out of Turbopack.

export const NOISE_GLSL = /* glsl */ `
float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

// Value noise with cubic interpolation. ~12 ALU and no texture fetch, which is
// the whole point -- the brief is no textures at all.
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

vec3 hsv2rgb(vec3 c) {
  vec4 K = vec4(1.0, 2.0 / 3.0, 1.0 / 3.0, 3.0);
  vec3 p = abs(fract(c.xxx + K.xyz) * 6.0 - K.www);
  return c.z * mix(K.xxx, clamp(p - K.xxx, 0.0, 1.0), c.y);
}
`

// Squigglevision. The whole drawing is re-traced a few times over and the
// animation cycles through those takes at a hand-drawn frame rate, so every
// line crawls a little even when nothing is moving -- Dr. Katz, not CGI. Takes
// are displaced by smooth noise over the plant's own bind-space position, so a
// line wanders as one stroke instead of tearing into dashes, and the outline
// and fill use different takes so the colour never quite sits inside the line.
export const SQUIGGLE_GLSL = /* glsl */ `
float boilTake(float time, float hz) {
  return mod(floor(time * hz), 4.0);
}

vec2 squiggle(vec3 bindPos, float take, float salt) {
  vec2 q = bindPos.xy * 0.045 + vec2(bindPos.z * 0.031, -bindPos.z * 0.017);
  vec2 o = vec2(take * 5.31 + salt, take * 2.17 - salt * 0.7);
  return vec2(vnoise(q + o), vnoise(q.yx + o + 19.7)) - 0.5;
}
`
