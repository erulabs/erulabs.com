// Builds one merged skinned BufferGeometry for the whole plant.
//
// Everything is authored in the STRAIGHT bind pose: tubes run along +Y, ribbons
// lie in the XY plane extending +Y. All curvature -- stem arc, leaf droop, petal
// splay and curl, wind -- comes from bone rotations. That keeps this file
// loop-simple, gives every joint something meaningful to do so the physics reads
// everywhere, and makes linear blend skinning safe because nothing twists.
//
// NOT a candidate for instancing: dryad-style leaf instancing works because its
// leaves are rigid. Ours are skinned by unique bones and share this one mesh.

import { BufferAttribute, BufferGeometry } from 'three'

import { KIND_LEAF, KIND_PETAL, KIND_RECEPTACLE, KIND_STAMEN, KIND_STEM } from './genome.js'
import { createRng } from './rng.js'

const RADIAL_SEGMENTS = 7
// Enough cross-panels for a curved lamina and an actual raised midrib.
const CROSS_SEGMENTS = 9
// Fine enough that a broad petal's edge reads as grown rather than folded paper.
const RINGS_PER_BONE = 4
const DOME_RINGS = 7
const DOME_SEGMENTS = 28
const TAIL_RING_SPACING = 48

const TEETH = 7

function smoothstep(a, b, x) {
  const t = Math.min(Math.max((x - a) / (b - a), 0), 1)
  return t * t * (3 - 2 * t)
}

// Width profiles, normalised to [0,1] of the organ's half width.
function widthAt(organ, t) {
  if (organ.profile === 'petal') {
    // Obovate paddle: already broad where it leaves the receptacle, at full width
    // a third of the way out, and held there until it rounds off at the end. Both
    // ends matter for a full head. A petal that tapers to a point at its base
    // leaves a wedge of bare paper against its neighbour at the centre; one that
    // tapers to a point at its tip leaves the same wedge out where the whorl is
    // widest, which is most of what makes a big bloom read as a wheel of spokes.
    const base = organ.baseWidth
    const body = base + (1 - base) * smoothstep(0, 0.3, t)
    const shoulder = organ.shoulder ?? 0.72
    const tipRound = organ.tipRound ?? 0.6
    const taper = smoothstep(shoulder, 1, t)
    const end = Math.pow(Math.max(0, 1 - taper * taper), 0.4 + (1 - tipRound) * 0.65)
    const waistAt = organ.waistAt ?? 0.42
    const waistDist = (t - waistAt) / 0.18
    const waist = 1 - (organ.waist || 0) * Math.exp(-waistDist * waistDist)
    return body * end * waist
  }
  switch (organ.profile) {
    // Spear: widest a quarter of the way out, then a long taper to a sharp tip.
    // Bird-of-paradise sepals, spider-lily tepals, the strelitzia beak.
    case 'lance':
      return Math.pow(Math.sin(Math.PI * Math.pow(t, 0.55)), 1.15)
    // Strap: nearly parallel-sided with a blunt end, like an allium or orchid leaf.
    case 'strap':
      return (0.35 + 0.65 * smoothstep(0, 0.1, t)) * Math.sqrt(Math.max(0, 1 - Math.pow(t, 8)))
    // Heart: broad from the very base, drawn to a point. Paired with baseLobe,
    // which pushes the base corners back past the attachment into two lobes.
    case 'heart':
      return (0.62 + 0.38 * smoothstep(0, 0.22, t)) * Math.pow(Math.max(0, 1 - smoothstep(0.22, 1, t)), 0.85)
    // Orchid labellum: a narrow claw that flares into a broad rounded lip.
    case 'lip':
      return (
        (0.22 + 0.78 * smoothstep(0.08, 0.5, t)) * Math.pow(Math.max(0, 1 - Math.pow(smoothstep(0.55, 1, t), 2)), 0.45)
      )
    // Calla spathe: narrow where it wraps the stalk, widest across the mouth,
    // then drawn out into the little tail that curls back.
    case 'spathe':
      return (0.3 + 0.7 * smoothstep(0, 0.62, t)) * Math.pow(Math.max(0, 1 - smoothstep(0.66, 1, t)), 0.75)
    // Elliptic: an orchid sepal, a fuchsia skirt petal.
    case 'ellipse':
      return Math.max(0.22 * (1 - t), Math.pow(Math.sin(Math.PI * t), 0.6))
    default:
      // Lanceolate leaf: narrow at the petiole, widest around 45%, drawn to a point.
      return Math.pow(Math.sin(Math.PI * Math.pow(t, 0.8)), 0.8)
  }
}

function organAO(kind) {
  if (kind === KIND_PETAL) return 0.5
  if (kind === KIND_STAMEN) return 0.75
  if (kind === KIND_RECEPTACLE) return 0.45
  if (kind === KIND_LEAF) return 0.72
  return 0.85
}

