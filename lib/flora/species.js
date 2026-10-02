// Exotic body plans layered over the continuous morphospace in genome.js.
//
// The wild genome can already wander from a daisy to a peony, but some of the
// most delightful flowers can't be reached by sliding its genes at all: a
// passionflower's filament crown, a strelitzia's beak, a fuchsia hanging upside
// down. Those are discrete plans, so they are chosen as one -- and then sampled
// continuously inside the plan, the same way the wild genome works.
//
// Both the choice and the genes come from streams of their own. A seed that
// rolls "wild" therefore builds exactly the plant it always did, and only the
// seeds that roll an exotic plan change.

import { createRng } from './rng.js'

// Relative odds. Wild is the single most likely outcome but less than a third
// of all seeds, so a three-plant bouquet nearly always carries something exotic.
const WEIGHTS = {
  wild: 4,
  passion: 1.3,
  spider: 1,
  strelitzia: 1,
  fuchsia: 1,
  orchid: 1.3,
  hibiscus: 1.1,
  allium: 1,
  protea: 0.8,
  calla: 1,
}

export const SPECIES = Object.keys(WEIGHTS)

export function pickSpecies(seed) {
  const rng = createRng((seed ^ 0x7a3c5e11) >>> 0)
  let total = 0
  for (const k of SPECIES) total += WEIGHTS[k]
  let x = rng.next() * total
  for (const k of SPECIES) {
    x -= WEIGHTS[k]
    if (x < 0) return k
  }
  return 'wild'
}

// Nudge an HSV triple so two seeds of the same variety are siblings, not twins.
function vary(rng, hsv, dh = 0.012, ds = 0.06, dv = 0.04) {
  return [
    hsv[0] + rng.gauss(0, dh),
    Math.min(Math.max(hsv[1] + rng.gauss(0, ds), 0), 1),
    Math.min(Math.max(hsv[2] + rng.gauss(0, dv), 0), 1),
  ]
}

// Gradient from a list of [t, hsv] pairs, each colour varied with the same
// offsets so the bands stay in tune with each other.
function grad(rng, stops, dh = 0.012) {
  const shift = rng.gauss(0, dh)
  return stops.map(([t, c]) => [t, [c[0] + shift, c[1], c[2]]])
}

