// What the wind looks like, as opposed to what it does (that's physics.js).
//
// Two kinds of mark: the little curls an animator draws to say "gust" -- a
// line that draws itself on, ends in a spiral, and wipes itself off as it
// drifts downwind -- and loose petals tumbling through the air, flipping as
// they go. Both live in the bouquet group's units so they collapse with the
// drawing, and both are spawned by the scene: on its gusts, and on the
// pointer's swipes.

import { DoubleSide, Group, Mesh, PlaneGeometry, ShaderMaterial, Vector3 } from 'three'

import { GRAPHITE, PAPER } from './palette.js'
import { NOISE_GLSL } from './shaders/noise.glsl.js'
import { createStroke } from './strokes.js'

const TAU = Math.PI * 2
const MAX_LINES = 6
const LINE_POINTS = 44
const LINE_SECONDS = 1.5
const MAX_PETALS = 10
const PETAL_SIZE = 30

function rand(a, b) {
  return a + Math.random() * (b - a)
}

// A breeze line: a gently waving run that curls up into a spiral at its end.
function curlPath(length, radius, turns, flip) {
  const pts = []
  const run = 24
  const spiral = LINE_POINTS - run
  for (let i = 0; i < run; i++) {
    const u = i / (run - 1)
    pts.push([length * u, Math.sin(u * Math.PI * 1.4) * 3.5 * flip])
  }
  for (let j = 1; j <= spiral; j++) {
    const u = j / spiral
    const a = -Math.PI / 2 + u * turns * TAU
    const r = radius * (1 - u * 0.5)
    pts.push([length + Math.cos(a) * r, (radius + Math.sin(a) * r) * flip])
  }
  // Cumulative length, so the draw-on runs at an even pace round the curl.
  let s = 0
  const out = [{ x: pts[0][0], y: pts[0][1], s: 0 }]
  for (let i = 1; i < pts.length; i++) {
    s += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])
    out.push({ x: pts[i][0], y: pts[i][1], s })
  }
  for (const p of out) p.u = p.s / s
  return out
}

