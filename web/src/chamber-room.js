import { Matrix4 } from 'three'
import { vec, up } from './space.js'
import { beamHeight, levelFour } from './chambers.js'
import { pack, pose, box, socket, emitter, panel, track, fusion, shutter } from './chamber-parts.js'
import { look, architecture, fittings, securityCamera } from './facility.js'

export function buildLevelFour(models) {
  const plan = levelFour()
  const pieces = [],
    actors = [],
    lights = []
  const fit = fittings(models)
  const { wall, rib, tile, lamp } = architecture(fit, pieces, lights)
  const at = vec
  const beam = (x, z) => vec(x, beamHeight, z)
  for (const { x, z, base, top } of plan.tiles)
    tile(x, z, base, top, base < 0 ? 1 : 0, z === 12 ? 4.82 : 2.65)
  for (const { x, z, width, depth, height, bottom = 0 } of plan.baffles) {
    pieces.push(
      box(at(x, (height + bottom) / 2, z), width, height - bottom, depth, 'High_tech'),
      box(at(x, height + 0.03, z), width + 0.04, 0.06, depth + 0.04, 'Plastic black'),
      box(at(x, 0.14, z), width + 0.08, 0.28, depth + 0.08, 'Plastic black'),
    )
    if (bottom) {
      const posts = width > depth ? [x - width / 4, x + width / 4] : [x]
      for (const u of posts) pieces.push(box(at(u, bottom / 2, z), 0.38, bottom, 0.4, 'High_tech'))
    }
  }
  for (const { x, z, dx, dz, bottom, top } of plan.walls) {
    if (x === 0 && z === 0) continue
    wall(x, z, dx, dz, bottom, top)
  }
  // The return duct is sealed until the home receiver opens its window.
  for (const { x, z, width } of plan.partitions) {
    const bottom = plan.tiles.find((t) => Math.abs(t.x - x) < 3 && t.z === z - 3).base
    wall(x, z - 0.1, 0, 1, bottom, 4.2, width)
    wall(x, z + 0.1, 0, -1, bottom, 4.2, width)
  }
  pieces.push(box(vec(8, 2.1, 3), 0.18, 4.2, 0.6, 'Copper'))
  for (const s of [-1, 1]) {
    wall(18, s * 2.52, 1, 0, 0, 4.2, 1)
    wall(18, s * 2.52, -1, 0, 0, 4.2, 1)
    pieces.push(box(vec(18, 2.1, s * 2.04), 0.56, 4.2, 0.26, 'Copper'))
    rib(15 + 2.68 * s, -3, -s, 0, 0, 4.2)
    rib(24, -6 + s * 2.6, 1, 0, 0, 4.2)
    rib(30.42, s * 2.58, -1, 0, 0, 8.4)
    rib(36.5, 12 + s * 2.58, 0, s, 0, 8.4)
  }
  const window = vec(18, 2.1, 0)
  actors.push({
    type: 'window',
    center: window,
    matrix: pose(window),
    pieces: [
      box(vec(18, 0.63, 0), 0.55, 1.26, 4, 'High_tech'),
      box(vec(18, 3.28, 0), 0.55, 1.84, 4, 'High_tech'),
      box(vec(18, 1.8, 0), 0.2, 1.1, 4, 'Glass'),
      box(vec(18, 1.26, 0), 0.6, 0.09, 4, 'Copper'),
      box(vec(18, 2.36, 0), 0.6, 0.09, 4, 'Copper'),
    ],
  })
  const { x, z, bottom, depth, width } = plan.lintel
  pieces.push(box(vec(x, (4.2 + bottom) / 2, z), depth, 4.2 - bottom, width, 'High_tech'))
  // The door is visible from the vestibule. Its receiver faces back into
  // the building so its purpose becomes clear from the first camera.
  for (const s of [-1, 1]) {
    pieces.push(box(vec(0, 2.1, s * 2.42), 0.72, 4.2, 1.18, 'High_tech'))
    rib(0.47, s * 1.89, -1, 0, 0, 4.2)
  }
  pieces.push(box(vec(0, 3.93, 0), 0.78, 0.54, 4, 'High_tech'))
  const door = vec(0, 1.86, 0)
  actors.push({
    type: 'exit',
    matrix: pose(door),
    center: vec(0, 2.6, 0),
    dest: look(vec(-1.4, 0, 0), vec(-5, 0, 0)),
    pieces: [fit('Door', door, 3.78, 3.72, 0.24, -Math.PI / 2)],
  })
  tile(-3, 0, 0, 4.2)
  wall(-6, 0, -1, 0, 0, 4.2)
  for (const s of [-1, 1]) wall(-3, 3 * s, 0, s, 0, 4.2)
  lamp(vec(1.5, 3.35, 0.2), door, true)
  lamp(vec(35.4, 3.65, 12.5), beam(39, 12), true)

  lamp(vec(15.8, 3.64, -6.8), beam(15, -6), true)
  lamp(vec(33, 6.1, -3.6), beam(33, 0), true)
  lamp(vec(39, 4.45, 7.5), beam(39, 6), true)
  for (const item of plan.items) {
    const [x, z] = item.at
    const p = beam(x, z)
    const own = { key: item.id, item }
    if (item.kind === 'emitter') {
      if (item.id === 'cyan') p.y = plan.cyanHeight
      actors.push({ ...emitter(item, p, item.color), ...own })
    } else if (item.kind === 'mirror' || item.kind === 'splitter') {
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
    else if (item.kind === 'shutter') {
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
      ]
      if (item.latch) {
        // Each red contact has a single continuous cable to its device.
        const linked = plan.items.find((i) => i.id === item.latch)
        const target = at(linked.at[0], 0.03, linked.at[1])
        const start = at(x, 0.03, z)
        const cableX = linked.kind === 'shutter' ? x + 2.24 : x - 1.72
        const corner = at(cableX, 0.03, target.z)
        const elbow = at(cableX, 0.03, start.z)
        for (const [p0, p1] of [
          [start, elbow],
          [elbow, corner],
          [corner, target],
        ]) {
          const length = p0.distanceTo(p1)
          if (length < 0.1) continue
          const yaw = Math.atan2(p1.x - p0.x, p1.z - p0.z)
          parts.push(box(p0.clone().lerp(p1, 0.5), 0.068, 0.025, length + 0.068, 'Lamp0', yaw))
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
      if (item.latch) lamp(at(x, 3.75, z).addScaledVector(dir, -1.6), p, true)
    }
  }
  for (const [i, { x, y, z, tx, ty, tz }] of plan.cameras.entries()) {
    const ceiling = plan.tiles.find((t) => Math.abs(t.x - x) <= 3 && Math.abs(t.z - z) <= 3).top
    actors.push(securityCamera(fit, i ? 'camera' : 'spawn', vec(x, y, z), vec(tx, ty, tz), ceiling))
  }
  return {
    plan,
    actors,
    pieces,
    lights,
    fog: { color: [1, 0.45773745, 0.13333334], mode: 3, density: 0.04 },
  }
}