// Staggered bloom-in. Ordered so the drawing reads as one continuous sweep up the
// plant: the stem draws itself bottom to top, each leaf unfurls as the sweep
// passes its insertion height, and the flower opens last.
function growthOffset(kind, heightFrac, param, growAt) {
  // Bloom parts can say when they arrive: a strelitzia's crest has to wait for
  // the beak it climbs out of, and stamens unfurl only once the petals are open.
  if (growAt !== undefined) return growAt + param * 0.08
  if (kind === KIND_STEM) return param * 0.55
  if (kind === KIND_STAMEN) return 0.76 + param * 0.1
  if (kind === KIND_LEAF) return 0.08 + heightFrac * 0.5 + param * 0.06
  if (kind === KIND_RECEPTACLE) return 0.6
  return 0.66 + param * 0.08
}

// Gradient stops are [t, [h, s, v]]. Hue takes the short way round, so a stop
// at 0.98 and one at 0.02 blend through red rather than through the whole wheel.
function sampleGradient(stops, t, out) {
  let i = 0
  while (i < stops.length - 2 && t > stops[i + 1][0]) i++
  const a = stops[i]
  const b = stops[Math.min(i + 1, stops.length - 1)]
  const span = b[0] - a[0]
  const f = span > 1e-6 ? Math.min(Math.max((t - a[0]) / span, 0), 1) : 0
  const ca = a[1]
  const cb = b[1]
  let ha = ca[0]
  let hb = cb[0]
  if (hb - ha > 0.5) ha += 1
  if (ha - hb > 0.5) hb += 1
  out[0] = ha + (hb - ha) * f
  out[1] = ca[1] + (cb[1] - ca[1]) * f
  out[2] = ca[2] + (cb[2] - ca[2]) * f
}

function organColor(genome, organ, param, out) {
  const kind = organ.kind
  // Exotic organs carry their own pigment: a passionflower's banded corona or a
  // strelitzia's orange crest has nothing to do with the genome's one petal hue.
  if (organ.gradient) {
    sampleGradient(organ.gradient, param, out)
    return
  }
  if (kind === KIND_RECEPTACLE || kind === KIND_STAMEN) {
    out[0] = genome.centerHue
    out[1] = genome.centerSat
    out[2] = genome.centerVal
  } else if (kind === KIND_PETAL) {
    let throat = genome.throatHue
    let petal = genome.petalHue
    if (petal - throat > 0.5) throat += 1
    if (throat - petal > 0.5) petal += 1
    const throatMix = smoothstep(0.04, 0.48, param)
    out[0] = throat + (petal + genome.petalTipHueShift * param - throat) * throatMix + (organ.hueShift || 0)
    out[1] = genome.petalSat * (0.9 - 0.2 * param) * (organ.satScale || 1)
    out[2] =
      (genome.petalBaseVal + (genome.petalVal - genome.petalBaseVal) * smoothstep(0, 0.72, param)) *
      (organ.valueScale || 1)
  } else {
    out[0] = genome.foliageHue
    out[1] = genome.foliageSat
    out[2] = genome.foliageVal + genome.foliageTipLift * param
  }
}

function organCounts(organ) {
  if (organ.shape === 'dome') {
    return {
      vertices: (DOME_RINGS + 1) * DOME_SEGMENTS,
      indices: DOME_RINGS * DOME_SEGMENTS * 6,
    }
  }
  if (organ.shape === 'blob' || organ.shape === 'fringe') {
    const { rings, segs } = sheetResolution(organ)
    return { vertices: (rings + 1) * (segs + 1), indices: rings * segs * 6 }
  }
  const tailStations = organ.tailLength ? Math.ceil(organ.tailLength / TAIL_RING_SPACING) : 0
  const stations = organ.bones.length * RINGS_PER_BONE + 1 + tailStations
  if (organ.shape === 'ribbon') {
    return {
      vertices: stations * CROSS_SEGMENTS,
      indices: (stations - 1) * (CROSS_SEGMENTS - 1) * 6,
    }
  }
  // One extra vertex per ring closes the seam with its own UV, so a stroke that
  // runs round the stalk doesn't bunch into a dark stripe where the angle wraps.
  return { vertices: stations * (RADIAL_SEGMENTS + 1), indices: (stations - 1) * RADIAL_SEGMENTS * 6 }
}

