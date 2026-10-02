import { NOISE_GLSL, SQUIGGLE_GLSL } from './noise.glsl.js'

// Inverted-hull outline, with two departures from the textbook version.
//
// 1. It extrudes along an authored aOutlineDir, not along the normal. Leaves and
//    petals are open zero-thickness ribbons: their back faces are coincident with
//    their front faces and their normals point out of the plane, so extruding
//    along the normal produces no silhouette at all when a leaf faces the camera.
//    aOutlineDir is non-zero only on boundary vertices and says which way the
//    silhouette should grow.
//
// 2. It extrudes in VIEW space after skinning. Object-space extrusion scales with
//    the parent group, so the outline would thin to nothing as the plant collapses
//    to 0.4x on scroll. Under an orthographic camera, view units are pixels.
//
// 3. Tubes (aHull=1) still draw as a back-face hull. Ribbons (aHull=0) draw the
//    extruded rim on either face -- a facing card has no visible back faces, which
//    is why a leaf blade used to disappear while its petiole stayed inked.

export const OUTLINE_VERT = /* glsl */ `
#include <common>
#include <skinning_pars_vertex>

${NOISE_GLSL}
${SQUIGGLE_GLSL}

attribute vec3 aOutlineDir;
attribute vec3 aOrganBase;
attribute vec3 aHSV;
attribute vec4 aMeta; // param, kind, growth, hatchSeed
attribute vec4 aSurf; // ao, across, radius, arc
attribute vec4 aUVH;  // u, v, hull

uniform float uOutlinePx;
uniform float uOutlineMinPx;
uniform float uWobblePx;
uniform float uScale;
uniform float uTime;
uniform float uBoilHz;
uniform float uGrowth;
uniform float uSquigglePx;

varying vec3 vHSV;
varying float vArc;
varying float vBoilSeed;
varying float vHull;
varying float vRim;
varying float vKind;

void main() {
  #include <beginnormal_vertex>
  #include <skinbase_vertex>
  // Needed even though this pass ignores normals: this is the chunk that declares
  // mat4 skinMatrix, which is what skins the outline direction below.
  #include <skinnormal_vertex>
  #include <begin_vertex>

  float g = clamp((uGrowth - aMeta.z) * 3.0, 0.0, 1.0);
  g = g * g * (3.0 - 2.0 * g);
  transformed = mix(aOrganBase, transformed, g);

  #include <skinning_vertex>

  float take = boilTake(uTime, uBoilHz);
  float boilSeed = hash21(vec2(take, 17.0));
  vBoilSeed = boilSeed;
  vArc = aSurf.w;
  vHull = aUVH.z;
  vKind = aMeta.y;
  vHSV = aHSV;

  vec4 mv = modelViewMatrix * vec4(transformed, 1.0);

  float dirLen = length(aOutlineDir);
  vRim = dirLen;
  if (dirLen > 0.001) {
    vec3 skinnedDir = (skinMatrix * vec4(aOutlineDir, 0.0)).xyz;
    vec3 dv = (modelViewMatrix * vec4(skinnedDir, 0.0)).xyz;
    float l = length(dv.xy);
    if (l > 0.00001) {
      // Width in CSS pixels. A hard floor so facing (lit) edges still read --
      // without it, thin petal rims clamp to a fraction of a pixel, wobble pulls
      // the hull inside the fill, and the contour vanishes. The organ-radius cap
      // still holds on a collapsed stem so the outline cannot eat the stalk.
      float minPx = uOutlineMinPx * mix(0.55, 1.0, smoothstep(0.35, 1.0, uScale));
      float px = max(minPx, min(uOutlinePx, 0.45 * aSurf.z * uScale));
      // Pressure: the line swells and thins along its length, differently on
      // every take, the way a pencil line never comes out the same width twice.
      float wob = (vnoise(vec2(aSurf.w * 0.11, boilSeed * 31.0)) - 0.5) * uWobblePx;
      mv.xy += (dv.xy / l) * max(minPx * g, px * g + wob);
    }
  }

  // A different take from the fill's, so line and colour drift against each
  // other: the colour never sits perfectly inside the line.
  mv.xy += squiggle(position, take, 7.3) * uSquigglePx * mix(0.45, 1.0, smoothstep(0.3, 0.9, uScale));
  gl_Position = projectionMatrix * mv;
}
`
