// Heads for the exotic plans in species.js.
//
// Conventions, all inherited from skeleton.js. A bone points along its own +Y.
// Its rest rotation is Euler(x, y, z) in YZX order: z splays it away from its
// parent's axis, y then spins that splay round the parent (the azimuth), and x
// leans it toward the viewer. On a head facing the camera, azimuth 0 points
// left, PI/2 down, PI right and -PI/2 up.
//
// A ribbon with across=2 has its width tangential to the whorl and its face
// along the flower's axis; across=0 puts the width in the plane the bone bends
// in, which is what an organ drawn in profile (a strelitzia) wants.
//
// Every builder returns the bone the bloom anchor hangs from -- the point that
// registers with the avatar and that the bee lands on.

import { addBone, addChain } from './bones.js'
import { buildSepals } from './skeleton.js'
import { KIND_LEAF, KIND_PETAL, KIND_RECEPTACLE, KIND_STAMEN } from './genome.js'

const TAU = Math.PI * 2

function ribbon(acc, bones, kind, props) {
  acc.organs.push({ kind, bones, shape: 'ribbon', crease: 0, serration: 0, profile: 'leaf', across: 2, ...props })
}

function tube(acc, bones, kind, props) {
  acc.organs.push({ kind, bones, shape: 'tube', ...props })
}

function blob(acc, bone, kind, props) {
  acc.organs.push({ kind, bones: [bone], shape: 'blob', ...props })
}

function fringe(acc, bone, kind, props) {
  acc.organs.push({ kind, bones: [bone], shape: 'fringe', ...props })
}

function green(g, lift = 1) {
  return [
    [0, [g.foliageHue, g.foliageSat, g.foliageVal]],
    [1, [g.foliageHue, g.foliageSat * 0.85, Math.min(1, g.foliageVal * 1.25 * lift)]],
  ]
}

function receptacleBone(acc, g, tipBone, length = g.receptacleRadius * 1.4) {
  const stemLen = g.stemHeight / g.stemSegments
  return addBone(acc, tipBone, length, KIND_RECEPTACLE, stemLen, g.headTilt, g.headTurn, 0, g.receptacleRadius)
}

// One ring of petals around `parent`. Petal-ish defaults; `organ` overrides.
function whorl(acc, rng, parent, o) {
  for (let p = 0; p < o.count; p++) {
    const length = o.length * (1 + rng.gauss(0, o.lengthJitter ?? 0.05))
    const bones = addChain(acc, rng, {
      parent,
      offset: o.offset,
      length,
      segments: o.segments,
      kind: o.kind ?? KIND_PETAL,
      x: rng.gauss(0, 0.04),
      y: o.azimuth + (p / o.count) * TAU + rng.gauss(0, o.azJitter ?? 0.05),
      z: o.tilt + rng.gauss(0, o.tiltJitter ?? 0.05),
      curl: o.curl + rng.gauss(0, 0.05),
    })
    ribbon(acc, bones, o.kind ?? KIND_PETAL, {
      halfWidth: o.halfWidth * (1 + rng.gauss(0, 0.05)),
      asymmetry: rng.gauss(0, 0.05),
      ...o.organ,
      twist: (o.organ.twist || 0) + rng.gauss(0, 0.05),
    })
  }
}