const GENES = {
  // Passiflora. Ten flat tepals, a banded crown of filaments laid over them, and
  // the column in the middle that makes everyone who sees one stop and stare.
  passion(g, rng) {
    const variety = rng.pick(['caerulea', 'caerulea', 'incarnata', 'coccinea'])
    const L = rng.range(68, 90)
    let tepal, corona, crown
    let reach = rng.range(0.74, 0.86)
    let wave = 0
    if (variety === 'caerulea') {
      tepal = [
        [0, [0.28, 0.16, 0.9]],
        [0.45, [0.72, 0.05, 0.99]],
        [1, [0.7, 0.1, 0.97]],
      ]
      corona = [
        [0, [0.8, 0.78, 0.38]],
        [0.28, [0.79, 0.7, 0.5]],
        [0.36, [0.7, 0.04, 0.99]],
        [0.6, [0.7, 0.04, 0.99]],
        [0.68, [0.66, 0.66, 0.8]],
        [1, [0.645, 0.78, 0.72]],
      ]
      crown = [0.8, 0.72, 0.4]
    } else if (variety === 'incarnata') {
      tepal = [
        [0, [0.78, 0.22, 0.9]],
        [1, [0.77, 0.34, 0.95]],
      ]
      corona = [
        [0, [0.8, 0.8, 0.38]],
        [0.34, [0.8, 0.7, 0.55]],
        [0.42, [0.78, 0.08, 0.98]],
        [0.56, [0.78, 0.06, 0.98]],
        [0.64, [0.79, 0.72, 0.68]],
        [1, [0.77, 0.52, 0.86]],
      ]
      crown = [0.8, 0.75, 0.42]
      wave = 0.06
    } else {
      tepal = [
        [0, [0.985, 0.82, 0.78]],
        [1, [0.995, 0.86, 0.95]],
      ]
      corona = [
        [0, [0.85, 0.7, 0.32]],
        [0.5, [0.95, 0.12, 0.98]],
        [1, [0.97, 0.78, 0.78]],
      ]
      crown = [0.9, 0.7, 0.35]
      reach = rng.range(0.38, 0.5)
    }
    g.bloom = {
      L,
      tepalWidth: L * rng.range(0.3, 0.38),
      tepal: grad(rng, tepal),
      corona: grad(rng, corona),
      crown: vary(rng, crown),
      reach,
      wave,
      spikes: rng.int(54, 74),
      tendrils: rng.int(1, 2),
    }
    g.headTilt = rng.range(1.18, 1.42)
    g.headTurn = rng.gauss(0, 0.15)
    g.receptacleRadius = 7
    g.headRadius = L * 1.02
    g.bloomLift = 8
    g.stemCurve *= 0.7
    g.leafCount = rng.int(2, 4)
    g.bladeWidth = rng.range(24, 36)
    g.bladeLength = rng.range(60, 90)
  },

  // Lycoris. An umbel of spidery flowers, each a ring of narrow, crinkled,
  // swept-back tepals with stamens arching out far past them -- on a bare stalk,
  // because the leaves come after the flowers.
  spider(g, rng) {
    const variety = rng.pick(['radiata', 'radiata', 'aurea', 'nerine', 'albiflora'])
    const colors = {
      radiata: [0.995, 0.86, 0.9],
      aurea: [0.12, 0.78, 0.98],
      nerine: [0.94, 0.48, 0.96],
      albiflora: [0.11, 0.1, 0.98],
    }
    const base = vary(rng, colors[variety])
    const throat = [base[0] + (variety === 'albiflora' ? 0.02 : -0.012), Math.min(1, base[1] + 0.12), base[2] * 0.82]
    g.bloom = {
      flowers: rng.int(3, 4),
      L: rng.range(54, 70),
      width: rng.range(8, 11),
      curl: rng.range(1.7, 2.4),
      stamenReach: rng.range(1.5, 1.85),
      tepal: [
        [0, throat],
        [0.5, base],
        [1, [base[0], base[1] * 0.92, Math.min(1, base[2] * 1.04)]],
      ],
      stamen: [
        [0, base],
        [1, [base[0], base[1] * 0.9, base[2] * 0.95]],
      ],
      anther: variety === 'albiflora' ? [0.12, 0.6, 0.92] : [0.08, 0.55, 0.55],
      midstripe: variety === 'nerine' ? 0.55 : 0.2,
    }
    g.headTilt = rng.range(0.5, 0.8)
    g.headTurn = rng.gauss(0, 0.2)
    g.receptacleRadius = 5
    g.headRadius = g.bloom.L * 1.75
    g.bloomLift = 6
    g.leafCount = 0
    g.stemBaseRadius = Math.max(g.stemBaseRadius, 3.4)
    g.stemTipRadius = Math.max(g.stemTipRadius, 1.6)
    g.stemCurve *= 0.5
    g.foliageHue = rng.range(0.25, 0.3)
  },

  // Strelitzia. A horizontal beak with an orange crest climbing out of it and a
  // blue arrow between the crest feathers. Built in the plane of the screen,
  // because the profile is the whole point of the flower.
  strelitzia(g, rng) {
    const gold = rng.chance(0.18)
    g.bloom = {
      side: rng.sign(),
      spathe: rng.range(124, 152),
      crest: rng.range(84, 106),
      crestCount: rng.int(3, 4),
      sepal: gold
        ? [
            [0, [0.12, 0.85, 0.96]],
            [1, [0.14, 0.75, 1]],
          ]
        : [
            [0, [0.06, 0.9, 0.95]],
            [1, [0.085, 0.82, 1]],
          ],
      tongue: [
        [0, [0.66, 0.35, 0.95]],
        [0.3, [0.655, 0.8, 0.7]],
        [1, [0.62, 0.7, 0.85]],
      ],
      beak: [
        [0, [0.36, 0.55, 0.45]],
        [0.45, [0.42, 0.45, 0.55]],
        [0.8, [0.9, 0.5, 0.55]],
        [1, [0.96, 0.62, 0.62]],
      ],
    }
    g.headTilt = rng.range(0.2, 0.42)
    g.headTurn = rng.gauss(0, 0.08)
    g.receptacleRadius = 4
    g.headRadius = 86
    g.bloomLift = 0
    g.stemCurve *= 0.35
    g.stemLean *= 0.5
    g.stemBaseRadius = Math.max(g.stemBaseRadius, 4.2)
    g.stemTipRadius = Math.max(g.stemTipRadius, 2.6)
    g.stiffness *= 1.25
    // Banana-family paddles on long upright stalks, from low on the stem.
    g.leafCount = rng.int(2, 3)
    g.leafInsertLow = rng.range(0.04, 0.1)
    g.leafInsertHigh = rng.range(0.2, 0.32)
    g.petioleLength = rng.range(70, 110)
    g.bladeLength = rng.range(110, 150)
    g.bladeWidth = rng.range(34, 46)
    g.leafAngle = rng.range(0.32, 0.55)
    g.leafDroop = rng.range(0.15, 0.32)
    g.bladeSerration = 0
    g.foliageHue = rng.range(0.36, 0.42)
    g.foliageSat = rng.range(0.3, 0.45)
    g.leafStyle = [0, 0, 0, 3]
  },

  // Fuchsia. A pendant: swept-back sepals over a wrapped skirt, with the
  // stamens and the long style dangling underneath like a dancer's legs.
  fuchsia(g, rng) {
    const combos = [
      [
        [0.99, 0.85, 0.9],
        [0.77, 0.72, 0.6],
      ],
      [
        [0.94, 0.5, 0.98],
        [0.86, 0.8, 0.72],
      ],
      [
        [0.92, 0.12, 0.98],
        [0.9, 0.78, 0.82],
      ],
      [
        [0.985, 0.82, 0.88],
        [0.97, 0.08, 1],
      ],
      [
        [0.96, 0.55, 0.98],
        [0.8, 0.5, 0.82],
      ],
    ]
    const [sep, skirt] = rng.pick(combos)
    const s = vary(rng, sep)
    const k = vary(rng, skirt)
    g.bloom = {
      tube: rng.range(18, 28),
      sepalLength: rng.range(44, 58),
      skirtLength: rng.range(32, 42),
      sepalSweep: rng.range(1.85, 2.25),
      sepal: [
        [0, [s[0], s[1], s[2] * 0.92]],
        [1, [s[0] + 0.01, s[1] * 0.85, Math.min(1, s[2] * 1.05)]],
      ],
      skirt: [
        [0, [k[0], Math.min(1, k[1] * 1.08), k[2] * 0.85]],
        [1, k],
      ],
      stamen: [
        [0, s],
        [1, s],
      ],
      buds: rng.int(1, 2),
    }
    // Nod past horizontal: the receptacle points down and a little toward us.
    g.headTilt = rng.range(2.55, 2.85)
    g.headTurn = rng.gauss(0, 0.25)
    g.receptacleRadius = 3.5
    g.headRadius = 70
    g.bloomLift = 26
    g.stemCurve = rng.range(0.55, 0.85) * Math.sign(g.stemCurve || 1)
    g.leafCount = rng.int(3, 5)
    g.bladeLength = rng.range(52, 76)
    g.bladeWidth = rng.range(20, 30)
    g.bladeSerration = rng.range(0.25, 0.55)
    g.foliageHue = rng.range(0.24, 0.3)
  },

  // Orchid. The only plan here with bilateral symmetry: a dorsal sepal, two
  // laterals, two broad petals and the lip, which is where all the drama lives.
  orchid(g, rng) {
    const kind = rng.pick(['moth', 'moth', 'cattleya', 'tiger'])
    const L = kind === 'cattleya' ? rng.range(62, 76) : rng.range(54, 68)
    let petal
    let lip
    let accent
    let spots = 0
    let veins = 0.5
    const moth = rng.pick([
      [0.9, 0.04, 0.99],
      [0.93, 0.3, 0.97],
      [0.83, 0.42, 0.88],
      [0.12, 0.1, 0.99],
    ])
    if (kind === 'moth') {
      petal = vary(rng, moth, 0.01, 0.04, 0.02)
      lip = vary(rng, [0.9, 0.78, 0.72])
      accent = [0.13, 0.85, 0.95]
      spots = rng.chance(0.4) ? rng.range(0.3, 0.6) : 0
    } else if (kind === 'cattleya') {
      petal = vary(rng, [0.83, 0.3, 0.97])
      lip = vary(rng, [0.88, 0.85, 0.66])
      accent = [0.13, 0.85, 0.98]
      veins = 0.75
    } else {
      petal = vary(rng, [0.16, 0.5, 0.95])
      lip = vary(rng, [0.97, 0.6, 0.85])
      accent = [0.98, 0.75, 0.42]
      spots = rng.range(0.7, 1)
      veins = 0.3
    }
    g.bloom = {
      kind,
      L,
      petal: [
        [0, [petal[0], petal[1] * 1.1, petal[2] * 0.96]],
        [1, petal],
      ],
      lip: [
        [0, accent],
        [0.3, lip],
        [1, [lip[0], lip[1] * 0.92, Math.min(1, lip[2] * 1.08)]],
      ],
      accent: kind === 'tiger' ? accent : [lip[0], Math.min(1, lip[1] + 0.1), lip[2] * 0.6],
      spots,
      veins,
      ruffle: kind === 'cattleya' ? rng.range(0.45, 0.6) : rng.range(0.03, 0.08),
      spray: rng.chance(0.65),
    }
    g.headTilt = rng.range(1.3, 1.5)
    g.headTurn = rng.gauss(0, 0.16)
    g.receptacleRadius = 4
    g.headRadius = L * 1.05
    g.bloomLift = 4
    g.stemCurve = rng.range(0.3, 0.55) * Math.sign(g.stemCurve || 1)
    g.stemBaseRadius = Math.min(g.stemBaseRadius, 3)
    // Broad leathery straps right at the base.
    g.leafCount = rng.int(2, 3)
    g.leafInsertLow = rng.range(0.02, 0.06)
    g.leafInsertHigh = rng.range(0.1, 0.16)
    g.petioleLength = rng.range(8, 14)
    g.bladeLength = rng.range(84, 116)
    g.bladeWidth = rng.range(30, 40)
    g.leafAngle = rng.range(0.9, 1.25)
    g.leafDroop = rng.range(0.35, 0.6)
    g.bladeSerration = 0
    g.leafProfile = 'strap'
    g.leafStyle = [0, 0, 0, 3]
  },

  // Hibiscus. Five huge ruffled petals in a pinwheel, a dark eye, and the
  // staminal column reaching out of the middle with its pollen and five pads.
  hibiscus(g, rng) {
    const pairs = [
      [
        [0.0, 0.85, 0.92],
        [0.97, 0.85, 0.42],
      ],
      [
        [0.95, 0.45, 0.98],
        [0.98, 0.88, 0.62],
      ],
      [
        [0.13, 0.78, 1],
        [0.99, 0.88, 0.72],
      ],
      [
        [0.06, 0.82, 1],
        [0.985, 0.9, 0.6],
      ],
      [
        [0.1, 0.04, 1],
        [0.97, 0.85, 0.62],
      ],
      [
        [0.88, 0.55, 0.92],
        [0.86, 0.85, 0.42],
      ],
    ]
    const [p, e] = rng.pick(pairs)
    const petal = vary(rng, p)
    const eye = vary(rng, e, 0.008)
    const L = rng.range(88, 116)
    g.bloom = {
      L,
      petal: [
        [0, eye],
        [0.16, eye],
        [0.32, petal],
        [1, [petal[0] + rng.gauss(0, 0.02), petal[1] * 0.92, petal[2]]],
      ],
      eye,
      column: [
        [0, [petal[0], petal[1] * 0.75, Math.min(1, petal[2] * 1.02)]],
        [1, [petal[0], petal[1] * 0.6, 1]],
      ],
      stigma: [
        [0, [0.98, 0.85, 0.7]],
        [1, [0.97, 0.9, 0.6]],
      ],
    }
    g.headTilt = rng.range(1.05, 1.32)
    g.headTurn = rng.gauss(0, 0.22)
    g.receptacleRadius = 6
    g.sepalCount = 5
    g.sepalLength = rng.range(26, 34)
    g.sepalWidth = rng.range(8, 11)
    g.petalTilt = rng.range(1.25, 1.42)
    g.headRadius = L * 0.96
    g.bloomLift = 10
    g.bladeSerration = rng.range(0.3, 0.6)
    g.bladeWidth = rng.range(26, 36)
    g.foliageVal *= 0.85
    g.leafStyle = [0, 0, 0, 3]
  },

  // Allium. A sphere on a stick -- either a dense lumpy globe, or the airy
  // firework of star-shaped florets of A. cristophii.
  allium(g, rng) {
    const firework = rng.chance(0.55)
    const hue = rng.pick([
      [0.78, 0.55, 0.82],
      [0.76, 0.38, 0.9],
      [0.63, 0.5, 0.86],
      [0.86, 0.6, 0.62],
      [0.2, 0.12, 0.95],
    ])
    const c = vary(rng, hue)
    const R = firework ? rng.range(56, 72) : rng.range(44, 58)
    g.bloom = {
      firework,
      R,
      florets: firework ? rng.int(30, 40) : 0,
      core: [
        [0, [c[0] + 0.02, Math.min(1, c[1] * 1.2), c[2] * 0.6]],
        [1, [c[0], c[1], c[2] * 0.75]],
      ],
      globe: [
        [0, [c[0] + 0.03, c[1] * 1.1, c[2] * 0.8]],
        [1, c],
      ],
      star: [
        [0, [c[0] + 0.02, Math.min(1, c[1] * 1.25), c[2] * 0.7]],
        [1, [c[0], c[1] * 0.9, Math.min(1, c[2] * 1.06)]],
      ],
      pedicel: [
        [0, [0.28, 0.4, 0.6]],
        [1, [c[0], c[1] * 0.7, c[2] * 0.8]],
      ],
    }
    g.headTilt = rng.range(0.15, 0.45)
    g.headTurn = rng.gauss(0, 0.2)
    g.receptacleRadius = 4
    g.headRadius = R * 1.05
    g.bloomLift = R * 0.92
    g.stemCurve *= 0.4
    g.stemLean *= 0.6
    g.stemBaseRadius = Math.max(g.stemBaseRadius, 3.4)
    g.leafCount = rng.int(1, 3)
    g.leafInsertLow = rng.range(0.02, 0.06)
    g.leafInsertHigh = rng.range(0.08, 0.14)
    g.petioleLength = rng.range(4, 10)
    g.bladeLength = rng.range(110, 150)
    g.bladeWidth = rng.range(9, 14)
    g.leafAngle = rng.range(0.35, 0.6)
    g.leafDroop = rng.range(0.4, 0.7)
    g.bladeSerration = 0
    g.leafProfile = 'strap'
  },

  // King protea. A bowl of stiff pointed bracts around a tall cone of silky
  // florets. The most architectural flower here.
  protea(g, rng) {
    const tones = [
      [
        [0.955, 0.5, 0.9],
        [0.96, 0.16, 0.99],
      ],
      [
        [0.99, 0.72, 0.8],
        [0.0, 0.3, 0.98],
      ],
      [
        [0.11, 0.25, 0.95],
        [0.95, 0.35, 0.95],
      ],
    ]
    const [b, t] = rng.pick(tones)
    const base = vary(rng, b)
    const tip = vary(rng, t)
    const L = rng.range(64, 86)
    g.bloom = {
      L,
      bract: [
        [0, [base[0], base[1] * 0.75, base[2] * 0.92]],
        [0.55, base],
        [1, tip],
      ],
      outer: [
        [0, [0.3, 0.3, 0.6]],
        [0.5, [base[0], base[1] * 0.6, base[2] * 0.8]],
        [1, base],
      ],
      cone: [
        [0, [0.13, 0.14, 0.96]],
        [0.7, [0.12, 0.18, 0.97]],
        [1, [tip[0], 0.45, 0.9]],
      ],
    }
    g.headTilt = rng.range(0.85, 1.12)
    g.headTurn = rng.gauss(0, 0.2)
    g.receptacleRadius = 6
    g.headRadius = L * 0.95
    g.bloomLift = L * 0.35
    g.stemBaseRadius = Math.max(g.stemBaseRadius, 4)
    g.stemTipRadius = Math.max(g.stemTipRadius, 2.4)
    g.stemCurve *= 0.4
    g.stiffness *= 1.2
    g.leafCount = rng.int(4, 6)
    g.leafInsertLow = rng.range(0.2, 0.3)
    g.leafInsertHigh = rng.range(0.7, 0.82)
    g.petioleLength = rng.range(4, 9)
    g.bladeLength = rng.range(60, 82)
    g.bladeWidth = rng.range(20, 28)
    g.leafAngle = rng.range(0.45, 0.7)
    g.leafDroop = rng.range(0.05, 0.15)
    g.bladeSerration = 0
    g.foliageHue = rng.range(0.27, 0.33)
    g.foliageVal *= 0.85
    g.leafStyle = [0, 0, 0.35, 0]
    g.leafAccent = [0.97, 0.5, 0.6]
  },

  // Calla and anthurium: one spathe and one spadix. The calla wraps its spathe
  // into a funnel; the anthurium holds a flat, lacquered heart behind it.
  calla(g, rng) {
    const anthurium = rng.chance(0.4)
    const callaTones = [
      [0.15, 0.03, 1],
      [0.14, 0.78, 1],
      [0.93, 0.45, 0.96],
      [0.8, 0.62, 0.38],
      [0.06, 0.75, 1],
    ]
    const anthTones = [
      [0.99, 0.88, 0.85],
      [0.94, 0.45, 0.96],
      [0.97, 0.06, 1],
    ]
    const c = vary(rng, rng.pick(anthurium ? anthTones : callaTones))
    const L = anthurium ? rng.range(80, 100) : rng.range(96, 124)
    g.bloom = {
      anthurium,
      L,
      spathe: anthurium
        ? [
            [0, [c[0], c[1], c[2] * 0.82]],
            [1, c],
          ]
        : [
            [0, [0.27, 0.5, 0.72]],
            [0.22, [c[0], c[1] * 0.9, c[2] * 0.97]],
            [1, c],
          ],
      spadix: anthurium
        ? rng.pick([
            [
              [0, [0.12, 0.55, 0.96]],
              [1, [0.13, 0.3, 0.98]],
            ],
            [
              [0, [0.93, 0.25, 0.97]],
              [1, [0.12, 0.6, 0.95]],
            ],
          ])
        : [
            [0, [0.13, 0.8, 0.96]],
            [1, [0.12, 0.72, 1]],
          ],
    }
    g.headTilt = anthurium ? rng.range(1.15, 1.35) : rng.range(0.8, 1.05)
    g.headTurn = rng.gauss(0, 0.25)
    g.receptacleRadius = 3
    g.headRadius = anthurium ? L * 0.7 : L * 0.55
    g.bloomLift = anthurium ? 6 : L * 0.42
    g.stemCurve *= 0.4
    g.stemBaseRadius = Math.max(g.stemBaseRadius, 3.6)
    g.stemTipRadius = Math.max(g.stemTipRadius, 2.4)
    g.leafCount = rng.int(2, 3)
    g.leafInsertLow = rng.range(0.04, 0.1)
    g.leafInsertHigh = rng.range(0.18, 0.3)
    g.petioleLength = rng.range(60, 100)
    g.bladeLength = rng.range(80, 110)
    g.bladeWidth = rng.range(36, 48)
    g.leafAngle = rng.range(0.35, 0.6)
    g.leafDroop = rng.range(0.25, 0.45)
    g.bladeSerration = 0
    g.leafProfile = 'heart'
    g.leafBaseLobe = rng.range(0.5, 0.8)
    g.leafStyle = [0, 0, 0, 3]
  },
}

