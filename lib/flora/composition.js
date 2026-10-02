// Where the three plants stand relative to one another.
//
// Offsets are in the renderer's one-unit-per-CSS-pixel space, measured from the
// hero bloom -- which sits at the origin, because plant.js anchors every plant on
// its own flower rather than on its root. So slot 0 is the flower the header
// collapses into, and everything else is placed around it.
//
// The companions are set back in z as much as they are moved out in x. The sketch
// pass is fully opaque, so a plant behind is genuinely occluded by one in front,
// and that overlap is what makes the group read as three plants standing at
// different depths instead of three stickers on the same pane of glass.
export const BOUQUET = [
  // The hero. Full size, drawn first, and the only one left when the header
  // collapses -- a 48px logo has room for one flower, not a border.
  { x: 0, y: 0, z: 0, scale: 1, growDelay: 0, companion: false, salt: null },
  // Both companions stand above the hero, never below it. The band directly under
  // the hero's bloom belongs to the links and the avatar, and a companion head
  // hanging into it puts a petal behind the social icons.
  { x: -218, y: 88, z: -140, scale: 0.62, growDelay: 0.5, companion: true, salt: 0x9e3779b9 },
  { x: 202, y: 36, z: -260, scale: 0.7, growDelay: 0.95, companion: true, salt: 0x85ebca6b },
]

// Group scale at which the companions are fully folded away, and at which they
// are fully out. Both sit between the collapsed header's 0.21-0.26 and the hero's
// 1.0, so the fold happens entirely inside the scroll that collapses the header.
export const COMPANION_FADE_IN = 0.42
export const COMPANION_FADE_OUT = 0.74

// How far out and how large a companion stands at a given group scale. Scaling
// them away rather than switching them off matters because the sketch pass is
// opaque and cannot cross-fade: a `visible` flip is a hard pop mid-scroll, while
// shrinking toward the hero's own bloom reads as the group gathering itself back
// into a mark.
export function companionReveal(groupScale) {
  const t = Math.min(Math.max((groupScale - COMPANION_FADE_IN) / (COMPANION_FADE_OUT - COMPANION_FADE_IN), 0), 1)
  return t * t * (3 - 2 * t)
}

// A companion samples its petal length and splay independently of the hero's, and
// between them those span nearly 3:1 -- so a fixed slot scale regularly hands the
// background plant the largest flower on the page and the depth cue inverts. Size
// each companion against the hero's head instead, then clamp: the aim is a legible
// hierarchy, not three identical blooms at three sizes. A companion that lands at
// the top of the clamp is a tall plant carrying a small flower, which is a real
// thing for a plant to be; one at the bottom is simply further away.
const HEAD_FIT_MIN = 0.62
const HEAD_FIT_MAX = 1.3

export function fitCompanion(slotScale, heroHead, companionHead) {
  if (!(companionHead > 0) || !(heroHead > 0)) return slotScale
  const fit = Math.min(Math.max(heroHead / companionHead, HEAD_FIT_MIN), HEAD_FIT_MAX)
  return slotScale * fit
}

// Companion seeds are derived from the scene seed so ?seed= still names the whole
// arrangement. Hashed rather than added: neighbouring seed values would otherwise
// hand slot 1 the plant that slot 0 had a moment ago, and re-rolling the flower
// would visibly shuffle the same three plants between positions.
export function bouquetSeed(seed, salt) {
  if (salt === null) return seed
  let h = (seed ^ salt) >>> 0
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b) >>> 0
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b) >>> 0
  return (h ^ (h >>> 16)) >>> 0
}
