// A bumblebee that works the bouquet.
//
// Drawn, not modelled: one quad whose fragment shader paints a cartoon bee from
// signed distance fields, in the same coloured pencil and boiling line as the
// plants. It flies a wandering path from bloom to bloom, trailing the dotted
// line every cartoon bee has, throws in the occasional loop-the-loop, settles
// on a flower -- which dips under its weight, because the scene hangs the bee
// off that plant's bones -- and bolts if the pointer comes too close.
//
// Everything here is in the bouquet group's own units (hero pixels, y up), so
// the bee scales and travels with the drawing as the header collapses.

import { Group, Mesh, PlaneGeometry, ShaderMaterial, Vector3 } from 'three'

import { GRAPHITE, PAPER } from './palette.js'
import { NOISE_GLSL } from './shaders/noise.glsl.js'
import { createStroke } from './strokes.js'

const TAU = Math.PI * 2
const SIZE = 64
const CRUISE = 175
const LOOP_SECONDS = 0.95
const TRAIL_POINTS = 96
const TRAIL_SECONDS = 1.9
const TRAIL_STEP = 3
// Where on a bloom the bee stands: a touch above the centre, on the pollen.
const PERCH_Y = 7

const BEE_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`

const BEE_FRAG = /* glsl */ `
precision highp float;
${NOISE_GLSL}
uniform vec3 uInk;
uniform vec3 uPaper;
uniform float uTime;
uniform float uBoilHz;
uniform float uFlap;
uniform float uFacing;
uniform float uPixelRatio;
uniform float uSize;
varying vec2 vUv;

float sdEllipse(vec2 p, vec2 r) {
  float k0 = length(p / r);
  float k1 = length(p / (r * r));
  return k0 * (k0 - 1.0) / max(k1, 1e-4);
}

float sdSeg(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a;
  vec2 ba = b - a;
  float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return length(pa - ba * h);
}

mat2 rot(float a) {
  float c = cos(a);
  float s = sin(a);
  return mat2(c, s, -s, c);
}

// Pencil hatching for a fill: short diagonal strokes broken by gaps.
float hatch(vec2 p, float ang, float spacing) {
  vec2 q = rot(ang) * p;
  float row = floor(q.y / spacing);
  float off = hash21(vec2(row, 3.0)) * 9.0;
  float d = abs(fract(q.y / spacing) - 0.5) * spacing;
  float seg = smoothstep(0.12, 0.22, fract((q.x + off) / 8.0));
  return (1.0 - smoothstep(0.3, 0.75, d)) * seg;
}

vec3 col;
float alpha;
float grain;

void layer(float d, vec3 fillColor, float fillAmt, float lw) {
  float aa = 0.75;
  float m = 1.0 - smoothstep(-aa, aa, d);
  float o = 1.0 - smoothstep(lw - aa, lw + aa, abs(d));
  col = mix(col, fillColor, m * fillAmt);
  col = mix(col, uInk, o * grain);
  alpha = max(alpha, max(m, o * grain));
}

void line(float d, float lw, float amt) {
  float o = (1.0 - smoothstep(lw - 0.7, lw + 0.7, d)) * amt;
  col = mix(col, uInk, o * grain);
  alpha = max(alpha, o * grain);
}

// One wing: an ellipse rooted at the bee's back, foreshortened by the flap.
float wing(vec2 p, vec2 root, float lean, float flap, float len) {
  vec2 q = rot(-lean) * (p - root);
  float l = mix(len * 0.38, len, flap);
  return sdEllipse(q - vec2(0.0, l * 0.5), vec2(len * 0.42, l * 0.5 + 0.5));
}

