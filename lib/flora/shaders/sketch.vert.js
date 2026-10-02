// Skinning here reuses three's own chunks rather than hand-rolling it.
//
// This works because the skinning define comes from the OBJECT, not the
// material: WebGLPrograms.getParameters sets `skinning: object.isSkinnedMesh`
// unconditionally, and the ShaderMaterial vertex prefix then emits
// `#define USE_SKINNING` plus the skinIndex/skinWeight attribute declarations.
// It must be a ShaderMaterial and NOT a RawShaderMaterial -- the raw variant
// skips that prefix entirely and skinning silently does nothing.
//
// Do not declare bindMatrix / bindMatrixInverse / boneTexture as uniforms here;
// the renderer pushes them out-of-band for any SkinnedMesh.

import { NOISE_GLSL, SQUIGGLE_GLSL } from './noise.glsl.js'

export const SKETCH_VERT = /* glsl */ `
#include <common>
#include <skinning_pars_vertex>

${NOISE_GLSL}
${SQUIGGLE_GLSL}

attribute vec3 aOrganBase;
attribute vec3 aHSV;
attribute vec4 aMeta; // param, kind, growth, hatchSeed
attribute vec4 aSurf; // ao, across, radius, arc
attribute vec4 aUVH;  // u, v, hull
attribute vec3 aAccent;
attribute vec4 aStyle;

uniform float uGrowth;
uniform float uTime;
uniform float uBoilHz;
uniform float uSquigglePx;
uniform float uScale;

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

void main() {
  #include <beginnormal_vertex>
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <defaultnormal_vertex>
  #include <begin_vertex>

  // Bloom-in. Each organ collapses toward the point it sprouts from, staggered by
  // aGrowth, so the plant draws itself stem-first and the flower opens last.
  float g = clamp((uGrowth - aMeta.z) * 3.0, 0.0, 1.0);
  g = g * g * (3.0 - 2.0 * g);
  transformed = mix(aOrganBase, transformed, g);

  #include <skinning_vertex>

  vHSV = aHSV;
  vNormalView = normalize(transformedNormal);
  vParam = aMeta.x;
  vKind = aMeta.y;
  vAO = aSurf.x;
  vHatchSeed = aMeta.w;
  vArc = aSurf.w;
  vAcross = aSurf.y;
  vUV = aUVH.xy;
  vAccent = aAccent;
  vStyle = aStyle;

  vec4 mv = modelViewMatrix * vec4(transformed, 1.0);
  // View units are CSS pixels under the orthographic camera, so the boil is a
  // constant pixel amplitude however far the header has collapsed -- eased off
  // at logo size, where a full-strength wobble would shake the mark apart.
  float take = boilTake(uTime, uBoilHz);
  mv.xy += squiggle(position, take, 0.0) * uSquigglePx * mix(0.45, 1.0, smoothstep(0.3, 0.9, uScale));
  gl_Position = projectionMatrix * mv;
}
`
