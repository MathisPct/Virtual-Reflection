import { Matrix4, Box3 } from 'three'
import { vec, up } from './space.js'
import { cell, beamHeight, chamberPlan } from './chambers.js'
import {
  pack,
  pose,
  box,
  cylinder,
  socket,
  emitter,
  panel,
  track,
  fusion,
  prism,
  rack,
  shutter,
} from './chamber-parts.js'

const look = (p, target) => pack(new Matrix4().lookAt(p, target, up).setPosition(p))

// One test chamber: a rectangular hall with a vestibule behind each door.
export function generateChamber(seed, index, models) {
  const plan = chamberPlan(seed, index)
  const pieces = [],
    actors = [],
    lights = []
  const bounds = new Map()
  const at = (x, h, z) => vec(x, h, z)
  const beam = (x, z) => at(x, beamHeight, z)
  // Fit the Unity meshes to the modular sockets, including FBX offsets.
  function fit(name, p, w, h, d, yaw = 0, flat = false) {
    if (!bounds.has(name)) {
      const b = new Box3()
      for (const { geo } of models[name]) {
        if (!geo.boundingBox) geo.computeBoundingBox()
        b.union(geo.boundingBox)
      }
      bounds.set(name, b)
    }
    const b = bounds.get(name)
    const m = new Matrix4().makeRotationY(yaw)
    if (flat) m.multiply(new Matrix4().makeRotationX(-Math.PI / 2))
    m.scale((flat ? vec(w, d, h) : vec(w, h, d)).divide(b.getSize(vec())))
    const center = b.getCenter(vec()).applyMatrix4(m)
    return [name, pack(m.setPosition(p.clone().sub(center)))]
  }
  function view(type, eye, target) {
    const m = look(eye, target)
    m[7] -= 1.9
    const arm = 6 - eye.y - 0.55
    const mount = eye.clone().addScaledVector(up, 0.55 + arm / 2)
    actors.push({
      type,
      matrix: m,
      center: eye,
      pieces: [
        fit('security_cam', eye, 1.04, 1.22, 1.04, Math.atan2(eye.x - target.x, eye.z - target.z)),
        cylinder(mount, 0.13, arm, 'High_tech'),
        cylinder(eye.clone().addScaledVector(up, 0.51), 0.88, 0.065, 'Glowing'),
      ],
    })
  }
  function lamp(p, target, big = false) {
    lights.push([
      look(p, target),
      big ? [1, 0.41, 0.13] : [0.83, 0.98, 1],
      big ? 15 : 6,
      big ? 9 : 4,
      0,
      152,
      48,
    ])
  }

  const L = plan.length,
    H = plan.half
  const tiles = new Map()
  for (let i = 0; i < plan.cols; i++)
    for (let j = 0; j < plan.rows; j++) {
      const x = 3 + cell * i,
        z = -H + 3 + cell * j
      tiles.set(x + ',' + z, { x, z })
    }
  const vestibules = [
    { x: -3, z: plan.entry },
    { x: L + 3, z: plan.exit },
  ]
  for (const t of vestibules) tiles.set(t.x + ',' + t.z, { ...t, dim: true })

  for (const t of tiles.values()) {
    const { x, z } = t
    pieces.push(
      fit('Floor_Tile', at(x, -0.12, z), 6, 0.24, 6, 0, true),
      fit('Ceil_tech', at(x, 6.12, z), 6, 0.24, 6, 0, true),
    )
    for (const s of [-1, 1]) {
      pieces.push(
        box(at(x + s * 1.9, 5.77, z), 0.36, 0.4, 5.95, 'High_tech'),
        box(at(x + s * 1.9, 5.55, z), 0.085, 0.06, 3.8, 'Glowing'),
      )
      if (!t.dim) lamp(at(x + s * 1.9, 4.35, z), at(x, 1, z))
    }
    lamp(at(x, 3.15, z), at(x, 0, z))
  }
  // Walls on every open edge. The doors fill the edges to the vestibules.
  for (const { x, z } of tiles.values()) {
    for (const [dx, dz] of [
      [1, 0],
      [0, 1],
      [-1, 0],
      [0, -1],
    ]) {
      if (tiles.has(x + dx * cell + ',' + (z + dz * cell))) continue
      const ex = x + (dx * cell) / 2,
        ez = z + (dz * cell) / 2
      const yaw = Math.atan2(dx, dz)
      const edge = (i, h, inset) => at(ex + i * dz - dx * inset, h, ez - i * dx - dz * inset)
      for (const s of [-1, 1]) {
        pieces.push(
          fit('Wall_Tech', edge(1.5 * s, 2, -0.12), 3, 8.05, 0.24, yaw, true),
          fit('Pilier_Corner', edge(2.78 * s, 2, 0.19), 0.38, 7.88, 0.45, yaw, true),
        )
      }
      pieces.push(
        box(edge(0, 4.9, 0.12), 5.6, 0.18, 0.18, 'Copper', yaw),
        box(edge(0, 0.32, 0.11), 5.6, 0.35, 0.2, 'High_tech', yaw),
      )
    }
  }
  function frame(x, z) {
    for (const s of [-1, 1]) {
      pieces.push(
        box(at(x, 2.1, z + s * 2.45), 0.65, 4.2, 1.1, 'High_tech'),
        box(at(x + 0.35, 2.08, z + s * 1.98), 0.05, 3.95, 0.09, 'Glowing'),
        box(at(x - 0.35, 2.08, z + s * 1.98), 0.05, 3.95, 0.09, 'Glowing'),
      )
    }
    pieces.push(box(at(x, 5, z), 0.78, 2, 6, 'High_tech'))
  }
  frame(0, plan.entry)
  pieces.push(fit('Door', at(0, 2, plan.entry), 3.85, 4, 0.2, Math.PI / 2))
  frame(L, plan.exit)
  const door = at(L, 2, plan.exit)
  actors.push({
    type: 'exit',
    matrix: pose(door),
    center: at(L, 3.15, plan.exit),
    dest: look(at(L + 1.4, 0, plan.exit), at(L + 4, 0, plan.exit)),
    pieces: [fit('Door', door, 3.85, 4, 0.2, Math.PI / 2)],
  })
  // One lamp per lit receiver light above the exit.
  const goals = plan.items.filter((i) => i.kind === 'receiver')
  goals.forEach((g, k) => {
    const p = at(L - 0.42, 4.55, plan.exit + (k - (goals.length - 1) / 2) * 0.62)
    pieces.push(box(p, 0.05, 0.36, 0.36, 'RGB' + g.color))
  })
  lamp(at(L - 1.5, 4.8, plan.exit), at(L, 2, plan.exit), true)

  for (const item of plan.items) {
    const [x, z] = item.at
    const p = beam(x, z)
    const own = { key: item.id, item }
    if (item.kind === 'emitter') actors.push({ ...emitter(item, p, item.color), ...own })
    else if (item.kind === 'mirror' || item.kind === 'splitter') {
      if (item.rail) {
        const axis = vec(item.rail.axis[0], 0, item.rail.axis[1])
        pieces.push(...track(at(x, 0.12, z), axis, item.rail.stops))
        const start = p.clone().addScaledVector(axis, item.rail.stops[item.stop])
        actors.push({ ...panel(item, start, true), ...own, axis })
      } else {
        pieces.push(...socket(fit, p))
        actors.push({ ...panel(item, p, false), ...own })
      }
    } else if (item.kind === 'fusion') actors.push({ ...fusion(item, p), ...own })
    else if (item.kind === 'prism') actors.push({ ...prism(item, p), ...own })
    else if (item.kind === 'rack') {
      const axis = vec(item.axis[0], 0, item.axis[1])
      const mid = (item.panes.length - 1) / 2
      const offsets = item.panes.map((_, k) => (mid - k) * 2.4)
      pieces.push(...track(at(x, 0.12, z), axis, offsets))
      const start = p.clone().addScaledVector(axis, offsets[item.stop])
      actors.push({ ...rack(item, start, axis), ...own, axis })
    } else if (item.kind === 'shutter') {
      const from = at(item.from[0], 0, item.from[1]),
        to = at(item.to[0], 0, item.to[1])
      actors.push({ ...shutter(from, to), ...own })
      for (const end of [from, to])
        pieces.push(box(end.clone().setY(1.6), 0.34, 3.2, 0.34, 'Copper'))
      // A slot in the floor receives the lowered shutter.
      pieces.push(
        box(
          from.clone().lerp(to, 0.5).setY(0.01),
          from.distanceTo(to),
          0.02,
          0.42,
          'Plastic black',
          Math.atan2(-(to.z - from.z), to.x - from.x),
        ),
      )
    } else if (item.kind === 'receiver') {
      const a = (item.facing * Math.PI) / 180
      const dir = vec(Math.cos(a), 0, Math.sin(a))
      const across = vec(-dir.z, 0, dir.x).multiplyScalar(0.82)
      pieces.push(...socket(fit, p))
      const sensor = new Matrix4()
        .makeBasis(up, dir, across.clone().normalize())
        .scale(vec(0.175, 0.175, 0.175))
        .setPosition(p)
      const parts = [
        fit('receptor', p.clone().addScaledVector(dir, 0.72), 1.44, 2.18, 2.18, -a),
        ['sphere', pose(p, vec(0.52, 0.52, 0.52)), 'EmissivePart'],
        box(p.clone().addScaledVector(up, 1.33), 1.54, 0.18, 1.54, 'RGB' + item.color),
      ]
      if (item.latch) {
        // A lock ring and a glowing cable to the shutter it controls.
        parts.push(cylinder(p.clone().addScaledVector(up, 1.62), 0.9, 0.3, 'Lamp0'))
        const gate = plan.items.find((i) => i.kind === 'shutter' && i.latch === item.latch)
        const target = at(gate.at[0], 0.03, gate.at[1])
        const start = at(x, 0.03, z)
        const corner = at(start.x, 0.03, target.z)
        for (const [p0, p1] of [
          [start, corner],
          [corner, target],
        ]) {
          const length = p0.distanceTo(p1)
          if (length < 0.1) continue
          const yaw = Math.atan2(p1.x - p0.x, p1.z - p0.z)
          parts.push(box(p0.clone().lerp(p1, 0.5), 0.12, 0.03, length + 0.12, 'Lamp0', yaw))
        }
      }
      actors.push({
        type: 'receiver',
        center: p,
        across,
        matrix: pose(p),
        sensor: pack(sensor),
        pieces: parts,
        ...own,
      })
      lamp(at(x, 4.4, z).addScaledVector(dir, -2), p, true)
    }
  }
  plan.cameras.forEach(([x, y, z, tx, ty, tz], i) =>
    view(i ? 'camera' : 'spawn', at(x, y, z), at(tx, ty, tz)),
  )
  return {
    plan,
    actors,
    pieces,
    lights,
    fog: { color: [1, 0.45773745, 0.13333334], mode: 3, density: 0.04 },
  }
}
