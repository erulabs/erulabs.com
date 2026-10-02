// A bumblebee that works the bouquet.
//
// Drawn, not modelled: one quad whose fragment shader paints the bee from
// signed distance fields, in the same coloured pencil and boiling line as the
// plants -- a small field-guide study, head, thorax and banded abdomen, six
// jointed legs, elbowed antennae, veined wings, at roughly true scale against
// the blooms. It flies a wandering path from bloom to bloom, trailing the dotted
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
const SIZE = 28
const CRUISE = 175
const LOOP_SECONDS = 0.95
const TRAIL_POINTS = 96
const TRAIL_SECONDS = 1.9
const TRAIL_STEP = 3
// Where on a bloom the bee stands: feet just on the centre, on the pollen.
const PERCH_Y = 5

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

vec3 col;
float alpha;
float grain;
// Bee units per screen pixel, so a line never thins below what the screen can
// hold -- the whole insect is only a couple of dozen pixels long.
float px;

void wash(float d, vec3 c, float amt) {
  float m = (1.0 - smoothstep(-px, px, d)) * amt;
  col = mix(col, c, m);
  alpha = max(alpha, m);
}

// A graphite line of half-width lw around the zero set of d. Lines finer than
// the pixel grid fade instead of fattening, the way a hard pencil does.
void ink(float d, float lw, float amt) {
  float w = max(lw, px * 0.55);
  amt *= min(1.0, lw / (px * 0.3));
  float o = (1.0 - smoothstep(w - px * 0.6, w + px * 0.6, d)) * amt * grain;
  col = mix(col, uInk, o);
  alpha = max(alpha, o);
}

void outline(float d, vec3 c, float amt, float lw) {
  wash(d, c, amt);
  ink(abs(d), lw, 0.9);
}

// A wing in its own frame: u runs root to tip, v across, with the leading edge
// on -v. Straighter along the costa, rounded behind, narrow at the root.
vec2 wingFrame(vec2 p, vec2 root, float ang) {
  vec2 dir = vec2(cos(ang), sin(ang));
  vec2 q = p - root;
  return vec2(dot(q, dir), dot(q, vec2(-dir.y, dir.x)));
}

float wingShape(vec2 uv, float len, float hw) {
  float v = uv.y < 0.0 ? uv.y * 1.45 : uv.y;
  v /= mix(0.45, 1.0, smoothstep(0.0, 0.55 * len, uv.x));
  return sdEllipse(vec2(uv.x - len * 0.5, v), vec2(len * 0.5, hw));
}

void wing(vec2 p, vec2 root, float ang, float len, float hw, float veins, float amt) {
  vec2 uv = wingFrame(p, root, ang);
  float d = wingShape(uv, len, hw);
  float inside = 1.0 - smoothstep(-px, px, d);
  wash(d, mix(uPaper, vec3(0.86, 0.9, 0.93), 0.9), 0.3 * amt);
  ink(abs(d), 0.17, 0.85 * amt);
  if (veins > 0.0) {
    float L = len;
    float a = veins * amt * inside;
    // Costa and subcosta to the stigma, the radial cell beyond it, and the
    // median vein down the middle of the blade.
    ink(sdSeg(uv, vec2(0.04 * L, -0.42 * hw), vec2(0.6 * L, -0.66 * hw)), 0.12, a);
    ink(sdSeg(uv, vec2(0.6 * L, -0.66 * hw), vec2(0.88 * L, -0.42 * hw)), 0.1, a * 0.8);
    ink(sdSeg(uv, vec2(0.6 * L, -0.2 * hw), vec2(0.88 * L, -0.42 * hw)), 0.1, a * 0.8);
    ink(sdSeg(uv, vec2(0.06 * L, 0.0), vec2(0.58 * L, -0.06 * hw)), 0.1, a * 0.7);
    ink(sdSeg(uv, vec2(0.58 * L, -0.06 * hw), vec2(0.6 * L, -0.66 * hw)), 0.1, a * 0.7);
    ink(sdSeg(uv, vec2(0.58 * L, -0.06 * hw), vec2(0.74 * L, 0.42 * hw)), 0.1, a * 0.55);
    wash(sdEllipse(uv - vec2(0.6 * L, -0.68 * hw), vec2(0.5, 0.2)), uInk, a * 0.6);
  }
}

// A leg seen from the side: femur, tibia, tarsus, a little thicker at the top.
void leg(vec2 p, vec2 a, vec2 b, vec2 c, vec2 e, float amt) {
  ink(sdSeg(p, a, b), 0.3, amt);
  ink(sdSeg(p, b, c), 0.22, amt);
  ink(sdSeg(p, c, e), 0.14, amt);
}