function createWriter(vertexCount, indexCount) {
  return {
    v: 0,
    i: 0,
    position: new Float32Array(vertexCount * 3),
    normal: new Float32Array(vertexCount * 3),
    skinIndex: new Uint16Array(vertexCount * 4),
    skinWeight: new Float32Array(vertexCount * 4),
    outlineDir: new Float32Array(vertexCount * 3),
    organBase: new Float32Array(vertexCount * 3),
    hsv: new Float32Array(vertexCount * 3),
    param: new Float32Array(vertexCount),
    kind: new Float32Array(vertexCount),
    radius: new Float32Array(vertexCount),
    arc: new Float32Array(vertexCount),
    growth: new Float32Array(vertexCount),
    hatchSeed: new Float32Array(vertexCount),
    ao: new Float32Array(vertexCount),
    hull: new Float32Array(vertexCount),
    across: new Float32Array(vertexCount),
    uv: new Float32Array(vertexCount * 2),
    accent: new Float32Array(vertexCount * 3),
    style: new Float32Array(vertexCount * 4),
    index: vertexCount > 65535 ? new Uint32Array(indexCount) : new Uint16Array(indexCount),
  }
}

// Walks an organ's chain and yields, per station, the distance along it, the
// normalised parameter, and the two bones that station is skinned to.
function stationAt(spec, organ, cum, r) {
  const bones = organ.bones
  const n = bones.length
  const u = r / RINGS_PER_BONE
  const k = Math.min(Math.floor(u), n - 1)
  const t = u - k

  // Bone-centre weighting: a vertex at the middle of a bone is fully that bone's,
  // and a vertex on a joint is an even 50/50 blend. That is what makes a bend
  // smooth instead of creasing at the joint ring.
  const f = u - 0.5
  const i0 = Math.floor(f)
  const frac = f - i0

  return {
    dist: cum[k] + t * spec.length[bones[k]],
    param: organ.length > 0 ? (cum[k] + t * spec.length[bones[k]]) / organ.length : 0,
    lerp: t,
    node: k,
    boneA: bones[Math.min(Math.max(i0, 0), n - 1)],
    boneB: bones[Math.min(Math.max(i0 + 1, 0), n - 1)],
    weightA: 1 - frac,
    weightB: frac,
  }
}

function cumulative(spec, organ) {
  const bones = organ.bones
  const cum = new Float32Array(bones.length + 1)
  for (let k = 0; k < bones.length; k++) cum[k + 1] = cum[k] + spec.length[bones[k]]
  return cum
}

function writeShared(w, vi, st, organ, genome, hatchSeed, hsv, ox, oy, oz) {
  w.skinIndex[vi * 4] = st.boneA
  w.skinIndex[vi * 4 + 1] = st.boneB
  w.skinWeight[vi * 4] = st.weightA
  w.skinWeight[vi * 4 + 1] = st.weightB

  organColor(genome, organ, st.param, hsv)
  w.hsv[vi * 3] = hsv[0]
  w.hsv[vi * 3 + 1] = hsv[1]
  w.hsv[vi * 3 + 2] = hsv[2]

  // Where this organ sprouts from, in bind space. The bloom-in animation
  // collapses each organ toward this point, so it unfurls from its base rather
  // than scaling about the origin.
  w.organBase[vi * 3] = ox
  w.organBase[vi * 3 + 1] = oy
  w.organBase[vi * 3 + 2] = oz

  // Pattern pigment and which marks to make with it: spots, veins, a picotee
  // edge, and the texture mode (0 hatched, 1 stippled, 2 threads, 3 glossy).
  const accent = organ.accent
  if (accent) {
    w.accent[vi * 3] = accent[0]
    w.accent[vi * 3 + 1] = accent[1]
    w.accent[vi * 3 + 2] = accent[2]
  }
  const style = organ.style
  if (style) {
    w.style[vi * 4] = style[0] || 0
    w.style[vi * 4 + 1] = style[1] || 0
    w.style[vi * 4 + 2] = style[2] || 0
    w.style[vi * 4 + 3] = style[3] || 0
  }

  w.param[vi] = st.param
  w.kind[vi] = organ.kind
  w.growth[vi] = Math.min(growthOffset(organ.kind, organ.heightFrac, st.param, organ.growAt), 1)
  w.hatchSeed[vi] = hatchSeed
  w.ao[vi] = organAO(organ.kind) + (1 - organAO(organ.kind)) * st.param
}