void main() {
  vec2 p = (vUv - 0.5) * uSize;
  p.x *= uFacing;
  // The same boil as the plants: a few hand-drawn takes, cycled.
  float take = mod(floor(uTime * uBoilHz), 4.0);
  p += (vec2(vnoise(p * 0.17 + take * 3.1), vnoise(p.yx * 0.17 + take * 5.7 + 9.0)) - 0.5) * 1.4;

  vec2 sp = gl_FragCoord.xy / uPixelRatio;
  float tooth = vnoise(sp * 0.9) * 0.55 + vnoise(sp * 2.7) * 0.3 + vnoise(sp * 6.1) * 0.15;
  grain = mix(0.62, 1.0, smoothstep(0.24, 0.7, tooth));
  col = uPaper;
  alpha = 0.0;

  vec3 yellow = hsv2rgb(vec3(0.125, 0.82, 0.99));
  vec3 amber = hsv2rgb(vec3(0.1, 0.9, 0.92));
  vec3 dark = vec3(0.2, 0.17, 0.2);
  vec3 wingTint = hsv2rgb(vec3(0.57, 0.16, 1.0));
  float flap = uFlap;
  float ghost = 1.0 - flap;

  // Back wing, with a faint second pose: the smear of a wing too fast to see.
  layer(wing(p, vec2(-2.0, 6.0), 0.55, ghost, 15.0), uPaper, 0.0, 0.55);
  layer(wing(p, vec2(-2.0, 6.0), 0.55, flap, 15.0), wingTint, 0.85, 1.0);

  // Legs, dangling.
  line(sdSeg(p, vec2(-4.0, -6.5), vec2(-6.5, -12.0)), 0.9, 1.0);
  line(sdSeg(p, vec2(1.0, -7.5), vec2(0.0, -13.0)), 0.9, 1.0);
  line(sdSeg(p, vec2(5.5, -6.5), vec2(6.5, -11.5)), 0.9, 1.0);

  // Stinger.
  line(sdSeg(p, vec2(-11.0, -0.5), vec2(-16.5, -1.6)), 1.25, 1.0);

  // The body: yellow pencil, two black bands, a dark tail.
  vec2 bp = p - vec2(0.0, 0.0);
  float dBody = sdEllipse(bp, vec2(12.5, 9.0));
  float inBody = 1.0 - smoothstep(-0.7, 0.7, dBody);
  float h = hatch(p, 0.7, 2.4);
  vec3 bodyCol = mix(mix(uPaper, yellow, 0.62 * grain), amber, h * 0.55 * grain);
  // Bands curve with the body.
  float bx = p.x + p.y * p.y * 0.012;
  float band = max(1.0 - smoothstep(1.5, 2.3, abs(bx + 4.5)), 1.0 - smoothstep(1.5, 2.3, abs(bx - 2.0)));
  band = max(band, smoothstep(-8.5, -10.0, bx));
  bodyCol = mix(bodyCol, dark, band * grain);
  // A little shading under the belly.
  bodyCol = mix(bodyCol, amber * 0.8, smoothstep(-2.0, -8.0, p.y) * h * 0.5 * (1.0 - band));
  layer(dBody, bodyCol, 1.0, 1.15);

  // Head, eye, a pink cheek.
  vec2 hc = vec2(12.0, 1.5);
  float dHead = length(p - hc) - 6.6;
  vec3 headCol = mix(dark, vec3(0.32, 0.28, 0.3), hatch(p, -0.5, 2.0) * 0.6);
  layer(dHead, headCol, grain, 1.0);
  float dEye = length(p - vec2(14.0, 3.4)) - 2.5;
  layer(dEye, uPaper, 1.0, 0.0);
  layer(length(p - vec2(14.8, 3.3)) - 1.25, uInk, 1.0, 0.0);
  float cheek = 1.0 - smoothstep(1.2, 2.2, length(p - vec2(15.3, -1.2)));
  col = mix(col, hsv2rgb(vec3(0.97, 0.55, 1.0)), cheek * 0.8 * (1.0 - smoothstep(-0.5, 0.5, dHead)));

  // Antennae with little ball tips.
  line(sdSeg(p, vec2(11.0, 7.0), vec2(13.5, 13.5)), 0.85, 1.0);
  line(sdSeg(p, vec2(9.0, 6.5), vec2(8.0, 13.8)), 0.85, 1.0);
  layer(length(p - vec2(13.7, 14.0)) - 1.4, dark, 1.0, 0.0);
  layer(length(p - vec2(7.9, 14.3)) - 1.4, dark, 1.0, 0.0);

  // Front wing over everything, translucent over the body.
  float dW = wing(p, vec2(1.5, 7.0), 0.18, flap, 16.0);
  float mW = 1.0 - smoothstep(-0.7, 0.7, dW);
  col = mix(col, wingTint, mW * 0.55);
  alpha = max(alpha, mW * 0.85);
  line(abs(dW), 1.0, 1.0);
  line(abs(wing(p, vec2(1.5, 7.0), 0.18, ghost, 16.0)), 0.5, 0.35);

  if (alpha < 0.02) discard;
  gl_FragColor = vec4(col * alpha, alpha);
}
`

function rand(a, b) {
  return a + Math.random() * (b - a)
}

export function createBee() {
  const object = new Group()

  const material = new ShaderMaterial({
    vertexShader: BEE_VERT,
    fragmentShader: BEE_FRAG,
    transparent: true,
    depthWrite: false,
    // The shader writes premultiplied colour; tell three not to multiply again.
    premultipliedAlpha: true,
    uniforms: {
      uInk: { value: new Vector3(...GRAPHITE) },
      uPaper: { value: new Vector3(...PAPER) },
      uTime: { value: 0 },
      uBoilHz: { value: 8 },
      uFlap: { value: 1 },
      uFacing: { value: 1 },
      uPixelRatio: { value: 1 },
      uSize: { value: SIZE },
    },
  })
  const sprite = new Mesh(new PlaneGeometry(SIZE, SIZE), material)
  sprite.frustumCulled = false
  sprite.renderOrder = 20
  sprite.position.z = 600

  const trail = createStroke({ maxPoints: TRAIL_POINTS, dash: 9, duty: 0.5, strength: 0.55 })
  trail.mesh.position.z = 590
  trail.mesh.renderOrder = 19
  object.add(trail.mesh, sprite)

  const trailPoints = []
  const scratch = []
  for (let i = 0; i < TRAIL_POINTS; i++) scratch.push({ x: 0, y: 0, w: 0, s: 0, f: 0 })
  let travelled = 0

  const s = {
    state: 'offstage',
    timer: rand(2.6, 3.6),
    x: -2000,
    y: 0,
    vx: 0,
    vy: 0,
    target: -1,
    loop: 0,
    loopDir: 1,
    facing: 1,
    phase: rand(0, TAU),
    visits: 0,
    // Set for one frame when the bee touches down, so the scene can give the
    // flower a little extra jolt on landing.
    landed: false,
    perchTime: 0,
  }

  function pickBloom(blooms, avoid) {
    if (!blooms.length) return -1
    if (blooms.length === 1) return 0
    let i = Math.floor(Math.random() * blooms.length)
    if (i === avoid) i = (i + 1 + Math.floor(Math.random() * (blooms.length - 1))) % blooms.length
    return i
  }

  function enter(ctx) {
    const fromLeft = Math.random() < 0.5
    s.x = fromLeft ? ctx.bounds.left - 50 : ctx.bounds.right + 50
    s.y = rand(-40, 160)
    s.vx = fromLeft ? CRUISE : -CRUISE
    s.vy = 0
    s.state = 'flying'
    s.target = pickBloom(ctx.blooms, -1)
    s.visits = 0
    trailPoints.length = 0
  }

  function leave(ctx) {
    s.state = 'leaving'
    s.exitX = s.x < 0 ? ctx.bounds.left - 90 : ctx.bounds.right + 90
    s.exitY = s.y + rand(40, 140)
  }

  function startle(ctx, px, py) {
    const dx = s.x - px
    const dy = s.y - py
    const d = Math.hypot(dx, dy) || 1
    s.vx = (dx / d) * 520
    s.vy = (dy / d) * 520 + 120
    s.state = 'startled'
    s.timer = 0.75
    s.loop = 0
  }

  function steer(dt, t, tx, ty, speedScale) {
    const dx = tx - s.x
    const dy = ty - s.y
    const dist = Math.hypot(dx, dy) || 1e-3
    const speed = Math.min(CRUISE * speedScale, dist * 2.4 + 18)
    let dvx = (dx / dist) * speed
    let dvy = (dy / dist) * speed
    // A bee never flies straight: a lazy sideways weave, and a quicker bob,
    // both dying away on the final approach so the landing is clean.
    const weave = Math.min(1, dist / 130) * 75 * Math.sin(t * 3.1 + s.phase)
    dvx += (-dy / dist) * weave
    dvy += (dx / dist) * weave + Math.sin(t * 7.3 + s.phase) * 22 * Math.min(1, dist / 60)
    const k = Math.min(1, dt * 3.6)
    s.vx += (dvx - s.vx) * k
    s.vy += (dvy - s.vy) * k
    return dist
  }

  function update(dt, t, ctx) {
    s.landed = false
    const blooms = ctx.blooms

    if (s.state === 'offstage') {
      s.timer -= dt
      if (s.timer <= 0 && ctx.enabled && blooms.length) enter(ctx)
    } else if (s.state === 'flying') {
      if (s.target < 0 || s.target >= blooms.length) s.target = pickBloom(blooms, -1)
      const b = blooms[s.target]
      const dist = steer(dt, t, b.x, b.y + PERCH_Y, 1)
      if (s.loop > 0) {
        // Loop-the-loop: swing the velocity round a full turn at speed.
        const sp = Math.max(Math.hypot(s.vx, s.vy), 170)
        const ang = Math.atan2(s.vy, s.vx) + s.loopDir * (TAU / LOOP_SECONDS) * dt
        s.vx = Math.cos(ang) * sp
        s.vy = Math.sin(ang) * sp
        s.loop -= dt
      } else if (dist > 150 && Math.random() < dt * 0.4) {
        s.loop = LOOP_SECONDS
        s.loopDir = Math.random() < 0.5 ? -1 : 1
      }
      if (dist < 4 && s.loop <= 0) {
        s.state = 'perched'
        s.timer = rand(2.4, 5)
        s.landed = true
        s.perchTime = 0
        s.visits++
      }
    } else if (s.state === 'perched') {
      const b = blooms[s.target]
      if (!b) {
        s.state = 'flying'
      } else {
        // Ride the flower as it sways, with a small contented shuffle.
        s.perchTime += dt
        s.x = b.x + Math.sin(s.perchTime * 1.7) * 1.5
        s.y = b.y + PERCH_Y + Math.abs(Math.sin(s.perchTime * 2.3)) * 1.2
        s.vx = 0
        s.vy = 0
        s.timer -= dt
        if (s.timer <= 0) {
          s.vy = 90
          if (s.visits >= 2 + Math.floor(Math.random() * 3)) leave(ctx)
          else {
            s.state = 'flying'
            s.target = pickBloom(blooms, s.target)
          }
        }
      }
    } else if (s.state === 'startled') {
      s.timer -= dt
      // Zig-zag escape.
      const z = Math.sin(t * 26) * 260 * dt
      s.vx += -s.vy * z * 0.01
      s.vy += s.vx * z * 0.01
      s.vx *= 1 - dt * 0.8
      s.vy *= 1 - dt * 0.8
      if (s.timer <= 0) {
        if (Math.random() < 0.45) leave(ctx)
        else {
          s.state = 'flying'
          s.target = pickBloom(blooms, s.target)
        }
      }
    } else if (s.state === 'leaving') {
      const dist = steer(dt, t, s.exitX, s.exitY, 1.35)
      if (dist < 20 || s.x < ctx.bounds.left - 80 || s.x > ctx.bounds.right + 80) {
        s.state = 'offstage'
        s.timer = rand(7, 14)
      }
    }

    if (s.state !== 'perched' && s.state !== 'offstage') {
      s.x += s.vx * dt
      s.y += s.vy * dt
    }

    // Shy: a pointer that comes close sends it off in a hurry.
    const p = ctx.pointer
    if (p.active && (s.state === 'flying' || s.state === 'perched')) {
      if (Math.hypot(p.x - s.x, p.y - s.y) < 46) startle(ctx, p.x, p.y)
    }

    // Face the way it's going, with some hysteresis so a hover doesn't flicker.
    if (s.vx > 30) s.facing = 1
    else if (s.vx < -30) s.facing = -1

    // Banking: a gentle tilt into climbs and dives, or all the way round in a loop.
    let tilt = Math.max(-0.45, Math.min(0.45, s.vy / 320))
    if (s.loop > 0) tilt = Math.atan2(s.vy, s.vx * s.facing)
    sprite.rotation.z = s.facing * tilt
    sprite.position.x = s.x
    sprite.position.y = s.y

    material.uniforms.uTime.value = t
    material.uniforms.uFacing.value = s.facing
    // Wings alternate pose every rendered frame while flying -- the animator's
    // trick for a buzz -- and only flick now and then while it feeds.
    const flying = s.state !== 'perched'
    const buzz = flying || (s.perchTime % 1.6 < 0.35 && s.perchTime > 0.2)
    material.uniforms.uFlap.value = buzz ? (material.uniforms.uFlap.value > 0.6 ? 0.18 : 1) : 0.72

    updateTrail(dt, flying && s.state !== 'offstage')
    sprite.visible = s.state !== 'offstage'
  }

  function updateTrail(dt, drawing) {
    for (const pt of trailPoints) pt.age += dt
    while (trailPoints.length && trailPoints[0].age > TRAIL_SECONDS) trailPoints.shift()
    if (drawing) {
      // The path leaves the bee from its tail, not its middle.
      const tx = s.x - s.facing * 12
      const ty = s.y - 1
      const last = trailPoints[trailPoints.length - 1]
      const d = last ? Math.hypot(tx - last.x, ty - last.y) : Infinity
      if (d > TRAIL_STEP) {
        if (last && d < 200) travelled += d
        trailPoints.push({ x: tx, y: ty, s: travelled, age: 0 })
        if (trailPoints.length > TRAIL_POINTS) trailPoints.shift()
      }
    }
    const n = trailPoints.length
    for (let i = 0; i < n; i++) {
      const pt = trailPoints[i]
      const life = 1 - pt.age / TRAIL_SECONDS
      const o = scratch[i]
      o.x = pt.x
      o.y = pt.y
      o.s = pt.s
      o.w = 2.2 * Math.sqrt(Math.max(life, 0))
      o.f = Math.min(1, life * 2.5)
    }
    trail.write(scratch, n)
  }

  // Sits the bee on a bloom without flying there: the resume page and reduced
  // motion get a still drawing of it at rest.
  function perchAt(b) {
    s.state = 'perched'
    s.target = 0
    s.x = b.x
    s.y = b.y + PERCH_Y
    s.timer = Infinity
    s.perchTime = 1
    sprite.position.set(s.x, s.y, 600)
    sprite.rotation.z = 0
    sprite.visible = true
    material.uniforms.uFlap.value = 0.72
  }

  return {
    object,
    state: s,
    update,
    perchAt,
    // Which bloom is carrying the bee right now, or -1.
    perchedOn() {
      return s.state === 'perched' ? s.target : -1
    },
    setPixelRatio(dpr) {
      material.uniforms.uPixelRatio.value = dpr
      trail.material.uniforms.uPixelRatio.value = dpr
    },
    dispose() {
      sprite.geometry.dispose()
      material.dispose()
      trail.dispose()
    },
  }
}