void main() {
  vec2 p = (vUv - 0.5) * uSize;
  p.x *= uFacing;
  px = max(length(fwidth(p)) * 0.7071, 1e-3);
  // The same boil as the plants: a few hand-drawn takes, cycled.
  float take = mod(floor(uTime * uBoilHz), 4.0);
  p += (vec2(vnoise(p * 0.45 + take * 3.1), vnoise(p.yx * 0.45 + take * 5.7 + 9.0)) - 0.5) * 0.45;

  vec2 sp = gl_FragCoord.xy / uPixelRatio;
  float tooth = vnoise(sp * 0.9) * 0.55 + vnoise(sp * 2.7) * 0.3 + vnoise(sp * 6.1) * 0.15;
  grain = mix(0.62, 1.0, smoothstep(0.24, 0.7, tooth));
  col = uPaper;
  alpha = 0.0;

  // A field-guide palette: ochre hair, sepia cuticle, a pinch of pollen.
  vec3 ochre = hsv2rgb(vec3(0.105, 0.58, 0.88));
  vec3 sepia = vec3(0.37, 0.28, 0.21);
  vec3 dark = vec3(0.24, 0.2, 0.19);
  vec3 pollen = hsv2rgb(vec3(0.115, 0.72, 0.97));
  float speck = smoothstep(0.6, 0.78, vnoise(p * 2.6 + 4.0));

  // The far-side legs, fainter and behind the body, each in its own stance.
  leg(p, vec2(2.6, -2.0), vec2(4.3, -2.8), vec2(4.9, -4.8), vec2(5.8, -5.4), 0.55);
  leg(p, vec2(0.8, -2.4), vec2(1.5, -4.0), vec2(0.9, -5.5), vec2(0.4, -5.9), 0.55);
  leg(p, vec2(-1.0, -2.0), vec2(-2.0, -3.6), vec2(-3.4, -5.3), vec2(-3.6, -6.0), 0.55);

  // Sting, just showing at the tip.
  ink(sdSeg(p, vec2(-12.4, -2.1), vec2(-13.3, -2.6)), 0.12, 0.9);

  // Abdomen: an egg tapering to the tip, five tergites, each with a sepia band
  // across its back edge.
  vec2 ac = vec2(-8.0, -0.7);
  vec2 aq = rot(-0.2) * (p - ac);
  float taper = mix(1.0, 0.58, smoothstep(0.0, 4.8, -aq.x));
  float dAb = sdEllipse(vec2(aq.x, aq.y / taper), vec2(4.8, 3.0)) * taper;
  float sx = aq.x + aq.y * aq.y * 0.09;
  float seg = fract((sx + 3.7) / 1.75);
  float bandMask = smoothstep(0.42, 0.52, seg) * step(-4.2, sx);
  vec3 abCol = mix(ochre, sepia, bandMask * 0.85);
  abCol = mix(abCol, sepia, smoothstep(0.5, -2.8, aq.y) * 0.3);
  abCol = mix(abCol, dark, speck * 0.25);
  outline(dAb, mix(uPaper, abCol, 0.88 * grain), 1.0, 0.2);
  float abIn = 1.0 - smoothstep(-px, px, dAb);
  for (int i = 0; i < 4; i++) {
    float bx = 2.05 - float(i) * 1.75;
    ink(abs(sx - bx), 0.1, 0.55 * abIn * smoothstep(-3.2, -1.0, -abs(aq.y)));
  }

  // Thorax: round and hairy -- the outline frays with the hair.
  vec2 tc = vec2(0.0, 0.5);
  float fuzz = (vnoise(p * 3.1 + take) - 0.5) * 0.55;
  float dTh = sdEllipse(p - tc, vec2(3.5, 3.2)) + fuzz;
  vec3 thCol = mix(ochre, sepia, 0.35 + smoothstep(1.5, -3.0, p.y - tc.y) * 0.35);
  thCol = mix(thCol, dark, speck * 0.45);
  outline(dTh, mix(uPaper, thCol, 0.9 * grain), 1.0, 0.18);
  // A waist: the petiole between thorax and abdomen.
  ink(sdSeg(p, vec2(-3.3, -0.4), vec2(-3.75, -0.6)), 0.55, 0.8);

  // Head: oval, tipped forward. From the side it is mostly compound eye, a
  // long kidney against the back of the head, with the paler face in front.
  vec2 hc = vec2(4.95, 0.1);
  vec2 hq = rot(0.28) * (p - hc);
  float dHead = sdEllipse(hq, vec2(1.85, 2.55));
  outline(dHead, mix(uPaper, mix(ochre, sepia, 0.7), 0.85 * grain), 1.0, 0.16);
  vec2 eq = hq - vec2(-0.35, 0.3);
  eq.x -= eq.y * eq.y * 0.06;
  float dEye = sdEllipse(eq, vec2(0.85, 1.85));
  wash(dEye, mix(dark, sepia, 0.35 * speck), 0.9 * grain);
  ink(abs(dEye), 0.08, 0.5);
  // Mandible.
  ink(sdSeg(p, vec2(5.9, -2.15), vec2(6.65, -2.55)), 0.16, 0.9);

  // Antennae, elbowed: a short scape up from the face, then the flagellum
  // bending forward and down.
  vec2 s0 = vec2(6.1, 1.7);
  ink(sdSeg(p, s0, vec2(7.0, 3.5)), 0.15, 1.0);
  ink(sdSeg(p, vec2(7.0, 3.5), vec2(8.6, 3.9)), 0.13, 1.0);
  ink(sdSeg(p, vec2(8.6, 3.9), vec2(9.9, 2.9)), 0.12, 1.0);
  ink(sdSeg(p, s0 - vec2(0.3, -0.2), vec2(6.1, 3.9)), 0.13, 0.55);
  ink(sdSeg(p, vec2(6.1, 3.9), vec2(7.4, 4.7)), 0.12, 0.55);
  ink(sdSeg(p, vec2(7.4, 4.7), vec2(8.4, 4.4)), 0.11, 0.55);

  // Near legs. The hind tibia carries a pollen basket.
  leg(p, vec2(2.0, -2.2), vec2(3.5, -3.3), vec2(3.8, -5.3), vec2(4.9, -5.7), 1.0);
  leg(p, vec2(0.0, -2.6), vec2(0.3, -4.3), vec2(-0.7, -5.5), vec2(-1.4, -5.8), 1.0);
  leg(p, vec2(-1.6, -2.3), vec2(-3.0, -3.9), vec2(-4.9, -5.0), vec2(-5.4, -5.9), 1.0);
  outline(sdEllipse(rot(0.48) * (p - vec2(-4.15, -4.5)), vec2(0.95, 0.6)), mix(uPaper, pollen, 0.9 * grain), 1.0, 0.12);

  // Wings, rooted on the back of the thorax. At rest they lie back over the
  // abdomen; in flight they alternate between two strokes, each with the faint
  // ghost of the other -- a wing too fast to see.
  float flap = uFlap;
  float ghost = flap > 0.0 ? 1.45 - flap : 0.0;
  float rest = 3.26;
  float aF = mix(rest, 1.5, flap);
  float aG = mix(rest, 1.5, ghost);
  if (flap > 0.0) {
    wing(p, vec2(-0.6, 2.7), aG + 0.25, 6.8, 1.4, 0.0, 0.3);
    wing(p, vec2(0.4, 3.0), aG, 10.0, 1.9, 0.0, 0.3);
  }
  wing(p, vec2(-0.6, 2.7), aF + 0.25 * flap + 0.06, 6.8, 1.4, 0.0, 1.0);
  wing(p, vec2(0.4, 3.0), aF, 10.0, 1.9, 0.75, 1.0);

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
      uFlap: { value: 0 },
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
    // Wings alternate stroke every rendered frame while flying -- the animator's
    // trick for a buzz -- and only flick now and then while it feeds; otherwise
    // they lie folded back over the abdomen (0).
    const flying = s.state !== 'perched'
    const buzz = flying || (s.perchTime % 1.6 < 0.35 && s.perchTime > 0.2)
    material.uniforms.uFlap.value = buzz ? (material.uniforms.uFlap.value > 0.7 ? 0.45 : 1) : 0

    updateTrail(dt, flying && s.state !== 'offstage')
    sprite.visible = s.state !== 'offstage'
  }

  function updateTrail(dt, drawing) {
    for (const pt of trailPoints) pt.age += dt
    while (trailPoints.length && trailPoints[0].age > TRAIL_SECONDS) trailPoints.shift()
    if (drawing) {
      // The path leaves the bee from its tail, not its middle.
      const tx = s.x - s.facing * 13
      const ty = s.y - 2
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
      o.w = 1.4 * Math.sqrt(Math.max(life, 0))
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
    material.uniforms.uFlap.value = 0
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