function emitTube(w, spec, organ, genome, hatchSeed, hsv) {
  const bodyStations = organ.bones.length * RINGS_PER_BONE + 1
  const tailStations = organ.tailLength ? Math.ceil(organ.tailLength / TAIL_RING_SPACING) : 0
  const stations = bodyStations + tailStations
  const baseVertex = w.v
  const cum = cumulative(spec, organ)

  const ox = spec.bindPos[organ.bones[0] * 3]
  const oy = spec.bindPos[organ.bones[0] * 3 + 1]
  const oz = spec.bindPos[organ.bones[0] * 3 + 2]

  for (let r = 0; r < stations; r++) {
    const inTail = r < tailStations
    const tailT = inTail ? 1 - r / tailStations : 0
    const st = inTail
      ? {
          dist: -organ.tailLength * tailT,
          param: 0,
          boneA: organ.bones[0],
          boneB: organ.bones[0],
          weightA: 1,
          weightB: 0,
        }
      : stationAt(spec, organ, cum, r - tailStations)
    const radius = inTail
      ? organ.radii[0] * (1 + tailT * 0.12)
      : organ.radii[st.node] + (organ.radii[st.node + 1] - organ.radii[st.node]) * st.lerp
    const tailX = inTail ? Math.sin(tailT * 2.2 + hatchSeed) * tailT * 7 : 0
    const tailZ = inTail ? Math.sin(tailT * 1.7 + hatchSeed * 0.7) * tailT * 4 : 0

    for (let a = 0; a <= RADIAL_SEGMENTS; a++) {
      const angle = (a / RADIAL_SEGMENTS) * Math.PI * 2
      const cx = Math.cos(angle)
      const cz = Math.sin(angle)
      const vi = w.v

      w.position[vi * 3] = ox + tailX + cx * radius
      w.position[vi * 3 + 1] = oy + st.dist
      w.position[vi * 3 + 2] = oz + tailZ + cz * radius

      w.normal[vi * 3] = cx
      w.normal[vi * 3 + 2] = cz

      // A tube is closed and convex, so its own normal is a valid silhouette
      // direction. Ribbons are not, and author this differently below. A hair
      // like an allium pedicel opts out: a contour either side of a 1px line
      // turns it into a dark spoke.
      if (organ.outline !== false) {
        w.outlineDir[vi * 3] = cx
        w.outlineDir[vi * 3 + 2] = cz
      }

      w.radius[vi] = radius
      w.arc[vi] = st.dist + angle * radius
      w.uv[vi * 2] = st.dist
      w.uv[vi * 2 + 1] = angle * radius
      writeShared(w, vi, st, organ, genome, hatchSeed, hsv, ox, oy, oz)
      w.hull[vi] = organ.outline === false ? 0 : 1
      w.v++
    }
  }

  const ring = RADIAL_SEGMENTS + 1
  for (let r = 0; r < stations - 1; r++) {
    for (let a = 0; a < RADIAL_SEGMENTS; a++) {
      const a1 = a + 1
      const lo0 = baseVertex + r * ring + a
      const lo1 = baseVertex + r * ring + a1
      const hi0 = baseVertex + (r + 1) * ring + a
      const hi1 = baseVertex + (r + 1) * ring + a1
      w.index[w.i++] = lo0
      w.index[w.i++] = hi0
      w.index[w.i++] = lo1
      w.index[w.i++] = lo1
      w.index[w.i++] = hi0
      w.index[w.i++] = hi1
    }
  }
}