const BUILDERS = {
  passion(acc, g, rng, tip, stem) {
    const b = g.bloom
    const L = b.L
    const rec = receptacleBone(acc, g, tip)
    blob(acc, rec, KIND_LEAF, { radius: 7, depth: 5, frontOffset: 2, gradient: green(g) })

    // Sepals and petals look alike on a passionflower; offset the petals a half
    // step so the ten read as one star rather than five doubled points.
    const az = rng.range(0, TAU)
    const tepal = {
      profile: 'petal',
      baseWidth: 0.34,
      shoulder: 0.62,
      tipRound: 0.75,
      crease: 0.14,
      edgeWave: 0.02,
      edgeLobes: 2,
      gradient: b.tepal,
    }
    whorl(acc, rng, rec, {
      count: 5,
      offset: 5,
      azimuth: az,
      tilt: 1.52,
      curl: 0.2,
      length: L,
      segments: 3,
      halfWidth: b.tepalWidth / 2,
      organ: { ...tepal, crease: 0.22 },
    })
    whorl(acc, rng, rec, {
      count: 5,
      offset: 5.5,
      azimuth: az + Math.PI / 5,
      tilt: 1.42,
      curl: 0.12,
      length: L * 0.93,
      segments: 3,
      halfWidth: b.tepalWidth * 0.45,
      organ: tepal,
    })

    // The crown: long banded filaments lying over the tepals, and a short ring
    // standing up round the column.
    fringe(acc, rec, KIND_PETAL, {
      inner: 6,
      outer: L * b.reach,
      spikes: b.spikes,
      spikeDepth: 0.62,
      rings: 12,
      cup: 0.05,
      wave: b.wave,
      // Clear of the tepals' keels, which stand a few pixels proud of their
      // base; any lower and the upper tepals cover the crown.
      frontOffset: 11,
      gradient: b.corona,
      style: [0, 0, 0, 2],
      growAt: 0.7,
    })
    fringe(acc, rec, KIND_PETAL, {
      inner: 5,
      outer: L * 0.24,
      spikes: Math.round(b.spikes * 0.6),
      spikeDepth: 0.7,
      rings: 4,
      cup: 0.9,
      frontOffset: 12,
      gradient: [
        [0, b.crown],
        [1, [b.crown[0], b.crown[1] * 0.75, Math.min(1, b.crown[2] * 1.6)]],
      ],
      style: [0, 0, 0, 2],
      growAt: 0.72,
    })

    // The androgynophore: a stalk up the middle carrying five anthers that
    // swing out flat, and three styles above them.
    const colLen = L * 0.24
    const col = addChain(acc, rng, {
      parent: rec,
      offset: 10,
      length: colLen,
      segments: 2,
      kind: KIND_STAMEN,
      radius: 2.4,
    })
    tube(acc, col, KIND_STAMEN, {
      r0: 2.7,
      r1: 2.1,
      gradient: [
        [0, [0.27, 0.35, 0.8]],
        [1, [0.24, 0.28, 0.9]],
      ],
      accent: [0.86, 0.6, 0.42],
      style: [0.55, 0, 0, 0],
    })
    const top = col[1]
    const colSeg = colLen / 2
    for (let i = 0; i < 5; i++) {
      const len = L * 0.2
      const st = addChain(acc, rng, {
        parent: top,
        offset: colSeg,
        length: len,
        segments: 2,
        kind: KIND_STAMEN,
        y: az + (i / 5) * TAU,
        z: 1.45,
        curl: 0.35,
        radius: 0.9,
      })
      tube(acc, st, KIND_STAMEN, { r0: 1.1, r1: 0.9, gradient: green(g, 1.3) })
      blob(acc, st[1], KIND_STAMEN, {
        radius: 3.2,
        depth: 6.5,
        frontOffset: len / 2,
        rings: 6,
        segs: 10,
        gradient: [
          [0, [0.18, 0.62, 0.78]],
          [1, [0.16, 0.7, 0.92]],
        ],
        style: [0, 0, 0, 1],
      })
    }
    for (let i = 0; i < 3; i++) {
      const len = L * 0.19
      const sty = addChain(acc, rng, {
        parent: top,
        offset: colSeg + 1,
        length: len,
        segments: 2,
        kind: KIND_STAMEN,
        y: az + Math.PI / 3 + (i / 3) * TAU,
        z: 0.75,
        curl: 0.5,
        radius: 1.1,
      })
      tube(acc, sty, KIND_STAMEN, {
        r0: 1.4,
        r1: 1.0,
        gradient: [
          [0, [0.9, 0.5, 0.45]],
          [1, [0.92, 0.55, 0.4]],
        ],
      })
      blob(acc, sty[1], KIND_STAMEN, {
        radius: 2.8,
        frontOffset: len / 2,
        rings: 6,
        segs: 10,
        gradient: [
          [0, [0.25, 0.4, 0.5]],
          [1, [0.2, 0.35, 0.62]],
        ],
      })
    }

    // Tendrils off the stalk: a vine is never just a stalk.
    for (let t = 0; t < b.tendrils; t++) {
      const host = stem[Math.floor(stem.length * (0.42 + 0.22 * t))]
      const side = t % 2 ? -1 : 1
      const ten = addChain(acc, rng, {
        parent: host,
        offset: (g.stemHeight / g.stemSegments) * 0.6,
        length: rng.range(70, 95),
        segments: 8,
        kind: KIND_LEAF,
        z: side * 0.95,
        y: rng.gauss(0, 0.3),
        curl: side * rng.range(7, 9),
        radius: 0.7,
        jitter: 0.02,
      })
      tube(acc, ten, KIND_LEAF, { r0: 0.95, r1: 0.5 })
    }
    return rec
  },

  spider(acc, g, rng, tip) {
    const b = g.bloom
    const rec = receptacleBone(acc, g, tip, 6)
    blob(acc, rec, KIND_LEAF, { radius: 4.5, depth: 6, frontOffset: 2, gradient: green(g) })
    // Bone budget: four flowers can only afford two joints a tepal.
    const segments = b.flowers > 3 ? 2 : 3
    const umbel = rng.range(0, TAU)
    const dark = [b.tepal[0][1][0], Math.min(1, b.tepal[0][1][1] + 0.1), b.tepal[0][1][2] * 0.55]

    for (let f = 0; f < b.flowers; f++) {
      const pl = rng.range(22, 34)
      const ped = addChain(acc, rng, {
        parent: rec,
        offset: 4,
        length: pl,
        segments: 1,
        kind: KIND_STAMEN,
        y: umbel + (f / b.flowers) * TAU + rng.gauss(0, 0.25),
        z: rng.range(0.7, 1.05),
        radius: 1.3,
      })
      tube(acc, ped, KIND_STAMEN, { r0: 1.7, r1: 1.3, gradient: green(g) })
      const top = ped[0]
      blob(acc, top, KIND_STAMEN, {
        radius: 2.6,
        depth: 3.5,
        frontOffset: pl,
        rings: 6,
        segs: 10,
        gradient: green(g, 1.2),
      })

      const twist = rng.range(0, TAU)
      for (let k = 0; k < 6; k++) {
        const bones = addChain(acc, rng, {
          parent: top,
          offset: pl + 1,
          length: b.L * (1 + rng.gauss(0, 0.06)),
          segments,
          kind: KIND_PETAL,
          y: twist + (k / 6) * TAU + rng.gauss(0, 0.08),
          z: 1.05 + rng.gauss(0, 0.08),
          curl: b.curl + rng.gauss(0, 0.15),
        })
        ribbon(acc, bones, KIND_PETAL, {
          halfWidth: b.width / 2,
          profile: 'lance',
          crease: 0.25,
          edgeWave: 0.16,
          edgeLobes: 6.5,
          ruffle: 0.35,
          twist: rng.gauss(0, 0.2),
          gradient: b.tepal,
          accent: dark,
          style: [0, b.midstripe, 0, 0],
        })
      }
      // Six stamens and the style, arching up and out far past the tepals.
      for (let k = 0; k < 7; k++) {
        const isStyle = k === 6
        const len = b.L * b.stamenReach * (isStyle ? 1.1 : 1) * (1 + rng.gauss(0, 0.05))
        const st = addChain(acc, rng, {
          parent: top,
          offset: pl + 1.5,
          length: len,
          segments: 2,
          kind: KIND_STAMEN,
          y: twist + (k / 6) * TAU + Math.PI / 6 + rng.gauss(0, 0.1),
          z: 0.55 + rng.gauss(0, 0.08),
          curl: -0.75 + rng.gauss(0, 0.12),
          radius: 0.6,
        })
        tube(acc, st, KIND_STAMEN, { r0: 0.75, r1: 0.55, gradient: b.stamen })
        if (!isStyle) {
          blob(acc, st[1], KIND_STAMEN, {
            radius: 1.8,
            depth: 3.2,
            frontOffset: len / 2,
            rings: 5,
            segs: 8,
            gradient: [
              [0, b.anther],
              [1, b.anther],
            ],
          })
        }
      }
    }
    return rec
  },

  strelitzia(acc, g, rng, tip) {
    const b = g.bloom
    const side = b.side
    const rec = receptacleBone(acc, g, tip, 8)
    blob(acc, rec, KIND_LEAF, { radius: 3.4, depth: 5, frontOffset: 3, gradient: b.beak })

    // The beak: out sideways, keel down, rolled into a canoe that rises a little
    // at its tip. Roll follows `side` so the canoe always opens upward.
    const spathe = addChain(acc, rng, {
      parent: rec,
      offset: 6,
      length: b.spathe,
      segments: 4,
      kind: KIND_LEAF,
      x: 0.32,
      z: side * 1.5,
      curl: -side * 0.32,
      radius: 0.6,
      jitter: 0.02,
    })
    ribbon(acc, spathe, KIND_LEAF, {
      halfWidth: 21,
      profile: 'lance',
      roll: side * 1.45,
      rollTip: side * 0.9,
      gradient: b.beak,
      accent: [0.97, 0.62, 0.58],
      style: [0, 0, 0.6, 0],
      growAt: 0.56,
    })

    // The crest climbs out of the beak a third of the way along. Rotating
    // against `side` swings each feather from "along the beak" up to vertical.
    const seg = b.spathe / 4
    for (let k = 0; k < b.crestCount; k++) {
      const t = b.crestCount === 1 ? 0.5 : k / (b.crestCount - 1)
      const len = b.crest * rng.range(0.86, 1.08)
      const bones = addChain(acc, rng, {
        parent: spathe[1],
        offset: seg * 0.35,
        length: len,
        segments: 3,
        kind: KIND_PETAL,
        x: rng.gauss(0, 0.22),
        z: -side * (0.85 + 0.6 * t + rng.gauss(0, 0.06)),
        curl: side * rng.range(0.15, 0.35),
        radius: 0.5,
      })
      ribbon(acc, bones, KIND_PETAL, {
        across: 0,
        halfWidth: rng.range(6.5, 8),
        profile: 'lance',
        crease: 0.3,
        gradient: b.sepal,
        twist: rng.gauss(0, 0.15),
        growAt: 0.66 + t * 0.06,
      })
    }
    // The blue arrow, pointing further along the beak than the crest does.
    const arrowLen = b.crest * 0.78
    const arrow = addChain(acc, rng, {
      parent: spathe[1],
      offset: seg * 0.45,
      length: arrowLen,
      segments: 2,
      kind: KIND_PETAL,
      x: 0.18,
      z: -side * 0.62,
      curl: side * 0.1,
      radius: 0.5,
    })
    ribbon(acc, arrow, KIND_PETAL, {
      across: 0,
      halfWidth: 6.2,
      profile: 'lance',
      crease: 0.35,
      gradient: b.tongue,
      growAt: 0.74,
    })
    // Anchor on the beak where the crest emerges, which is where a sunbird
    // perches -- and so does the bee.
    return spathe[1]
  },

  fuchsia(acc, g, rng, tip, stem) {
    const b = g.bloom
    const rec = receptacleBone(acc, g, tip, 8)
    // The ovary: a small dark-green bead where the pedicel meets the tube.
    blob(acc, rec, KIND_STAMEN, {
      radius: 3.2,
      depth: 4.5,
      frontOffset: 4,
      rings: 6,
      segs: 10,
      gradient: [
        [0, [0.3, 0.5, 0.42]],
        [1, [0.32, 0.45, 0.5]],
      ],
    })
    const tubeBones = addChain(acc, rng, {
      parent: rec,
      offset: 7,
      length: b.tube,
      segments: 2,
      kind: KIND_PETAL,
      radius: 3,
    })
    tube(acc, tubeBones, KIND_PETAL, { r0: 2.4, r1: 3.6, gradient: b.sepal })
    const top = tubeBones[1]
    const tl = b.tube / 2
    const az = rng.range(0, TAU)

    // Sepals, swept back past perpendicular.
    for (let k = 0; k < 4; k++) {
      const bones = addChain(acc, rng, {
        parent: top,
        offset: tl,
        length: b.sepalLength * (1 + rng.gauss(0, 0.05)),
        segments: 3,
        kind: KIND_PETAL,
        y: az + (k / 4) * TAU,
        z: b.sepalSweep + rng.gauss(0, 0.08),
        curl: 0.45,
        radius: 0.5,
      })
      ribbon(acc, bones, KIND_PETAL, {
        halfWidth: rng.range(6.5, 8),
        profile: 'lance',
        crease: 0.35,
        gradient: b.sepal,
        twist: rng.gauss(0, 0.15),
      })
    }
    // The skirt: broad petals wrapped into a bell, a half step round.
    for (let k = 0; k < 4; k++) {
      const len = b.skirtLength * (1 + rng.gauss(0, 0.05))
      const bones = addChain(acc, rng, {
        parent: top,
        offset: tl,
        length: len,
        segments: 2,
        kind: KIND_PETAL,
        y: az + Math.PI / 4 + (k / 4) * TAU,
        z: 0.32 + rng.gauss(0, 0.05),
        curl: 0.18,
        radius: 0.5,
      })
      ribbon(acc, bones, KIND_PETAL, {
        halfWidth: len * 0.42,
        profile: 'petal',
        baseWidth: 0.55,
        shoulder: 0.55,
        tipRound: 0.95,
        roll: 1.1,
        rollTip: 0.7,
        crease: 0.05,
        edgeWave: 0.05,
        ruffle: 0.12,
        gradient: b.skirt,
      })
    }
    // Eight stamens and a longer style, dangling below the skirt.
    for (let k = 0; k < 9; k++) {
      const isStyle = k === 8
      const len = b.skirtLength * 1.55 * (isStyle ? 1.35 : rng.range(0.92, 1.2))
      const st = addChain(acc, rng, {
        parent: top,
        offset: tl,
        length: len,
        segments: 2,
        kind: KIND_STAMEN,
        y: az + (k / 8) * TAU + rng.gauss(0, 0.1),
        z: isStyle ? 0.05 : 0.16 + rng.range(0, 0.14),
        curl: isStyle ? 0 : 0.15,
        radius: 0.6,
      })
      tube(acc, st, KIND_STAMEN, { r0: isStyle ? 0.9 : 0.75, r1: 0.6, gradient: b.stamen })
      blob(acc, st[1], KIND_STAMEN, {
        radius: isStyle ? 2.6 : 1.8,
        depth: isStyle ? 2.6 : 3.4,
        frontOffset: len / 2,
        rings: 5,
        segs: 8,
        gradient: isStyle
          ? [
              [0, [0.14, 0.2, 0.96]],
              [1, [0.14, 0.2, 0.96]],
            ]
          : [
              [0, [0.95, 0.5, 0.45]],
              [1, [0.95, 0.5, 0.5]],
            ],
      })
    }

    // Closed buds hanging off the upper stalk, which is most of what makes a
    // fuchsia look like a fuchsia rather than a single cut flower.
    for (let i = 0; i < b.buds; i++) {
      const host = stem[stem.length - 2 - i]
      const s = i % 2 ? -1 : 1
      const len = rng.range(26, 40)
      const ped = addChain(acc, rng, {
        parent: host,
        offset: (g.stemHeight / g.stemSegments) * 0.5,
        length: len,
        segments: 2,
        kind: KIND_STAMEN,
        z: s * rng.range(1.7, 2.2),
        curl: s * 0.4,
        radius: 0.8,
      })
      tube(acc, ped, KIND_STAMEN, { r0: 0.9, r1: 0.7, gradient: green(g) })
      blob(acc, ped[1], KIND_PETAL, { radius: 5, depth: 11, frontOffset: len / 2 + 9, gradient: b.sepal })
    }
    return rec
  },

  orchid(acc, g, rng, tip, stem) {
    const b = g.bloom
    const rec = orchidFlower(acc, g, rng, tip, g.stemHeight / g.stemSegments, 1, g.headTilt, g.headTurn, 0)
    // A second, smaller flower further down the spray.
    if (b.spray) {
      const host = stem[stem.length - 3]
      orchidFlower(
        acc,
        g,
        rng,
        host,
        (g.stemHeight / g.stemSegments) * 0.5,
        0.8,
        1.3,
        rng.gauss(0, 0.2),
        rng.sign() * 0.7
      )
    }
    return rec
  },

  hibiscus(acc, g, rng, tip) {
    const b = g.bloom
    const L = b.L
    const rec = receptacleBone(acc, g, tip)
    blob(acc, rec, KIND_LEAF, { radius: 6.5, depth: 7, frontOffset: 1, gradient: green(g) })
    buildSepals(acc, g, rng, rec)

    const az = rng.range(0, TAU)
    // A pinwheel: every petal twisted the same way, so each overlaps the next.
    const twist = rng.range(0.28, 0.42) * rng.sign()
    whorl(acc, rng, rec, {
      count: 5,
      offset: 5,
      azimuth: az,
      tilt: g.petalTilt,
      curl: rng.range(0.25, 0.45),
      length: L,
      segments: 3,
      halfWidth: L * rng.range(0.46, 0.52),
      organ: {
        profile: 'petal',
        baseWidth: 0.24,
        shoulder: 0.5,
        tipRound: 0.95,
        crease: 0.12,
        edgeWave: 0.05,
        edgeLobes: 4,
        ruffle: 0.22,
        twist,
        gradient: b.petal,
        accent: b.eye,
        style: [0, 0.7, 0, 0],
      },
    })

    // The staminal column, curving up out of the throat.
    const colLen = L * rng.range(0.78, 0.95)
    const col = addChain(acc, rng, {
      parent: rec,
      offset: 6,
      length: colLen,
      segments: 3,
      kind: KIND_STAMEN,
      y: -Math.PI / 2 + rng.gauss(0, 0.3),
      z: 0.22,
      curl: -0.4,
      radius: 2,
    })
    tube(acc, col, KIND_STAMEN, { r0: 2.8, r1: 1.8, gradient: b.column })
    const seg = colLen / 3
    const pollen = [
      [0, [0.13, 0.82, 0.98]],
      [1, [0.12, 0.7, 1]],
    ]
    for (let k = 0; k < 12; k++) {
      const a = k * 2.399 + rng.gauss(0, 0.2)
      blob(acc, col[1 + (k % 2)], KIND_STAMEN, {
        radius: rng.range(1.8, 2.5),
        frontOffset: rng.range(0.15, 1) * seg,
        offsetX: Math.cos(a) * 3.4,
        offsetZ: Math.sin(a) * 3.4,
        rings: 4,
        segs: 6,
        gradient: pollen,
        style: [0, 0, 0, 1],
      })
    }
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * TAU
      blob(acc, col[2], KIND_STAMEN, {
        radius: 2.5,
        depth: 2.1,
        frontOffset: seg + 3.5,
        offsetX: Math.cos(a) * 3.2,
        offsetZ: Math.sin(a) * 3.2,
        rings: 5,
        segs: 8,
        gradient: b.stigma,
        style: [0, 0, 0, 1],
      })
    }
    return rec
  },

  allium(acc, g, rng, tip) {
    const b = g.bloom
    const R = b.R
    const rec = receptacleBone(acc, g, tip, 6)
    const centre = R * 0.92
    if (!b.firework) {
      blob(acc, rec, KIND_PETAL, {
        radius: R,
        depth: R * rng.range(0.92, 1.1),
        frontOffset: centre,
        rings: 18,
        segs: 34,
        bump: 0.07,
        bumpFreq: 13,
        gradient: b.globe,
        style: [0, 0, 0, 1],
      })
      return rec
    }
    blob(acc, rec, KIND_PETAL, {
      radius: R * 0.4,
      frontOffset: centre,
      rings: 8,
      segs: 14,
      bump: 0.12,
      bumpFreq: 7,
      gradient: b.core,
      style: [0, 0, 0, 1],
    })
    // Florets on a Fibonacci sphere, each a star on a hair-thin pedicel. One
    // bone each, so every floret trembles in the wind on its own.
    const golden = Math.PI * (3 - Math.sqrt(5))
    for (let i = 0; i < b.florets; i++) {
      const yN = 1 - ((i + 0.5) / b.florets) * 2
      const len = R * rng.range(0.86, 1.04)
      const ped = addChain(acc, rng, {
        parent: rec,
        offset: centre,
        length: len,
        segments: 1,
        kind: KIND_STAMEN,
        y: i * golden + rng.gauss(0, 0.1),
        z: Math.acos(yN) + rng.gauss(0, 0.06),
        radius: 0.5,
        jitter: 0.03,
      })
      tube(acc, ped, KIND_STAMEN, { r0: 0.9, r1: 0.7, gradient: b.pedicel, outline: false })
      fringe(acc, ped[0], KIND_PETAL, {
        outer: rng.range(6.5, 8.5),
        spikes: 6,
        spikeDepth: 0.78,
        rings: 3,
        cup: 0.25,
        frontOffset: len,
        gradient: b.star,
        growAt: 0.72 + rng.range(0, 0.14),
      })
    }
    return rec
  },

  protea(acc, g, rng, tip) {
    const b = g.bloom
    const L = b.L
    const rec = receptacleBone(acc, g, tip, 8)
    blob(acc, rec, KIND_LEAF, { radius: 8, depth: 6, frontOffset: 2, gradient: green(g) })
    const rows = [
      { len: 0.5, tilt: 1.05, width: 0.17, curl: -0.05, grad: b.outer },
      { len: 0.78, tilt: 0.72, width: 0.17, curl: -0.12, grad: b.bract },
      { len: 1.0, tilt: 0.42, width: 0.15, curl: -0.2, grad: b.bract },
    ]
    rows.forEach((row, r) => {
      whorl(acc, rng, rec, {
        count: 13,
        offset: 5 + r * 1.5,
        azimuth: r * 0.24 + rng.range(0, 0.4),
        tilt: row.tilt,
        curl: row.curl,
        length: L * row.len,
        segments: 2,
        halfWidth: L * row.width,
        organ: {
          profile: 'petal',
          baseWidth: 0.5,
          shoulder: 0.45,
          tipRound: 0.1,
          crease: 0.38,
          edgeWave: 0.01,
          gradient: row.grad,
          growAt: 0.6 + r * 0.05,
        },
      })
    })
    blob(acc, rec, KIND_PETAL, {
      radius: L * 0.36,
      depth: L * 0.5,
      frontOffset: L * 0.28,
      rings: 14,
      segs: 24,
      bump: 0.05,
      bumpFreq: 16,
      gradient: b.cone,
      style: [0, 0, 0, 1],
      growAt: 0.74,
    })
    return rec
  },

  calla(acc, g, rng, tip) {
    const b = g.bloom
    const L = b.L
    const rec = receptacleBone(acc, g, tip, 6)
    blob(acc, rec, KIND_LEAF, { radius: 3.5, depth: 5, frontOffset: 2, gradient: green(g) })

    if (!b.anthurium) {
      // Leaning away from us so we look down into the funnel. The roll wraps
      // the base almost shut and lets the lip open out and fold back.
      const spathe = addChain(acc, rng, {
        parent: rec,
        offset: 2,
        length: L,
        segments: 4,
        kind: KIND_PETAL,
        y: -Math.PI / 2 + rng.gauss(0, 0.1),
        z: 0.28,
        curl: rng.range(1.0, 1.35),
        radius: 0.5,
      })
      ribbon(acc, spathe, KIND_PETAL, {
        halfWidth: L * 0.42,
        profile: 'spathe',
        // Wrapped shut round the spadix for the first third, then opening fast
        // into a flared mouth.
        roll: 2.7,
        rollTip: -0.35,
        rollFrom: 0.22,
        rollTo: 0.78,
        edgeWave: 0.01,
        gradient: b.spathe,
        growAt: 0.62,
      })
      const sp = addChain(acc, rng, {
        parent: rec,
        offset: 3,
        length: L * 0.42,
        segments: 2,
        kind: KIND_STAMEN,
        y: -Math.PI / 2,
        z: 0.08,
        curl: 0.05,
        radius: 3.5,
      })
      tube(acc, sp, KIND_STAMEN, { r0: 3.4, r1: 3.8, gradient: b.spadix, style: [0, 0, 0, 1] })
      blob(acc, sp[1], KIND_STAMEN, {
        radius: 3.8,
        depth: 4.5,
        frontOffset: L * 0.21,
        gradient: b.spadix,
        style: [0, 0, 0, 1],
      })
      return rec
    }

    // Anthurium: a flat lacquered heart hanging below, the spadix rising
    // forward out of the notch.
    const spathe = addChain(acc, rng, {
      parent: rec,
      offset: 2,
      length: L,
      segments: 3,
      kind: KIND_PETAL,
      y: Math.PI / 2 + rng.gauss(0, 0.15),
      z: 1.42,
      curl: rng.range(0.15, 0.3),
      radius: 0.5,
    })
    const c = b.spathe[1][1]
    ribbon(acc, spathe, KIND_PETAL, {
      halfWidth: L * 0.42,
      profile: 'heart',
      baseLobe: 0.85,
      crease: 0.08,
      gradient: b.spathe,
      accent: [c[0], Math.min(1, c[1] + 0.1), c[2] * 0.62],
      style: [0, 0.35, 0, 3],
      growAt: 0.62,
    })
    const spLen = L * 0.58
    const sp = addChain(acc, rng, {
      parent: rec,
      offset: 4,
      length: spLen,
      segments: 3,
      kind: KIND_STAMEN,
      y: -Math.PI / 2 + rng.gauss(0, 0.2),
      z: 0.55,
      curl: -0.35,
      radius: 3,
    })
    tube(acc, sp, KIND_STAMEN, { r0: 4.4, r1: 3.2, gradient: b.spadix, style: [0, 0, 0, 1] })
    blob(acc, sp[2], KIND_STAMEN, { radius: 3.2, frontOffset: spLen / 3, gradient: b.spadix, style: [0, 0, 0, 1] })
    return rec
  },
}

