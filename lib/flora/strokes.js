// Free-hand pencil lines that aren't part of a plant: the bee's dotted flight
// path and the little curls of wind that blow through on a gust.
//
// Each is a CPU-built triangle strip of a few dozen points, rewritten whenever
// it changes. Unlike the plants these are blended rather than opaque: they are
// marks laid over the drawing, and a soft pencil edge matters more than
// draw-order independence for a line that is always in front anyway. The
// canvas is cleared to transparent and three's default blend leaves premultiplied
// colour behind, so they composite correctly over the white page too.

import { BufferAttribute, BufferGeometry, DoubleSide, Mesh, ShaderMaterial, Vector3 } from 'three'

import { GRAPHITE, PAPER } from './palette.js'
import { NOISE_GLSL } from './shaders/noise.glsl.js'

const VERT = /* glsl */ `
attribute float aAlong;
attribute float aSide;
attribute float aFade;
varying float vAlong;
varying float vSide;
varying float vFade;
void main() {
  vAlong = aAlong;
  vSide = aSide;
  vFade = aFade;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`

const FRAG = /* glsl */ `
precision highp float;
${NOISE_GLSL}
uniform vec3 uInk;
uniform float uStrength;
uniform float uDash;
uniform float uDuty;
uniform float uPixelRatio;
uniform float uOpacity;
varying float vAlong;
varying float vSide;
varying float vFade;
void main() {
  float dashA = 1.0;
  if (uDash > 0.0) {
    float f = fract(vAlong / uDash);
    float aa = fwidth(vAlong) / uDash;
    dashA = 1.0 - smoothstep(uDuty - aa, uDuty + aa, f);
    dashA *= smoothstep(0.0, aa * 1.5, f);
  }
  vec2 sp = gl_FragCoord.xy / uPixelRatio;
  float tooth = vnoise(sp * 0.9) * 0.55 + vnoise(sp * 2.7) * 0.3 + vnoise(sp * 6.1) * 0.15;
  float grain = mix(0.5, 1.0, smoothstep(0.24, 0.7, tooth));
  float body = 1.0 - smoothstep(0.45, 1.0, abs(vSide));
  float pressure = 0.75 + 0.25 * vnoise(vec2(vAlong * 0.08, 3.0));
  float a = uStrength * body * grain * pressure * dashA * vFade * uOpacity;
  if (a < 0.01) discard;
  gl_FragColor = vec4(uInk, a);
}
`

const _n = new Vector3()

export function createStroke({ maxPoints, dash = 0, duty = 0.55, ink = GRAPHITE, strength = 0.7 }) {
  const position = new Float32Array(maxPoints * 2 * 3)
  const along = new Float32Array(maxPoints * 2)
  const side = new Float32Array(maxPoints * 2)
  const fade = new Float32Array(maxPoints * 2)
  const index = new Uint16Array((maxPoints - 1) * 6)
  for (let i = 0; i < maxPoints - 1; i++) {
    const a = i * 2
    index.set([a, a + 1, a + 2, a + 1, a + 3, a + 2], i * 6)
  }
  for (let i = 0; i < maxPoints; i++) {
    side[i * 2] = -1
    side[i * 2 + 1] = 1
  }

  const geometry = new BufferGeometry()
  const posAttr = new BufferAttribute(position, 3)
  const alongAttr = new BufferAttribute(along, 1)
  const fadeAttr = new BufferAttribute(fade, 1)
  geometry.setAttribute('position', posAttr)
  geometry.setAttribute('aAlong', alongAttr)
  geometry.setAttribute('aSide', new BufferAttribute(side, 1))
  geometry.setAttribute('aFade', fadeAttr)
  geometry.setIndex(new BufferAttribute(index, 1))
  geometry.setDrawRange(0, 0)

  const material = new ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    depthWrite: false,
    // The strip's winding flips with the direction the path was drawn in.
    side: DoubleSide,
    uniforms: {
      uInk: { value: new Vector3(...ink) },
      uPaper: { value: new Vector3(...PAPER) },
      uStrength: { value: strength },
      uDash: { value: dash },
      uDuty: { value: duty },
      uPixelRatio: { value: 1 },
      uOpacity: { value: 1 },
    },
  })

  const mesh = new Mesh(geometry, material)
  mesh.frustumCulled = false

  return {
    mesh,
    material,
    // points: array of { x, y, w, s, f } -- position, width in px, dash
    // coordinate (distance along the path), and fade.
    write(points, count) {
      const n = Math.min(count, maxPoints)
      for (let i = 0; i < n; i++) {
        const p = points[i]
        const a = points[Math.max(i - 1, 0)]
        const b = points[Math.min(i + 1, n - 1)]
        _n.set(-(b.y - a.y), b.x - a.x, 0)
        const len = Math.hypot(_n.x, _n.y) || 1
        const h = p.w / 2
        const nx = (_n.x / len) * h
        const ny = (_n.y / len) * h
        position[i * 6] = p.x - nx
        position[i * 6 + 1] = p.y - ny
        position[i * 6 + 2] = 0
        position[i * 6 + 3] = p.x + nx
        position[i * 6 + 4] = p.y + ny
        position[i * 6 + 5] = 0
        along[i * 2] = along[i * 2 + 1] = p.s
        fade[i * 2] = fade[i * 2 + 1] = p.f
      }
      posAttr.needsUpdate = true
      alongAttr.needsUpdate = true
      fadeAttr.needsUpdate = true
      geometry.setDrawRange(0, Math.max(n - 1, 0) * 6)
    },
    dispose() {
      geometry.dispose()
      material.dispose()
    },
  }
}
