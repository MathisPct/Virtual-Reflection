import { Matrix4 } from 'three'
import { position, forward, matrix, vec } from './space.js'

// All three Unity puzzles fire a horizontal beam. Intersect the actual
// triangles with its plane once, including tilted or inverted instances.
export function section(geo, transform, height) {
  if (!geo.boundingBox) geo.computeBoundingBox()
  const bounds = geo.boundingBox.clone().applyMatrix4(transform)
  if (height < bounds.min.y || height > bounds.max.y) return []
  const p = geo.attributes.position,
    idx = geo.index
  const lines = [],
    v = [vec(), vec(), vec()]
  for (let i = 0; i < (idx?.count ?? p.count); i += 3) {
    for (let k = 0; k < 3; k++)
      v[k].fromBufferAttribute(p, idx ? idx.getX(i + k) : i + k).applyMatrix4(transform)
    const points = []
    for (let k = 0; k < 3; k++) {
      const a = v[k],
        b = v[(k + 1) % 3]
      if (a.y > height !== b.y > height) points.push(a.clone().lerp(b, (height - a.y) / (b.y - a.y)))
    }
    if (points.length === 2 && points[0].distanceToSquared(points[1]) > 1e-12) lines.push(points)
  }
  return lines
}

export function walls(level, models, y) {
  const barriers = []
  for (const [name, m] of level.pieces) {
    if (
      [
        'Wall_Tech',
        'box',
        'Pilier_Corner',
        'Floor_Tile',
        'Ceil_tech',
        'Floor_Corner',
        'Ceil_Corner',
      ].includes(name)
    ) {
      for (const { geo } of models[name]) barriers.push(...section(geo, matrix(m), y))
    }
  }
  return barriers
}

export function cast(origin, dir, segments, maxDistance = 50) {
  let nearest = maxDistance,
    hit = null
  for (const [a, b, owner] of segments) {
    const dx = b.x - a.x,
      dz = b.z - a.z
    const cross = dir.x * dz - dir.z * dx
    if (Math.abs(cross) < 1e-9) continue
    const ax = a.x - origin.x,
      az = a.z - origin.z
    const distance = (ax * dz - az * dx) / cross
    if (distance <= 0.00005 || distance >= nearest) continue
    const u = (ax * dir.z - az * dir.x) / cross
    if (u < -0.00001 || u > 1.00001) continue
    nearest = distance
    hit = { owner, normal: vec(-dz, 0, dx).normalize() }
  }
  return { ...hit, point: origin.clone().addScaledVector(dir, nearest), distance: nearest }
}

export function trace(origin, direction, segments) {
  const points = [origin],
    lit = new Set(),
    dir = direction.clone()
  for (let i = 0; i <= 25; i++) {
    const { owner, normal, point } = cast(points.at(-1), dir, segments)
    points.push(point)
    if (!owner) break
    lit.add(owner)
    if (owner.type !== 'mirror') break
    dir.reflect(normal)
  }
  return { points, lit }
}

export function createOptics(level, models, actors) {
  const tower = actors.find((a) => a.type === 'tower')
  const mirrors = actors.filter((a) => a.type === 'mirror')
  const receiver = actors.find((a) => a.type === 'receiver')
  const laser = tower?.laser || level.laser
  const source = position(laser),
    direction = forward(laser)
  direction.y = 0
  direction.normalize()
  const barriers = walls(level, models, source.y)
  const sensor = matrix(receiver.sensor)
  const target = position(receiver.sensor)
  const across = vec().setFromMatrixColumn(sensor, 2).multiplyScalar(5)
  barriers.push([target.clone().sub(across), target.clone().add(across), receiver])
  if (tower) source.sub(tower.root.position)
  const required = [...mirrors.filter((a) => a.required), receiver]
  function update() {
    const m = tower ? tower.rotor.matrixWorld : new Matrix4()
    const segments = barriers.slice()
    for (const mirror of mirrors) {
      const prism = mirror.prism
      const edges = section(
        prism.geometry,
        prism.matrixWorld,
        source.y + (tower ? tower.root.position.y : 0),
      )
      for (const edge of edges) segments.push([...edge, mirror])
    }
    const result = trace(
      source.clone().applyMatrix4(m),
      direction.clone().transformDirection(m),
      segments,
    )
    return { ...result, unlocked: required.every((x) => result.lit.has(x)) }
  }
  return { barriers, receiver, required, target, mirrors, tower, update }
}
