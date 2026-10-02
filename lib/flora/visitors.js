// Everything that happens *to* the bouquet: the pointer's breeze, the gusts
// that sweep through every so often, the petals they carry off, and the bee.
//
// Runs once per rendered frame, before the physics steps. It reads where things
// are from the previous frame's bone matrices -- a frame of lag nobody can see
// -- and writes its pushes into each solver's external channels.

import { Vector3 } from 'three'

import { createBee } from './bee.js'
import { createBreeze } from './breeze.js'
import { GRAVITY, clearExternal } from './physics.js'

const _v = new Vector3()

// A gust: a couple of seconds where the breeze swells to two and a half times
// its strength, every eight to fifteen seconds.
const GUST_SECONDS = 2.4
const GUST_BOOST = 1.5

// The pointer's breeze: how far it reaches (screen px) and how much of the
// pointer's speed reaches the plant as air.
const POINTER_REACH = 120
const POINTER_GAIN = 0.7

// A bee weighs about half what the head it lands on does, which on these
// lumped masses dips a bloom a few pixels -- visible, not a collapse.
const BEE_WEIGHT = 0.5

function rand(a, b) {
  return a + Math.random() * (b - a)
}

export function createVisitors({ group, container }) {
  const bee = createBee()
  const breeze = createBreeze()
  group.add(breeze.object, bee.object)

  // Pointer in canvas pixels (y down), with a smoothed velocity.
  const pointer = { sx: 0, sy: 0, vx: 0, vy: 0, t: 0, seen: false, active: false, down: false }
  const local = { x: 0, y: 0, active: false }
  let direction = Math.random() < 0.5 ? 1 : -1
  let nextGust = rand(5, 8)
  let gustStart = -100
  let nextLoneLine = rand(3, 6)
  let lineCooldown = 0
  let thump = 0
  let poke = null
  const petalCooldown = [0, 0, 0]
  const blooms = []

  function toCanvas(e) {
    const rect = container.getBoundingClientRect()
    return [e.clientX - rect.left, e.clientY - rect.top]
  }

  function onMove(e) {
    const [x, y] = toCanvas(e)
    const now = performance.now()
    if (pointer.seen) {
      const dt = Math.max((now - pointer.t) / 1000, 1 / 240)
      pointer.vx += ((x - pointer.sx) / dt - pointer.vx) * 0.5
      pointer.vy += ((y - pointer.sy) / dt - pointer.vy) * 0.5
    }
    pointer.sx = x
    pointer.sy = y
    pointer.t = now
    pointer.seen = true
    pointer.active = true
  }
  function onLeave() {
    pointer.active = false
    pointer.seen = false
  }
  // A tap or click on a flower gives it a flick.
  function onDown(e) {
    const [x, y] = toCanvas(e)
    poke = { x, y }
  }

  window.addEventListener('pointermove', onMove, { passive: true })
  window.addEventListener('pointerdown', onDown, { passive: true })
  document.documentElement.addEventListener('pointerleave', onLeave)
  window.addEventListener('blur', onLeave)

  // Bloom anchors in group space, for the bee to aim at and petals to leave from.
  function measureBlooms(slots, reveal) {
    blooms.length = 0
    group.updateMatrixWorld()
    for (let i = 0; i < slots.length; i++) {
      const { plant, layout } = slots[i]
      if (layout.companion && reveal < 0.6) continue
      _v.set(0, plant.spec.bloomLift, 0).applyMatrix4(plant.bones[plant.spec.bloomBone].matrixWorld)
      const sx = _v.x
      const sy = -_v.y
      group.worldToLocal(_v)
      blooms.push({ x: _v.x, y: _v.y, sx, sy, slot: i, plant, head: plant.genome.headRadius * slots[i].scale })
    }
  }

  function frame(dt, t, slots, params, size, reveal) {
    const scale = params.scale
    const live = reveal > 0.35
    bee.object.visible = live
    breeze.object.visible = live

    // Pointer velocity dies away once it stops moving.
    const idle = (performance.now() - pointer.t) / 1000
    if (idle > 0.04) {
      const d = Math.exp(-dt * 9)
      pointer.vx *= d
      pointer.vy *= d
    }
    const speed = Math.hypot(pointer.vx, pointer.vy)
    local.x = (pointer.sx - params.centerX) / scale
    local.y = (params.centerY - pointer.sy) / scale
    local.active = pointer.active

    measureBlooms(slots, reveal)

    // --- Gusts --------------------------------------------------------------
    if (t > nextGust) {
      gustStart = t
      nextGust = t + rand(8, 15)
      // Now and then the breeze changes its mind about which way it blows.
      if (Math.random() < 0.25) direction = -direction
    }
    const gu = (t - gustStart) / GUST_SECONDS
    const env = gu >= 0 && gu <= 1 ? Math.pow(Math.sin(Math.PI * gu), 2) : 0
    for (const { plant } of slots) {
      plant.wind.boost = 1 + GUST_BOOST * env
      plant.wind.direction = direction
    }

    const bounds = {
      left: -params.centerX / scale,
      right: (size.width - params.centerX) / scale,
      top: params.centerY / scale,
      bottom: -(size.height - params.centerY) / scale,
    }

    if (live) {
      lineCooldown -= dt
      if (env > 0.25 && Math.random() < dt * 3.2) {
        breeze.spawnLine(rand(-340, 300) - direction * 40, rand(-70, 230), direction, rand(0.8, 1.15))
      }
      if (t > nextLoneLine) {
        nextLoneLine = t + rand(4, 8)
        breeze.spawnLine(rand(-300, 260) - direction * 40, rand(-40, 220), direction, rand(0.65, 0.9))
      }
      if (env > 0.55 && blooms.length && Math.random() < dt * 1.4) {
        const b = blooms[Math.floor(Math.random() * blooms.length)]
        const r = b.head * 0.5
        breeze.spawnPetal(
          b.x + rand(-r, r),
          b.y + rand(-r, r),
          b.plant.petalHSV,
          direction * rand(60, 130),
          rand(20, 70)
        )
      }
      // A fast swipe leaves a line behind it, and knocks petals off any bloom
      // it passes through.
      if (pointer.active && speed > 900 && lineCooldown <= 0) {
        lineCooldown = 0.35
        breeze.spawnLine(local.x - Math.sign(pointer.vx) * 60, local.y, pointer.vx >= 0 ? 1 : -1, 0.75)
      }
      for (const b of blooms) {
        petalCooldown[b.slot] -= dt
        if (!pointer.active || speed < 650 || petalCooldown[b.slot] > 0) continue
        if (Math.hypot(pointer.sx - b.sx, pointer.sy - b.sy) > b.head * scale * 0.75) continue
        petalCooldown[b.slot] = 0.45
        const n = 1 + Math.floor(Math.random() * 2)
        for (let k = 0; k < n; k++) {
          breeze.spawnPetal(
            b.x + rand(-8, 8),
            b.y + rand(-8, 8),
            b.plant.petalHSV,
            (pointer.vx / scale) * 0.25,
            (-pointer.vy / scale) * 0.25 + 40
          )
        }
      }
    }

    // --- Forces on the plants ----------------------------------------------
    for (const { plant } of slots) clearExternal(plant.solver)

    if (pointer.active && speed > 25 && live) {
      for (const { plant } of slots) {
        const solver = plant.solver
        const k = POINTER_GAIN / Math.max(plant.shared.uScale.value, 0.05)
        let touched = false
        for (let i = 0; i < solver.n; i++) {
          const m = plant.bones[i].matrixWorld.elements
          const dx = m[12] - pointer.sx
          const dy = -m[13] - pointer.sy
          const d2 = dx * dx + dy * dy
          if (d2 > POINTER_REACH * POINTER_REACH * 4) continue
          const f = Math.exp(-d2 / (POINTER_REACH * POINTER_REACH)) * k
          solver.extWindX[i] = pointer.vx * f
          solver.extWindY[i] = -pointer.vy * f
          touched = true
        }
        if (touched) solver.hasExternal = true
      }
    }

    if (poke) {
      for (const b of blooms) {
        if (Math.hypot(poke.x - b.sx, poke.y - b.sy) > b.head * scale * 0.8) continue
        b.poke = 0.14
        b.plant.pokeTimer = 0.14
        b.plant.pokeDir = Math.random() < 0.5 ? -1 : 1
        for (let k = 0; k < 3; k++) {
          breeze.spawnPetal(b.x, b.y, b.plant.petalHSV, rand(-90, 90), rand(60, 140))
        }
      }
      poke = null
    }
    for (const { plant } of slots) {
      if (!(plant.pokeTimer > 0)) continue
      plant.pokeTimer -= dt
      // A flick: a sideways shove on the head that the spring then rings out.
      const solver = plant.solver
      const push = GRAVITY * solver.subtreeMass[plant.spec.bloomBone] * 6 * plant.pokeDir
      for (const { bone, lever } of plant.bloomChain) solver.extForceX[bone] += push * lever
      solver.hasExternal = true
    }

    // --- The bee -----------------------------------------------------------
    if (live) {
      bee.update(dt, t, { blooms, pointer: local, bounds, enabled: true })
      if (bee.state.landed) thump = 0.12
      const perched = bee.perchedOn()
      const b = perched >= 0 ? blooms[perched] : null
      if (b) {
        const solver = b.plant.solver
        thump -= dt
        const w = GRAVITY * solver.subtreeMass[b.plant.spec.bloomBone] * BEE_WEIGHT * (thump > 0 ? 2.5 : 1)
        for (const { bone, lever } of b.plant.bloomChain) solver.extForceY[bone] -= w * lever
        solver.hasExternal = true
      }
    }

    breeze.update(dt, t, { windX: direction * (0.6 + env), bounds, opacity: 1 })
  }

  return {
    bee,
    breeze,
    frame,
    // Static drawings get the bee sitting on the hero bloom, wings at rest.
    placeStatic(slots, reveal) {
      measureBlooms(slots, reveal)
      if (blooms.length) bee.perchAt(blooms[0])
      bee.object.visible = reveal > 0.35
      breeze.object.visible = false
    },
    gust(t) {
      gustStart = t
    },
    reset() {
      bee.state.state = 'offstage'
      bee.state.timer = rand(2.6, 3.6)
      direction = Math.random() < 0.5 ? 1 : -1
      nextGust = rand(5, 8)
      gustStart = -100
    },
    setPixelRatio(dpr) {
      bee.setPixelRatio(dpr)
      breeze.setPixelRatio(dpr)
    },
    dispose() {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerdown', onDown)
      document.documentElement.removeEventListener('pointerleave', onLeave)
      window.removeEventListener('blur', onLeave)
      bee.dispose()
      breeze.dispose()
      group.remove(bee.object, breeze.object)
    },
  }
}