export function applySpecies(g, species) {
  const plan = GENES[species]
  if (!plan) return
  const rng = createRng((g.seed ^ 0x51ed270b) >>> 0)
  plan(g, rng)
  // Exotic organs carry their own gradients from base to tip, so the pencil has
  // to follow them all the way out rather than fading to paper past the throat
  // the way a wild bloom's blush does.
  g.blushAmount = rng.range(0.86, 1.02)
  g.blushSpread = rng.range(2.2, 3)
}

// Markings for the wild plan: a spotted throat, nectar guides, a picotee rim.
// Their own stream for the same reason as the species -- wild seeds keep their
// shape, and simply gain a little more to look at.
export function applyMarkings(g) {
  const rng = createRng((g.seed ^ 0x1b873593) >>> 0)
  const spots = rng.chance(0.16) ? rng.range(0.4, 0.9) : 0
  const veins = rng.chance(0.3) ? rng.range(0.35, 0.8) : 0
  const edge = rng.chance(0.14) ? rng.range(0.5, 0.9) : 0
  const throatDark = [g.throatHue + rng.gauss(0, 0.02), Math.min(1, g.petalSat + 0.35), g.petalBaseVal * 0.5]
  const picotee = [g.petalHue + rng.range(-0.08, 0.08), Math.min(1, g.petalSat + 0.3), g.petalVal * 0.72]
  g.petalStyle = [spots, veins, edge, 0]
  // One accent for all three, so a picotee seed uses its rim colour and a
  // spotted seed its throat colour.
  g.petalAccent = edge > 0 && spots === 0 && veins === 0 ? picotee : throatDark
}