function emitRibbon(w, spec, organ, genome, hatchSeed, hsv) {
  const stations = organ.bones.length * RINGS_PER_BONE + 1
  const baseVertex = w.v
  const cum = cumulative(spec, organ)

  const ox = spec.bindPos[organ.bones[0] * 3]
  const oy = spec.bindPos[organ.bones[0] * 3 + 1]
  const oz = spec.bindPos[organ.bones[0] * 3 + 2]

  // Which local axis the blade's width runs along, X or Z. It matters because the
  // bone carrying the organ is rotated azimuth-about-Y and then bent about Z: a
  // blade authored across X ends up with its width swinging into the vertical and
  // its face pointing tangentially, so it stands on edge like a windmill vane and
  // vanishes for every azimuth that happens to point at the camera. Local Z stays
  // tangential to the whorl under that rotation whatever the bend, which puts the
  // face along the flower's axis -- what headTilt then tips toward the viewer.
  // A leaf wants the opposite: its face up, presented to the sky, so it keeps X.
  const across = organ.across ?? (organ.kind === KIND_PETAL ? 2 : 0)
  const fold = across === 2 ? 0 : 2

  for (let r = 0; r < stations; r++) {
    const st = stationAt(spec, organ, cum, r)
    let halfWidth = organ.halfWidth * widthAt(organ, st.param)
    if (organ.serration > 0) {
      halfWidth *= 1 + organ.serration * 0.3 * Math.sin(st.param * Math.PI * 2 * TEETH)
    }
    if (organ.edgeWave > 0) {
      const lobes = organ.edgeLobes || 2.5 + hatchSeed * 0.11
      halfWidth *= 1 + organ.edgeWave * Math.sin(st.param * Math.PI * 2 * lobes + hatchSeed)
    }
    const isTip = r === stations - 1

    // Roll curls the blade's cross-section into an arc of constant width: a calla
    // spathe wrapped into a funnel at its base and opening out at the lip, or a
    // fuchsia's skirt. Zero is the old flat blade exactly.
    const rollBase = organ.roll || 0
    const roll =
      rollBase + ((organ.rollTip ?? rollBase) - rollBase) * smoothstep(organ.rollFrom ?? 0, organ.rollTo ?? 1, st.param)
    const ruffle = organ.ruffle || 0
    const lobePhase = st.param * Math.PI * 2 * (organ.edgeLobes || 3) + hatchSeed

    for (let c = 0; c < CROSS_SEGMENTS; c++) {
      const xn = (c / (CROSS_SEGMENTS - 1)) * 2 - 1
      const vi = w.v
      const asymmetricWidth = halfWidth * Math.max(0.82, 1 + (organ.asymmetry || 0) * xn)
      const tipZone = smoothstep(organ.shoulder ?? 0.7, 1, st.param)
      const edgeRetreat = (organ.tipRound || 0) * organ.halfWidth * 0.16 * Math.pow(Math.abs(xn), 1.7) * tipZone
      const notchRetreat =
        (organ.tipNotch || 0) * organ.halfWidth * (1 - smoothstep(0.05, 0.62, Math.abs(xn))) * tipZone
      // Heart lobes: the base corners pulled back behind the point of attachment.
      const lobeRetreat =
        (organ.baseLobe || 0) * organ.halfWidth * Math.pow(Math.abs(xn), 1.5) * (1 - smoothstep(0, 0.3, st.param))
      const twist = (organ.twist || 0) * xn * Math.sin(Math.PI * st.param)
      const theta = xn * roll
      let acrossPos = xn * asymmetricWidth
      let foldPos = 0
      if (Math.abs(roll) > 1e-3) {
        const R = asymmetricWidth / roll
        acrossPos = R * Math.sin(theta)
        foldPos = R * (1 - Math.cos(theta))
      }
      // An out-of-plane wave that grows toward the rim: hibiscus and cattleya
      // petals are ruffled, not scalloped, and only bending the edge says so.
      const ruffleLift =
        ruffle *
        organ.halfWidth *
        xn *
        xn *
        Math.sin(lobePhase + Math.sign(xn) * 1.3) *
        smoothstep(0.15, 0.75, st.param)
      // Raised midrib. A flat blade reads as a paper cut-out; the crease is what
      // makes it catch light like a leaf. Scaled by the LOCAL width so the fold is
      // a channel of constant angle -- scaling it by the organ's widest point
      // instead crimps the narrow base almost shut, which on a broad petal shows
      // up as exactly the gap the base width is there to close.
      w.position[vi * 3] = ox
      w.position[vi * 3 + 1] = oy + st.dist - edgeRetreat - notchRetreat - lobeRetreat
      w.position[vi * 3 + 2] = oz
      w.position[vi * 3 + across] += acrossPos
      w.position[vi * 3 + fold] +=
        foldPos + organ.crease * asymmetricWidth * (1 - Math.abs(xn)) + twist * organ.halfWidth * 0.45 + ruffleLift

      // Analytic normal of the creased surface. A fold proportional to the local
      // width has a constant cross-slope, so this is just the crease depth; the
      // roll then turns it by the arc angle.
      const slope = organ.crease * Math.sign(xn) + (organ.twist || 0) * Math.sin(Math.PI * st.param) * 0.45
      const tilt = Math.atan(slope) - theta
      w.normal[vi * 3 + across] = Math.sin(tilt)
      w.normal[vi * 3 + fold] = Math.cos(tilt)

      // Only boundary vertices grow the silhouette. Interior ones must be exactly
      // zero: a flat ribbon's normal points out of its own plane, so extruding
      // along it produces no outline at all when the leaf faces the camera.
      if (Math.abs(xn) > 0.99) {
        w.outlineDir[vi * 3 + across] = Math.sign(xn)
      } else if (isTip) {
        w.outlineDir[vi * 3 + 1] = 1
      }

      w.radius[vi] = Math.max(halfWidth, 0.35)
      w.arc[vi] = st.dist + xn * halfWidth
      w.uv[vi * 2] = st.dist
      w.uv[vi * 2 + 1] = xn * asymmetricWidth
      writeShared(w, vi, st, organ, genome, hatchSeed, hsv, ox, oy, oz)
      w.across[vi] = xn
      w.v++
    }
  }

  // Wind so the front face is the one the normal points out of. Across X with
  // the fold in Z that is (a, b, c); across Z with the fold in X the axes swap
  // handedness, and without flipping it every petal shades as if lit from
  // behind and is treated as its own back face.
  const flip = across === 2
  for (let r = 0; r < stations - 1; r++) {
    for (let c = 0; c < CROSS_SEGMENTS - 1; c++) {
      const a = baseVertex + r * CROSS_SEGMENTS + c
      const b = a + 1
      const cc = baseVertex + (r + 1) * CROSS_SEGMENTS + c
      const d = cc + 1
      w.index[w.i++] = a
      w.index[w.i++] = flip ? cc : b
      w.index[w.i++] = flip ? b : cc
      w.index[w.i++] = b
      w.index[w.i++] = flip ? cc : d
      w.index[w.i++] = flip ? d : cc
    }
  }
}