function orchidFlower(acc, g, rng, parent, offset, scale, tiltX, turn, bend) {
  const b = g.bloom
  const L = b.L * scale
  const rec = addBone(acc, parent, 6, KIND_RECEPTACLE, offset, tiltX, turn, bend, 3)
  blob(acc, rec, KIND_STAMEN, { radius: 3.5, depth: 4, frontOffset: 1, rings: 6, segs: 10, gradient: green(g) })
  const up = -Math.PI / 2
  const down = Math.PI / 2

  function part(azimuth, tilt, length, halfWidth, curl, organ) {
    const bones = addChain(acc, rng, {
      parent: rec,
      offset: 4,
      length,
      segments: 3,
      kind: KIND_PETAL,
      y: azimuth + rng.gauss(0, 0.04),
      z: tilt + rng.gauss(0, 0.04),
      curl,
    })
    ribbon(acc, bones, KIND_PETAL, { halfWidth, asymmetry: rng.gauss(0, 0.04), ...organ })
  }

  const sepal = { profile: 'ellipse', crease: 0.18, ruffle: b.ruffle * 0.3, edgeLobes: 3, gradient: b.petal }
  part(up, 1.5, L * 0.95, L * 0.2, -0.15, sepal)
  part(down - 0.8, 1.52, L * 0.92, L * 0.19, -0.1, sepal)
  part(down + 0.8, 1.52, L * 0.92, L * 0.19, -0.1, sepal)

  const petal = {
    profile: 'petal',
    baseWidth: 0.22,
    shoulder: 0.5,
    tipRound: 1,
    crease: 0.1,
    ruffle: b.ruffle,
    edgeLobes: 3.5,
    edgeWave: b.kind === 'cattleya' ? 0.08 : 0.02,
    gradient: b.petal,
    accent: b.accent,
    style: b.kind === 'tiger' ? [b.spots * 0.7, 0, 0, 0] : [0, 0, 0, 0],
  }
  const pw = L * (b.kind === 'tiger' ? 0.26 : 0.42)
  part(-0.22, 1.5, L * 0.95, pw, -0.05, petal)
  part(Math.PI + 0.22, 1.5, L * 0.95, pw, -0.05, petal)

  // The lip, projecting toward us and rolled into a trumpet at its throat.
  part(down, 1.05, L * 0.72, L * 0.3, -0.5, {
    profile: 'lip',
    roll: 1.5,
    rollTip: 0.25,
    ruffle: b.ruffle * 1.4,
    edgeLobes: 4,
    gradient: b.lip,
    accent: b.accent,
    style: [b.spots, b.veins, 0, 0],
  })

  const colLen = L * 0.22
  const col = addChain(acc, rng, {
    parent: rec,
    offset: 5,
    length: colLen,
    segments: 1,
    kind: KIND_STAMEN,
    y: up,
    z: 0.35,
    radius: 2.6,
  })
  tube(acc, col, KIND_STAMEN, {
    r0: 3.2,
    r1: 2.6,
    gradient: [
      [0, [0.9, 0.05, 0.98]],
      [1, [0.12, 0.2, 0.98]],
    ],
  })
  blob(acc, col[0], KIND_STAMEN, {
    radius: 3,
    frontOffset: colLen,
    rings: 6,
    segs: 10,
    gradient: [
      [0, [0.13, 0.5, 0.98]],
      [1, [0.13, 0.5, 0.98]],
    ],
  })
  return rec
}

export function buildExoticBloom(acc, genome, rng, tipBone, stemBones) {
  return BUILDERS[genome.species](acc, genome, rng, tipBone, stemBones)
}
