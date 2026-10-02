// Assembles a plant from a seed: genome -> skeleton -> geometry -> materials.

import { Group, Matrix4, SkinnedMesh, Vector3 } from 'three'

import { buildGeometry } from './geometry.js'
import { KIND_PETAL, createGenome } from './genome.js'
import { createOutlineMaterial, createSharedUniforms, createSketchMaterial } from './materials.js'
import { createSolver, stepSolver, writePose } from './physics.js'
import { buildSkeletonSpec, instantiateSkeleton } from './skeleton.js'
import { createWind } from './wind.js'

// Geometry is authored in the skeleton's own bind space, so the bind matrix is
// identity. AttachedBindMode then cancels the parent group's transform before
// skinning and modelViewMatrix reapplies it -- which is why the bones must be
// parented to the same group as the mesh.
const BIND_MATRIX = new Matrix4()

export function buildPlant(seed, growDelay = 0, species = null) {
  const genome = createGenome(seed, species)
  const spec = buildSkeletonSpec(genome)
  const { bones, root, skeleton } = instantiateSkeleton(spec)
  const geometry = buildGeometry(spec, genome)

  const solver = createSolver(spec, genome)
  const wind = createWind(genome)

  const shared = createSharedUniforms(genome)
  const material = createSketchMaterial(shared)
  const outlineMaterial = createOutlineMaterial(shared)

  // Two meshes over one geometry and one skeleton. three guards Skeleton.update
  // with `skeleton.frame !== info.render.frame`, so the second mesh costs no
  // extra bone work -- just the draw call.
  const mesh = new SkinnedMesh(geometry, material)
  const outline = new SkinnedMesh(geometry, outlineMaterial)

  for (const m of [mesh, outline]) {
    // A SkinnedMesh bounding sphere is computed from the bind pose; droop and
    // wind push vertices outside it and the plant pops out of existence
    // mid-scroll.
    m.frustumCulled = false
    m.bind(skeleton, BIND_MATRIX)
  }

  // Hull first so it writes depth, then the plant over the top. three's default
  // depthFunc is LessEqual, so the coplanar ribbon faces still win.
  outline.renderOrder = 0
  mesh.renderOrder = 1

  // Bones and meshes go in one container so the scene adds and removes the plant
  // as a single unit -- removing the meshes and forgetting the bone root (or vice
  // versa) silently leaks a whole plant per regeneration.
  //
  // The container itself must stay at identity: AttachedBindMode derives
  // bindMatrixInverse from the mesh's world matrix to cancel the parent group's
  // transform, and a transform here would be applied twice.
  const container = new Group()

  // Measure where the bloom actually lands once the rest pose and gravity droop
  // are applied, then shift the plant so it sits on the origin. Without this a
  // strongly curved stem carries its flower well off to one side of the avatar.
  // The container transform is safe here: AttachedBindMode cancels the mesh's
  // whole world matrix before skinning and modelViewMatrix reapplies it.
  writePose(solver, bones)
  root.updateMatrixWorld(true)
  const anchor = new Vector3(0, spec.bloomLift, 0).applyMatrix4(bones[spec.bloomBone].matrixWorld)
  container.position.set(-anchor.x, -anchor.y, 0)

  container.add(root, outline, mesh)

  // The path from the bloom down to the root, for hanging a load on the flower
  // (a bee). The solver lumps each joint's load at its subtree's centre of mass,
  // which for a far-off joint is much nearer than the bloom really is, so each
  // entry carries the lever ratio that puts the load back where it belongs.
  const bloomChain = []
  const bloomY = spec.bindPos[spec.bloomBone * 3 + 1]
  for (let b = spec.bloomBone; b >= 0; b = spec.parentIdx[b]) {
    const arm = Math.abs(bloomY - spec.bindPos[b * 3 + 1]) + spec.length[b] * 0.5
    bloomChain.push({ bone: b, lever: Math.min(Math.max(arm / Math.max(solver.comDist[b], 1), 1), 4) })
  }

  // The petal colour a loose petal blowing off this plant should be: the mean
  // over the outer half of every petal, hue averaged round the circle.
  const petalHSV = meanPetalColour(geometry)

  return {
    seed,
    // Seconds to wait before this plant starts drawing itself in. The three
    // plants share one clock, so a stagger here is what makes them sprout one
    // after another rather than as a single synchronised chorus line.
    growDelay,
    genome,
    spec,
    container,
    root,
    bones,
    solver,
    wind,
    skeleton,
    bloomChain,
    petalHSV,
    meshes: [outline, mesh],
    geometries: [geometry],
    materials: [material, outlineMaterial],
    shared,
    setScale(scale) {
      shared.uScale.value = scale
    },
    setPixelRatio(dpr) {
      shared.uPixelRatio.value = dpr
    },
    setGrowth(g) {
      shared.uGrowth.value = g
    },
    setStrokeScale(k) {
      shared.uStrokeScale.value = k
    },
  }
}

function meanPetalColour(geometry) {
  const hsv = geometry.attributes.aHSV.array
  const meta = geometry.attributes.aMeta.array
  let cx = 0
  let cy = 0
  let sat = 0
  let val = 0
  let n = 0
  for (let i = 0; i < meta.length / 4; i++) {
    if (meta[i * 4 + 1] !== KIND_PETAL || meta[i * 4] < 0.45) continue
    const a = hsv[i * 3] * Math.PI * 2
    cx += Math.cos(a)
    cy += Math.sin(a)
    sat += hsv[i * 3 + 1]
    val += hsv[i * 3 + 2]
    n++
  }
  if (!n) return [0.95, 0.4, 0.95]
  const h = Math.atan2(cy, cx) / (Math.PI * 2)
  return [h < 0 ? h + 1 : h, sat / n, val / n]
}

// How long the plant takes to draw itself in. aGrowth staggers organs within it.
const GROW_SECONDS = 2.6
// Where uGrowth comes to rest. An organ unfurls over the third of the clock
// after its own aGrowth (the shaders' `* 3.0`), so the last organ -- a stamen
// starting at 0.86 -- is only whole once the clock passes 1.2. Stopping at 1,
// as this once did, left every late organ permanently half-grown: anthers
// floating in mid-air at the end of filaments that never reached them.
export const GROWTH_DONE = 1.34

export function updatePlant(plant, dt, elapsed, opts) {
  const windEnabled = !opts || opts.wind !== false
  plant.shared.uTime.value = elapsed
  if (!opts || opts.growth === undefined) {
    plant.shared.uGrowth.value = Math.min(Math.max((elapsed - plant.growDelay) / GROW_SECONDS, 0), GROWTH_DONE)
  } else {
    plant.shared.uGrowth.value = opts.growth
  }
  if (dt > 0) stepSolver(plant.solver, plant.wind, dt, elapsed, windEnabled)
  writePose(plant.solver, plant.bones)
}

export function disposePlant(plant) {
  plant.container.removeFromParent()
  for (let i = 0; i < plant.geometries.length; i++) plant.geometries[i].dispose()
  for (let i = 0; i < plant.materials.length; i++) plant.materials[i].dispose()
  // Frees the bone texture, which is one GPU texture per plant.
  if (plant.skeleton) plant.skeleton.dispose()
  plant.container.clear()
  plant.geometries.length = 0
  plant.materials.length = 0
  plant.meshes.length = 0
}