function emitDome(w, spec, organ, genome, hatchSeed, hsv) {
  const bone = organ.bones[0]
  const baseVertex = w.v
  const ox = spec.bindPos[bone * 3]
  const oy = spec.bindPos[bone * 3 + 1]
  const oz = spec.bindPos[bone * 3 + 2]

  for (let ring = 0; ring <= DOME_RINGS; ring++) {
    const u = ring / DOME_RINGS
    const phi = u * Math.PI * 0.5
    const radial = organ.radius * Math.sin(phi)
    const lift = (organ.frontOffset || 0) + organ.depth * Math.cos(phi)

    for (let a = 0; a < DOME_SEGMENTS; a++) {
      const angle = (a / DOME_SEGMENTS) * Math.PI * 2
      const cx = Math.cos(angle)
      const cz = Math.sin(angle)
      const vi = w.v
      const st = {
        param: u,
        boneA: bone,
        boneB: bone,
        weightA: 1,
        weightB: 0,
      }

      w.position[vi * 3] = ox + cx * radial
      w.position[vi * 3 + 1] = oy + lift
      w.position[vi * 3 + 2] = oz + cz * radial

      const nx = cx * Math.sin(phi)
      const ny = Math.cos(phi)
      const nz = cz * Math.sin(phi)
      w.normal[vi * 3] = nx
      w.normal[vi * 3 + 1] = ny
      w.normal[vi * 3 + 2] = nz

      if (ring === DOME_RINGS) {
        w.outlineDir[vi * 3] = cx
        w.outlineDir[vi * 3 + 2] = cz
      }

      w.radius[vi] = organ.radius
      w.arc[vi] = u * organ.radius + angle * organ.radius
      w.uv[vi * 2] = cx * radial
      w.uv[vi * 2 + 1] = cz * radial
      writeShared(w, vi, st, organ, genome, hatchSeed, hsv, ox, oy, oz)
      w.across[vi] = Math.sin(angle)
      w.v++
    }
  }

  for (let ring = 0; ring < DOME_RINGS; ring++) {
    for (let a = 0; a < DOME_SEGMENTS; a++) {
      const a1 = (a + 1) % DOME_SEGMENTS
      const inner0 = baseVertex + ring * DOME_SEGMENTS + a
      const inner1 = baseVertex + ring * DOME_SEGMENTS + a1
      const outer0 = baseVertex + (ring + 1) * DOME_SEGMENTS + a
      const outer1 = baseVertex + (ring + 1) * DOME_SEGMENTS + a1
      // Counter-clockwise from outside, so gl_FrontFacing agrees with the
      // authored normal and the shader doesn't flip the dome's lighting.
      w.index[w.i++] = inner0
      w.index[w.i++] = inner1
      w.index[w.i++] = outer0
      w.index[w.i++] = inner1
      w.index[w.i++] = outer1
      w.index[w.i++] = outer0
    }
  }
}

function sheetResolution(organ) {
  if (organ.shape === 'fringe') {
    // Four segments per spike, or the teeth alias into a ragged polygon.
    const spikes = organ.spikes || 0
    return { rings: organ.rings || 6, segs: spikes > 0 ? spikes * 4 : 32 }
  }
  return { rings: organ.rings || 10, segs: organ.segs || 20 }
}

// Shared by blob and fringe: a (rings+1) x (segs+1) sheet, the last column
// duplicating the first so the UV doesn't wrap mid-quad.
function emitSheetIndices(w, baseVertex, rings, segs) {
  const row = segs + 1
  for (let r = 0; r < rings; r++) {
    for (let a = 0; a < segs; a++) {
      const i0 = baseVertex + r * row + a
      const i1 = i0 + 1
      const o0 = i0 + row
      const o1 = o0 + 1
      // Counter-clockwise seen from outside (blob) or from the bone's +Y side
      // (fringe). The inverted-hull outline discards front faces, so a sheet
      // wound the other way gets its outline drawn straight over its fill.
      w.index[w.i++] = i0
      w.index[w.i++] = i1
      w.index[w.i++] = o0
      w.index[w.i++] = i1
      w.index[w.i++] = o1
      w.index[w.i++] = o0
    }
  }
}

