import { NOISE_GLSL } from './noise.glsl.js'

export const OUTLINE_FRAG = /* glsl */ `
precision highp float;

${NOISE_GLSL}

uniform vec3 uPaper;
uniform vec3 uGraphite;
uniform float uPixelRatio;

varying vec3 vHSV;
varying float vArc;
varying float vBoilSeed;
varying float vHull;
varying float vRim;
varying float vKind;

void main() {
  // Tubes: classic inverted hull -- expanded back faces form a ring around the
  // fill. Ribbons: those back faces point away on a card that faces the camera,
  // so instead keep the extruded rim (vRim is 0 on interior vertices) on either
  // face. That is why a facing leaf used to vanish while its petiole did not.
  if (vHull > 0.5) {
    if (gl_FrontFacing) discard;
  } else if (vRim < 0.35) {
    discard;
  }

  vec2 sp = gl_FragCoord.xy / uPixelRatio;
  float tooth = vnoise(sp * 0.90) * 0.55 + vnoise(sp * 2.70) * 0.30 + vnoise(sp * 6.10) * 0.15;
  float stick = smoothstep(0.3, 0.72, tooth);

  // Contours are drawn in a darker pencil of the organ's own colour, cut with a
  // little graphite: a crimson line round a red petal, a deep green one round a
  // leaf. One black line round everything is what makes a drawing look traced.
  float isStem = 1.0 - step(0.5, abs(vKind));
  float isLeaf = 1.0 - step(0.5, abs(vKind - 1.0));
  float isPetal = 1.0 - step(0.5, abs(vKind - 2.0));
  float isCenter = 1.0 - step(0.5, abs(vKind - 3.0));
  float isStamen = 1.0 - step(0.5, abs(vKind - 4.0));
  // Pale petals get a correspondingly paler line; a dark contour round a
  // blush-white bloom outweighs the flower it is drawing.
  vec3 ink = hsv2rgb(vec3(fract(vHSV.x + 0.012), clamp(vHSV.y * 1.1 + 0.25, 0.0, 1.0), vHSV.z * mix(0.4, 0.55, isPetal * (1.0 - vHSV.y))));
  ink = mix(ink, uGraphite, 0.32 + isStem * 0.12);

  float pressure = 0.72 + 0.28 * vnoise(vec2(vArc * 0.21, vBoilSeed * 13.0));
  float organPressure = isStem * 0.9 + isLeaf * 0.82 + isPetal * 0.66 + isCenter * 0.5 + isStamen * 0.86;
  float a = pressure * organPressure * mix(0.7, 1.0, stick);

  gl_FragColor = vec4(mix(uPaper, ink, a), 1.0);
}
`
