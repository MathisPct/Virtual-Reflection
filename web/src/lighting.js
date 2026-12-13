import * as T from 'three'
import { forward, position, matrix } from './space.js'

// The light strips on floors, pillars and ceilings share the same tint
// as the small spotlights. Approximate each long strip by a row of emitters.
function stripLights(pieces, models) {
  const sources = []
  for (const [name, transform] of pieces) {
    const lamp = models[name].find(({ material }) => material === 'Glowing')
    if (!lamp) continue
    const box = lamp.geo.boundingBox.clone().applyMatrix4(matrix(transform))
    const center = box.getCenter(new T.Vector3())
    const extents = box.getSize(new T.Vector3()).toArray()
    const length = Math.max(...extents)
    const axis = extents.indexOf(length)
    const count = Math.ceil(length / 0.45)
    for (let i = 0; i < count; i++) {
      const point = center.clone()
      point.setComponent(axis, center.getComponent(axis) + length * ((i + 0.5) / count - 0.5))
      sources.push({ point, radius: 1.55, strength: (0.15 * length) / count })
    }
  }
  return sources
}

// Store the combined direction and intensity in a volume so moving mirrors
// sample all the nearby fixtures with one hardware-filtered lookup.
export function fixtureGrid(fixtures, strips = []) {
  const box = new T.Box3()
  const sources = fixtures
    .map(([m, , strength, radius, , outer, inner]) => ({
      point: position(m),
      direction: forward(m),
      strength,
      radius,
      edge: Math.cos((outer * Math.PI) / 360),
      core: Math.cos((inner * Math.PI) / 360),
    }))
    .concat(strips)
  for (const { point, radius } of sources) {
    box.union(new T.Box3().setFromCenterAndSize(point, new T.Vector3().setScalar(2 * radius)))
  }
  const span = box.getSize(new T.Vector3())
  const step = Math.max(0.35, span.x / 192, span.y / 192, span.z / 192)
  const size = span
    .divideScalar(step)
    .ceil()
    .max(new T.Vector3(1, 1, 1))
  const [width, height, depth] = size.toArray()
  const data = new Uint8Array(width * height * depth * 4)
  const sum = new Float32Array(data.length)
  const delta = new T.Vector3()
  for (const { point, direction, strength, radius, edge, core } of sources) {
    const center = point.clone().sub(box.min).divideScalar(step).subScalar(0.5)
    const low = center
      .clone()
      .subScalar(radius / step)
      .ceil()
      .max(new T.Vector3())
    const high = center
      .clone()
      .addScalar(radius / step)
      .floor()
      .min(size.clone().subScalar(1))
    for (let z = low.z; z <= high.z; z++)
      for (let y = low.y; y <= high.y; y++)
        for (let x = low.x; x <= high.x; x++) {
          delta.set(x, y, z).sub(center).multiplyScalar(step)
          const d2 = delta.lengthSq()
          if (d2 >= radius * radius) continue
          delta.divideScalar(Math.sqrt(d2) || 1)
          const cone = direction ? T.MathUtils.smoothstep(direction.dot(delta), edge, core) : 1
          const light =
            (cone * strength * (1 - d2 / (radius * radius)) ** 2) / ((direction ? 0.65 : 0.14) + d2)
          const i = ((z * height + y) * width + x) * 4
          sum[i] -= delta.x * light
          sum[i + 1] -= delta.y * light
          sum[i + 2] -= delta.z * light
          sum[i + 3] += light
        }
  }
  for (let i = 0; i < sum.length; i += 4) {
    const energy = sum[i + 3]
    if (!energy) {
      data[i] = data[i + 1] = data[i + 2] = 128
      continue
    }
    for (let k = 0; k < 3; k++)
      data[i + k] = Math.round(127.5 + (127.5 * sum[i + k]) / Math.max(energy, 0.05))
    data[i + 3] = Math.round(255 * Math.sqrt(Math.min(1, energy / 4)))
  }
  const map = new T.Data3DTexture(data, width, height, depth)
  map.minFilter = map.magFilter = T.LinearFilter
  map.needsUpdate = true
  const color = new T.Color().fromArray(fixtures[0]?.[1] ?? [0, 0, 0]).convertSRGBToLinear()
  return {
    map,
    origin: sources.length ? box.min : new T.Vector3(),
    scale: size.multiplyScalar(step),
    color,
  }
}

export function lightRoom(level, shared, models) {
  const { fog } = level
  shared.fog.value = fog ? fog.density * 0.56 : 0
  shared.fogSquared.value = fog?.mode === 3
  shared.haze.value.fromArray(fog?.color ?? [0, 0, 0]).convertSRGBToLinear()
  // Keep the receiver legible through the long, orange corridors.
  shared.haze.value.multiplyScalar(fog?.color[0] === 1 ? 0.17 : 0.83)
  shared.colors.value.forEach((v) => v.set(0, 0, 0, 1))
  shared.spots.value.forEach((v) => v.set(0, 0, 0, 0))
  shared.fixtures.value?.dispose()
  const small = ([, , , range, type]) => type === 0 && range <= 4
  const grid = fixtureGrid(level.lights.filter(small), stripLights(level.pieces, models))
  shared.fixtures.value = grid.map
  shared.gridOrigin.value = grid.origin
  shared.gridSize.value = grid.scale
  shared.gridTint.value = grid.color
  // The seven main lights retain individual highlights and cone angles.
  // The remaining five slots follow the laser's current impacts.
  const keyLights = level.lights.filter((l) => !small(l))
  keyLights.slice(0, 7).forEach(([m, c, p, r, type, outer, inner], i) => {
    const color = new T.Color().fromArray(c).convertSRGBToLinear()
    // Give the intense red emergency lights a little warm spill on the metal.
    if (color.r > color.g && color.g < 0.02) color.g += 0.042 * color.r
    const intensity = Math.min(21, (color.r > color.b ? 2.75 : 1.88) * Math.sqrt(p))
    shared.lights.value[i].set(m[3], m[7], m[11], r)
    shared.colors.value[i].set(color.r * intensity, color.g * intensity, color.b * intensity, 1)
    if (type === 0) {
      const dir = forward(m)
      shared.spots.value[i].set(dir.x, dir.y, dir.z, Math.cos((outer * Math.PI) / 360))
      shared.colors.value[i].w = Math.cos((inner * Math.PI) / 360)
    }
  })
}