// A closed ellipsoid riding on one bone: anthers, stigma knobs, a protea's cone,
// an allium's globe, a calla's spadix tip. Closed and convex, so it outlines like
// a tube -- as an inverted hull -- and its own normal is a fine extrusion
// direction. `bump` roughens the surface into florets.
function emitBlob(w, spec, organ, genome, hatchSeed, hsv) {
  const bone = organ.bones[0]
  const baseVertex = w.v
  const { rings, segs } = sheetResolution(organ)
  const bx = spec.bindPos[bone * 3]
  const by = spec.bindPos[bone * 3 + 1]
  const bz = spec.bindPos[bone * 3 + 2]
  const cx0 = bx + (organ.offsetX || 0)
  const cy0 = by + (organ.frontOffset || 0)
  const cz0 = bz + (organ.offsetZ || 0)
  const r = organ.radius
  const depth = organ.depth ?? r
  const bump = organ.bump || 0
  const bumpFreq = organ.bumpFreq || 9
  const st = { param: 0, boneA: bone, boneB: bone, weightA: 1, weightB: 0 }

  for (let ring = 0; ring <= rings; ring++) {
    const phi = (ring / rings) * Math.PI
    const sp = Math.sin(phi)
    const cp = Math.cos(phi)
    for (let a = 0; a <= segs; a++) {
      const angle = (a / segs) * Math.PI * 2
      const ca = Math.cos(angle)
      const sa = Math.sin(angle)
      const vi = w.v
      const lump = bump
        ? 1 + bump * Math.sin(phi * bumpFreq + hatchSeed) * Math.sin(angle * bumpFreq + hatchSeed * 1.7) * sp
        : 1
      const nx = ca * sp
      const ny = cp
      const nz = sa * sp

      w.position[vi * 3] = cx0 + nx * r * lump
      w.position[vi * 3 + 1] = cy0 + ny * depth * lump
      w.position[vi * 3 + 2] = cz0 + nz * r * lump
      w.normal[vi * 3] = nx
      w.normal[vi * 3 + 1] = ny
      w.normal[vi * 3 + 2] = nz
      w.outlineDir[vi * 3] = nx
      w.outlineDir[vi * 3 + 1] = ny
      w.outlineDir[vi * 3 + 2] = nz

      // Gradient runs from the far pole (0) to the near pole (1) along the bone,
      // so "tip" means the end that points away from where it is attached.
      st.param = 1 - ring / rings
      w.radius[vi] = Math.min(r, depth)
      w.arc[vi] = phi * r + angle * r
      w.uv[vi * 2] = phi * depth
      w.uv[vi * 2 + 1] = angle * r
      writeShared(w, vi, st, organ, genome, hatchSeed, hsv, cx0, cy0, cz0)
      w.across[vi] = sa
      w.hull[vi] = 1
      w.v++
    }
  }
  emitSheetIndices(w, baseVertex, rings, segs)
}

// A flat ring perpendicular to its bone, with a toothed outer edge: the
// filament crown of a passionflower, and with six deep teeth and no hole, the
// little star of an allium floret. Faces along the bone, which on a nodding
// head means toward the camera.
function emitFringe(w, spec, organ, genome, hatchSeed, hsv) {
  const bone = organ.bones[0]
  const baseVertex = w.v
  const { rings, segs } = sheetResolution(organ)
  const ox = spec.bindPos[bone * 3]
  const oy = spec.bindPos[bone * 3 + 1] + (organ.frontOffset || 0)
  const oz = spec.bindPos[bone * 3 + 2]
  const inner = organ.inner || 0
  const outer = organ.outer
  const spikes = organ.spikes || 0
  const depthSpike = organ.spikeDepth || 0
  const cup = organ.cup || 0
  const wave = organ.wave || 0
  const st = { param: 0, boneA: bone, boneB: bone, weightA: 1, weightB: 0 }

  for (let ring = 0; ring <= rings; ring++) {
    const u = ring / rings
    for (let a = 0; a <= segs; a++) {
      const angle = (a / segs) * Math.PI * 2
      const ca = Math.cos(angle)
      const sa = Math.sin(angle)
      const vi = w.v
      // Triangle wave, 0 at a tooth's tip and 1 in the notch between teeth. The
      // notch deepens toward the rim only, so the filaments separate at their
      // ends and stay a solid ring at their base.
      const tri = spikes ? Math.abs((((angle / (Math.PI * 2)) * spikes) % 1) - 0.5) * 2 : 0
      const notch = depthSpike * tri * Math.pow(u, 1.6)
      const rad = inner + (outer - inner) * u * (1 - notch)
      const lift = cup * u * outer + wave * outer * u * Math.sin(angle * 5 + hatchSeed)

      w.position[vi * 3] = ox + ca * rad
      w.position[vi * 3 + 1] = oy + lift
      w.position[vi * 3 + 2] = oz + sa * rad
      const n = 1 / Math.hypot(cup, 1)
      w.normal[vi * 3] = -ca * cup * n
      w.normal[vi * 3 + 1] = n
      w.normal[vi * 3 + 2] = -sa * cup * n
      if (ring === rings) {
        w.outlineDir[vi * 3] = ca
        w.outlineDir[vi * 3 + 2] = sa
      }

      st.param = u
      w.radius[vi] = Math.max(1, (outer - inner) * 0.2)
      w.arc[vi] = rad * angle
      w.uv[vi * 2] = rad
      w.uv[vi * 2 + 1] = angle * Math.max(rad, 4)
      writeShared(w, vi, st, organ, genome, hatchSeed, hsv, ox, oy, oz)
      // Across runs tooth-to-tooth, so the shader can draw each filament.
      w.across[vi] = spikes ? tri * 2 - 1 : 0
      w.v++
    }
  }
  emitSheetIndices(w, baseVertex, rings, segs)
}

