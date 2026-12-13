import { Matrix4 } from 'three'
import { vec } from './space.js'
import { railDistance } from './workshop.js'

export const pack = (m) => m.transpose().toArray().slice(0, 12)
export const pose = (p, scale = vec(1, 1, 1), yaw = 0) =>
  pack(new Matrix4().makeRotationY(yaw).scale(scale).setPosition(p))
export const box = (p, w, h, d, label, yaw) => ['box', pose(p, vec(w, h, d), yaw), label]
export const cylinder = (p, diameter, height, label) => [
  'cylinder',
  pose(p, vec(diameter, height / 2, diameter)),
  label,
]
const offset = (p, x, y, z) => p.clone().add(vec(x, y, z))
const lens = (p, size, label) => ['sphere', pose(p, vec(size, size, size)), label]
const actor = (type, floor, center, pieces) => ({
  type,
  floor,
  center,
  pieces,
  matrix: pose(center),
})

// Factories emit descriptions. buildRoom shares the meshes and materials,
// batches stationary parts and creates one local pivot per moving part.
export function prism(floor, p) {
  const parts = [['crystal', pose(p, vec(2.3, 0.83, 2.3)), 'Glass'], lens(p, 0.46, 'Glowing')]
  for (const s of [-1, 1]) {
    const cap = offset(p, 0, s * 0.86, 0)
    parts.push(
      ['crystal', pose(cap, vec(2.45, 0.055, 2.45)), 'Copper'],
      cylinder(offset(cap, 0, s * 0.11, 0), 1.52, 0.12, 'High_tech'),
    )
  }
  for (let i = 0; i < 3; i++) {
    const a = (2 * Math.PI * i) / 3
    const edge = offset(p, Math.sin(a) * 1.12, 0, Math.cos(a) * 1.12)
    parts.push(cylinder(edge, 0.11, 1.72, 'Copper'), cylinder(edge, 0.14, 1.28, 'RGB' + (1 << i)))
  }
  return { ...actor('prism', floor, p, parts), movable: false, rotatable: true, stepped: true }
}

export function rail(floor, p, axis, length) {
  const cross = vec(axis.z, 0, -axis.x)
  const parts = []
  const yaw = axis.x ? Math.PI / 2 : 0
  for (const s of [-1, 1]) {
    const edge = p.clone().addScaledVector(cross, 0.65 * s)
    parts.push(
      box(edge, 0.19, 0.2, length, 'Copper', yaw),
      box(offset(edge, 0, 0.115, 0), 0.052, 0.035, length, 'Glowing', yaw),
    )
  }
  for (let i = -1; i <= 1; i++) {
    const mark = p.clone().addScaledVector(axis, i * (length / 2 - 0.85))
    parts.push(box(mark, 1.88, 0.18, 0.35, 'High_tech', yaw))
    for (let n = 0; n < i + 2; n++)
      parts.push(
        box(
          offset(mark, 0, 0.11, 0).addScaledVector(cross, (n - i / 2 - 0.5) * 0.24),
          0.12,
          0.05,
          0.22,
          'Glowing',
          yaw,
        ),
      )
  }
  return actor('track', floor, p, parts)
}

export function panel(floor, p, options) {
  const moving = options.lift || options.slide || options.shuttle
  const parts = [box(p, 2.1, 1.58, 0.075, 'Wall')]
  for (const s of [-1, 1]) {
    parts.push(
      box(offset(p, 0, s * 0.83, 0), 2.22, 0.105, 0.17, 'EmissivePart'),
      box(offset(p, s * 1.08, 0, 0), 0.09, 1.72, 0.17, 'Copper'),
    )
  }
  if (moving) {
    parts.push(
      cylinder(offset(p, 0, -1.06, 0), 0.32, 0.56, 'Copper'),
      cylinder(offset(p, 0, -1.37, 0), 1.85, 0.22, 'High_tech'),
      cylinder(offset(p, 0, -1.22, 0), 1.69, 0.06, 'Glowing'),
    )
    if (options.lift) {
      parts.push(
        cylinder(offset(p, 0, -1.63, 0), 2.85, 0.32, 'Copper'),
        cylinder(offset(p, 0, -1.44, 0), 2.81, 0.08, 'Glowing'),
      )
    }
  }
  return {
    ...actor(options.shuttle ? 'shuttle' : 'mirror', floor, p, parts),
    ...options,
    movable: !!(options.shuttle || options.slide),
    stepped: !!options.shuttle,
    rotatable: true,
    required: true,
  }
}

export function contact(floor, fork, side, spec, index) {
  const p = offset(fork, spec.bank * 6, 0, -side * railDistance(spec.slot))
  const parts = [lens(p, 0.64, 'EmissivePart')]
  for (const [x, r, d, label] of [
    [0.42, 2.45, 0.58, 'High_tech'],
    [0.11, 2.18, 0.15, 'Copper'],
    [0, 1.95, 0.1, 'RGB' + spec.color],
    [-0.08, 1.48, 0.13, 'High_tech'],
  ]) {
    const m = new Matrix4()
      .makeRotationZ(Math.PI / 2)
      .scale(vec(r, d / 2, r))
      .setPosition(offset(p, spec.bank * x, 0, 0))
    parts.push(['cylinder', pack(m), label])
  }
  for (let i = 0; i <= index; i++)
    parts.push(
      box(offset(p, 0, 1.47, (i - index / 2) * 0.34), 0.22, 0.46, 0.17, 'RGB' + spec.color),
    )
  return { ...actor('contact', floor, p, parts), spec, index }
}

export function workshopParts(deck, fork, pieces, actors) {
  const { floor, side, workshop } = deck
  actors.push(
    prism(floor, fork),
    rail(floor, offset(fork, 0, -1.67, -side * 12), vec(0, 0, -side), 13.7),
    panel(floor, offset(fork, 0, 0, -side * railDistance(workshop.slot)), { shuttle: true }),
    ...workshop.contacts.map((spec, i) => contact(floor, fork, side, spec, i)),
  )
  const join = offset(fork, 2.35, 0, 0)
  actors.push(
    actor('combiner', floor, join, [
      lens(join, 0.65, 'EmissivePart'),
      box(join, 0.79, 0.79, 0.79, 'Glass', Math.PI / 4),
      cylinder(offset(join, 0, -1, 0), 0.14, 1.34, 'Copper'),
    ]),
  )
  for (const s of [-1, 1]) {
    pieces.push(
      box(offset(fork, 5.58, 1, s * 1.62), 0.1, 1.45, 0.12, 'RGB' + workshop.contacts.at(-1).color),
    )
  }
  // Separate the lateral workshop from the far side of the shutter.
  pieces.push(box(offset(fork, 6, 1.2, -side * 3), 6, 6, 0.22, 'Wall'))
  for (const spec of workshop.contacts) {
    const plinth = offset(fork, spec.bank * 6, -1.54, -side * railDistance(spec.slot))
    pieces.push(
      cylinder(plinth, 1.88, 0.46, 'High_tech'),
      cylinder(offset(plinth, 0, 0.31, 0), 0.28, 0.8, 'Copper'),
    )
  }
}