const PETAL_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`

// A loose petal, drawn like the rest: a teardrop in coloured pencil with a
// darker line, boiling on the same takes.
const PETAL_FRAG = /* glsl */ `
precision highp float;
${NOISE_GLSL}
uniform vec3 uHSV;
uniform vec3 uInk;
uniform float uTime;
uniform float uPixelRatio;
uniform float uSeed;
varying vec2 vUv;
void main() {
  vec2 p = (vUv - 0.5) * ${PETAL_SIZE.toFixed(1)};
  float take = mod(floor(uTime * 8.0), 4.0);
  p += (vec2(vnoise(p * 0.3 + take * 3.1 + uSeed), vnoise(p.yx * 0.3 + take * 5.7)) - 0.5) * 0.9;
  // Teardrop: narrow at the base where it broke off, round at the tip.
  float y = p.y / 11.0;
  float hw = 5.6 * sqrt(max(0.0, 1.0 - y * y)) * (0.55 + 0.45 * smoothstep(-1.0, 0.6, y));
  float d = abs(p.x) - hw;
  d = max(d, abs(p.y) - 11.0);
  vec2 sp = gl_FragCoord.xy / uPixelRatio;
  float tooth = vnoise(sp * 0.9) * 0.55 + vnoise(sp * 2.7) * 0.3 + vnoise(sp * 6.1) * 0.15;
  float grain = mix(0.6, 1.0, smoothstep(0.24, 0.7, tooth));
  float row = floor(p.x / 2.4);
  float stroke = (1.0 - smoothstep(0.3, 0.75, abs(fract(p.x / 2.4) - 0.5) * 2.4)) * step(0.2, fract((p.y + hash21(vec2(row, uSeed)) * 9.0) / 9.0));
  vec3 pig = hsv2rgb(vec3(fract(uHSV.x), uHSV.y, uHSV.z));
  vec3 col = mix(vec3(1.0), pig, (0.45 + 0.4 * stroke) * grain);
  vec3 ink = mix(hsv2rgb(vec3(fract(uHSV.x), clamp(uHSV.y + 0.25, 0.0, 1.0), uHSV.z * 0.45)), uInk, 0.3);
  float fillA = 1.0 - smoothstep(-0.6, 0.6, d);
  float edge = (1.0 - smoothstep(0.4, 1.3, abs(d))) * grain * 0.85;
  col = mix(col, ink, edge);
  float a = max(fillA, edge);
  if (a < 0.02) discard;
  gl_FragColor = vec4(col * a, a);
}
`

export function createBreeze() {
  const object = new Group()
  const ink = new Vector3(...GRAPHITE)

  const lines = []
  for (let i = 0; i < MAX_LINES; i++) {
    const stroke = createStroke({ maxPoints: LINE_POINTS, strength: 0.6 })
    stroke.mesh.renderOrder = 15
    stroke.mesh.visible = false
    object.add(stroke.mesh)
    lines.push({ stroke, alive: false, age: 0, path: null, scratch: [], x: 0, y: 0, dir: 1, angle: 0, scale: 1 })
  }

  const petalGeometry = new PlaneGeometry(PETAL_SIZE, PETAL_SIZE)
  const petals = []
  for (let i = 0; i < MAX_PETALS; i++) {
    const material = new ShaderMaterial({
      vertexShader: PETAL_VERT,
      fragmentShader: PETAL_FRAG,
      transparent: true,
      depthWrite: false,
      premultipliedAlpha: true,
      side: DoubleSide,
      uniforms: {
        uHSV: { value: new Vector3(0.95, 0.4, 0.95) },
        uInk: { value: ink },
        uPaper: { value: new Vector3(...PAPER) },
        uTime: { value: 0 },
        uPixelRatio: { value: 1 },
        uSeed: { value: Math.random() * 10 },
      },
    })
    const mesh = new Mesh(petalGeometry, material)
    mesh.frustumCulled = false
    mesh.visible = false
    mesh.renderOrder = 16
    object.add(mesh)
    petals.push({ mesh, material, alive: false })
  }

  function spawnLine(x, y, dir, scale = 1) {
    const line = lines.find(l => !l.alive)
    if (!line) return
    line.alive = true
    line.age = 0
    line.x = x
    line.y = y
    line.dir = dir
    line.scale = scale
    line.angle = rand(-0.18, 0.18)
    line.path = curlPath(rand(70, 150) * scale, rand(7, 12) * scale, rand(0.8, 1.15), Math.random() < 0.5 ? 1 : -1)
    if (!line.scratch.length) for (let i = 0; i < LINE_POINTS; i++) line.scratch.push({ x: 0, y: 0, w: 0, s: 0, f: 1 })
    line.stroke.mesh.visible = true
    line.stroke.mesh.position.set(x, y, 450)
    // Mirror for a leftward wind, so the curl still comes at the downwind end.
    line.stroke.mesh.scale.set(dir, 1, 1)
    line.stroke.mesh.rotation.z = line.angle * dir
  }

  function spawnPetal(x, y, hsv, vx, vy) {
    const petal = petals.find(p => !p.alive)
    if (!petal) return
    petal.alive = true
    petal.age = 0
    petal.x = x
    petal.y = y
    petal.vx = vx
    petal.vy = vy
    petal.spin = rand(-3.5, 3.5)
    petal.rot = rand(0, TAU)
    petal.flip = rand(0, TAU)
    petal.flipRate = rand(3, 6.5)
    petal.flutter = rand(0, TAU)
    petal.size = rand(0.95, 1.35)
    petal.material.uniforms.uHSV.value.set(hsv[0] + rand(-0.01, 0.01), hsv[1], hsv[2])
    petal.mesh.visible = true
  }

  function update(dt, t, ctx) {
    for (const line of lines) {
      if (!line.alive) continue
      line.age += dt
      const u = line.age / LINE_SECONDS
      if (u >= 1) {
        line.alive = false
        line.stroke.mesh.visible = false
        continue
      }
      // Draws on fast and eases in; wipes off a beat behind it.
      const head = 1 - Math.pow(1 - Math.min(u / 0.5, 1), 2)
      const tail = Math.pow(Math.max((u - 0.38) / 0.62, 0), 1.6)
      let n = 0
      for (const p of line.path) {
        if (p.u < tail || p.u > head) continue
        const taper = Math.min(1, (p.u - tail) / 0.14, (head - p.u) / 0.1)
        const o = line.scratch[n++]
        o.x = p.x
        o.y = p.y
        o.w = 2.6 * line.scale * Math.sqrt(Math.max(taper, 0.05))
        o.s = p.s
        o.f = 1
      }
      line.stroke.write(line.scratch, n)
      line.stroke.mesh.position.x = line.x + line.dir * 85 * line.age
      line.stroke.material.uniforms.uOpacity.value = ctx.opacity
    }

    for (const petal of petals) {
      if (!petal.alive) continue
      petal.age += dt
      // Tumbling: carried by the wind, sinking slowly, slipping side to side as
      // it flips -- a falling petal's flight is mostly sideslip.
      const flipSin = Math.sin(petal.flip)
      petal.vx += (ctx.windX * 160 - petal.vx) * Math.min(1, dt * 0.9)
      petal.vy += (-34 + Math.cos(petal.flip) * 26) * dt
      petal.vy *= 1 - dt * 0.6
      petal.x += (petal.vx + flipSin * 38) * dt
      petal.y += petal.vy * dt
      petal.rot += petal.spin * dt
      petal.flip += petal.flipRate * dt
      const life = Math.min(1, petal.age * 4, (7 - petal.age) / 1.2)
      const out = petal.x < ctx.bounds.left - 40 || petal.x > ctx.bounds.right + 40 || petal.y < ctx.bounds.bottom - 40
      if (life <= 0 || out) {
        petal.alive = false
        petal.mesh.visible = false
        continue
      }
      const sz = petal.size * Math.max(life, 0.001)
      petal.mesh.position.set(petal.x, petal.y, 500)
      petal.mesh.rotation.z = petal.rot
      // Edge-on and back: the flip is a squash, which is all a flat petal shows.
      petal.mesh.scale.set(sz * (0.15 + 0.85 * Math.abs(Math.cos(petal.flip))), sz, 1)
      petal.material.uniforms.uTime.value = t
    }
  }

  return {
    object,
    update,
    spawnLine,
    spawnPetal,
    setPixelRatio(dpr) {
      for (const l of lines) l.stroke.material.uniforms.uPixelRatio.value = dpr
      for (const p of petals) p.material.uniforms.uPixelRatio.value = dpr
    },
    dispose() {
      for (const l of lines) l.stroke.dispose()
      for (const p of petals) p.material.dispose()
      petalGeometry.dispose()
    },
  }
}
