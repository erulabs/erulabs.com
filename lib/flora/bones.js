// Low-level bone and organ bookkeeping shared by skeleton.js (the wild plan) and
// blooms.js (the exotic ones). Everything here appends to an accumulator in
// parent-before-child order, which the radius pass, the geometry builder and
// the physics solver all rely on.

export function createAccumulator() {
  return { parentIdx: [], length: [], kind: [], restEuler: [], offsetY: [], tipRadius: [], organs: [] }
}

export function addBone(acc, parent, length, kind, offsetY, ex, ey, ez, tipRadius) {
  const idx = acc.parentIdx.length
  acc.parentIdx.push(parent)
  acc.length.push(length)
  acc.kind.push(kind)
  acc.offsetY.push(offsetY)
  acc.restEuler.push(ex, ey, ez)
  acc.tipRadius.push(tipRadius)
  return idx
}

// A run of `segments` bones totalling `length`. The first joint takes the base
// rotation -- x is a lean toward the viewer, y the azimuth around the parent,
// z the splay -- and the remaining joints share `curl` between them, which is
// what turns a straight organ into a recurved one.
export function addChain(
  acc,
  rng,
  { parent, offset, length, segments, kind, x = 0, y = 0, z = 0, curl = 0, curlX = 0, radius = 0.4, jitter = 0.04 }
) {
  const segLen = length / segments
  const rest = Math.max(segments - 1, 1)
  const bones = []
  for (let s = 0; s < segments; s++) {
    const first = s === 0
    bones.push(
      addBone(
        acc,
        first ? parent : bones[s - 1],
        segLen,
        kind,
        first ? offset : segLen,
        (first ? x : curlX / rest) + rng.gauss(0, jitter * 0.5),
        first ? y : 0,
        (first ? z : curl / rest) + rng.gauss(0, jitter),
        radius
      )
    )
  }
  return bones
}