export function buildGeometry(spec, genome) {
  const rng = createRng((genome.seed ^ 0x2f1e3d4c) >>> 0)
  const hsv = [0, 0, 0]

  let vertexCount = 0
  let indexCount = 0
  for (let o = 0; o < spec.organs.length; o++) {
    const c = organCounts(spec.organs[o])
    vertexCount += c.vertices
    indexCount += c.indices
  }

  const rootY = spec.rootOffset[1]
  const span = Math.max(spec.height, 1)

  const w = createWriter(vertexCount, indexCount)
  for (let o = 0; o < spec.organs.length; o++) {
    const organ = spec.organs[o]
    // Where this organ sits up the plant, 0 at the ground and 1 at the bloom.
    organ.heightFrac = Math.min(Math.max((spec.bindPos[organ.bones[0] * 3 + 1] - rootY) / span, 0), 1)
    const hatchSeed = rng.range(0, 10)
    if (organ.shape === 'ribbon') emitRibbon(w, spec, organ, genome, hatchSeed, hsv)
    else if (organ.shape === 'dome') emitDome(w, spec, organ, genome, hatchSeed, hsv)
    else if (organ.shape === 'blob') emitBlob(w, spec, organ, genome, hatchSeed, hsv)
    else if (organ.shape === 'fringe') emitFringe(w, spec, organ, genome, hatchSeed, hsv)
    else emitTube(w, spec, organ, genome, hatchSeed, hsv)
  }

  if (process.env.NODE_ENV !== 'production') assertWeightsNormalised(w, vertexCount)

  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(w.position, 3))
  geometry.setAttribute('normal', new BufferAttribute(w.normal, 3))
  geometry.setAttribute('skinIndex', new BufferAttribute(w.skinIndex, 4))
  geometry.setAttribute('skinWeight', new BufferAttribute(w.skinWeight, 4))
  geometry.setAttribute('aOutlineDir', new BufferAttribute(w.outlineDir, 3))
  geometry.setAttribute('aOrganBase', new BufferAttribute(w.organBase, 3))
  geometry.setAttribute('aHSV', new BufferAttribute(w.hsv, 3))
  // The scalars travel packed four to a slot. WebGL guarantees only sixteen
  // vertex attributes, and skinning alone spends four of them.
  //   aMeta = (param, kind, growth, hatchSeed)
  //   aSurf = (ao, across, radius, arc)
  //   aUVH  = (u, v, hull, 0)
  geometry.setAttribute('aMeta', new BufferAttribute(pack4(vertexCount, w.param, w.kind, w.growth, w.hatchSeed), 4))
  geometry.setAttribute('aSurf', new BufferAttribute(pack4(vertexCount, w.ao, w.across, w.radius, w.arc), 4))
  const uvh = new Float32Array(vertexCount * 4)
  for (let i = 0; i < vertexCount; i++) {
    uvh[i * 4] = w.uv[i * 2]
    uvh[i * 4 + 1] = w.uv[i * 2 + 1]
    uvh[i * 4 + 2] = w.hull[i]
  }
  geometry.setAttribute('aUVH', new BufferAttribute(uvh, 4))
  geometry.setAttribute('aAccent', new BufferAttribute(w.accent, 3))
  geometry.setAttribute('aStyle', new BufferAttribute(w.style, 4))
  geometry.setIndex(new BufferAttribute(w.index, 1))

  return geometry
}

function pack4(n, a, b, c, d) {
  const out = new Float32Array(n * 4)
  for (let i = 0; i < n; i++) {
    out[i * 4] = a[i]
    out[i * 4 + 1] = b[i]
    out[i * 4 + 2] = c[i]
    out[i * 4 + 3] = d[i]
  }
  return out
}

// Weights that don't sum to 1 collapse vertices toward the origin, and the
// symptom (a plant with a spike through it) is nowhere near the cause.
function assertWeightsNormalised(w, vertexCount) {
  for (let i = 0; i < vertexCount; i++) {
    const sum = w.skinWeight[i * 4] + w.skinWeight[i * 4 + 1] + w.skinWeight[i * 4 + 2] + w.skinWeight[i * 4 + 3]
    if (Math.abs(sum - 1) > 1e-4) {
      throw new Error(`flora: skin weights for vertex ${i} sum to ${sum}, expected 1`)
    }
  }
}
