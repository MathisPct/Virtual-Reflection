import { Matrix4 } from 'three'
import { vec, up } from './space.js'

// Factories emit descriptions: [mesh, 3×4 matrix, material label, fixed].
// buildRoom batches the room shell and creates one pivot per actor. Parts are
// authored facing +x. The rotor turns them by the actor angle; `fixed` parts
// stay on the root (pedestals, rails, plinths).
export const pack = (m) => m.transpose().toArray().slice(0, 12)
export const pose = (p, scale = vec(1, 1, 1), yaw = 0) =>
  pack(new Matrix4().makeRotationY(yaw).scale(scale).setPosition(p))
export const box = (p, w, h, d, label, yaw) => ['box', pose(p, vec(w, h, d), yaw), label]
export const cylinder = (p, diameter, height, label) => [
  'cylinder',
  pose(p, vec(diameter, height / 2, diameter)),
  label,
]
// A cylinder lying along the local x axis, turned by yaw.
const barrel = (p, diameter, length, label, yaw = 0) => [
  'cylinder',
  pack(
    new Matrix4()
      .makeRotationY(yaw)
      .multiply(new Matrix4().makeRotationZ(Math.PI / 2))
      .scale(vec(diameter, length / 2, diameter))
      .setPosition(p),
  ),
  label,
]
const at = (p, x, y, z) => p.clone().add(vec(x, y, z))
const sphere = (p, size, label) => ['sphere', pose(p, vec(size, size, size)), label]
const fixed = (list) => list.map((piece) => [...piece.slice(0, 3), true])
const actor = (type, center, pieces, extra = {}) => ({
  type,
  center,
  pieces,
  matrix: pose(center),
  ...extra,
})

// The socket mesh lies on its back in the export.
export function socket(fit, p) {
  const floor = p.clone().setY(p.y - 1.8)
  return [
    fit('Socle_miroir', at(floor, 0, 0.23, 0), 1.85, 0.46, 1.85, 0, true),
    cylinder(at(floor, 0, 0.69, 0), 0.27, 1, 'Copper'),
  ]
}

export function emitter(item, p, color) {
  const parts = [
    box(p, 1.25, 0.86, 0.86, 'High_tech'),
    box(at(p, -0.1, 0, 0), 0.5, 0.92, 0.92, 'Copper'),
    box(at(p, 0.2, 0.47, 0), 0.7, 0.05, 0.6, 'RGB' + color),
    barrel(at(p, 0.78, 0, 0), 0.32, 0.36, 'Copper'),
    barrel(at(p, 0.97, 0, 0), 0.22, 0.06, 'RGB' + color),
    box(at(p, -0.25, -0.62, 0), 0.5, 0.42, 0.5, 'High_tech'),
  ]
  if (item.turn) parts.push(cylinder(at(p, 0, -0.9, 0), 1.5, 0.08, 'Glowing'))
  return actor(
    'emitter',
    p,
    [
      ...parts,
      ...fixed([
        cylinder(at(p, 0, -1.29, 0), 0.48, 1, 'Copper'),
        cylinder(at(p, 0, -1.7, 0), 1.53, 0.2, 'High_tech'),
      ]),
    ],
    {
      angle: item.angle,
      rotatable: !!item.turn,
      movable: false,
      required: false,
    },
  )
}

// Mirrors and splitters share the frame. A splitter has a glass leaf.
export function panel(item, p, track) {
  const glass = item.kind === 'splitter'
  const parts = glass ? [box(p, 2.04, 1.5, 0.05, 'Glass')] : [box(p, 2.1, 1.58, 0.18, 'Wall')]
  for (const s of [-1, 1]) {
    parts.push(
      box(at(p, 0, s * 0.83, 0), 2.14, 0.067, 0.21, 'High_tech'),
      box(at(p, s * 1.08, 0, 0), 0.055, 1.72, 0.21, 'Copper'),
    )
  }
  parts.push(
    cylinder(at(p, 0, 0.89, 0), 0.48, 0.085, 'High_tech'),
    sphere(at(p, 0, 1, 0), 0.39, 'EmissivePart'),
  )
  parts.push(cylinder(at(p, 0, -1.06, 0), 0.32, 0.56, 'Copper'))
  const base = track
    ? fixed([
        cylinder(at(p, 0, -1.37, 0), 1.85, 0.22, 'High_tech'),
        cylinder(at(p, 0, -1.22, 0), 1.69, 0.06, 'Glowing'),
        cylinder(at(p, 0, -1.18, 0), 1.61, 0.06, 'High_tech'),
      ])
    : []
  return actor(item.kind, p, [...parts, ...base], {
    angle: item.angle,
    rotatable: true,
    movable: !!item.rail,
    slide: !!item.rail,
    required: true,
  })
}

// A low rail with one glowing notch per stop.
export function track(p, axis, offsets) {
  const cross = vec(axis.z, 0, -axis.x)
  const yaw = Math.atan2(axis.x, axis.z)
  const low = Math.min(...offsets),
    high = Math.max(...offsets)
  const length = high - low + 2.2
  const middle = p.clone().addScaledVector(axis, (low + high) / 2)
  const parts = []
  for (const s of [-1, 1]) {
    const edge = middle.clone().addScaledVector(cross, 0.65 * s)
    parts.push(
      box(edge, 0.19, 0.2, length, 'Copper', yaw),
      box(at(edge, 0, 0.115, 0), 0.052, 0.035, length, 'Glowing', yaw),
    )
  }
  for (const offset of offsets) {
    const mark = p.clone().addScaledVector(axis, offset)
    parts.push(box(mark, 1.88, 0.16, 0.3, 'High_tech', yaw + Math.PI / 2))
  }
  return parts
}

// Transformer: a glass cube, an output nozzle and two input lamps.
export function fusion(item, p) {
  const yaw = (-item.out * Math.PI) / 180
  const d = vec(Math.cos(-yaw), 0, Math.sin(-yaw))
  const side = vec(-d.z, 0, d.x)
  const parts = [
    box(p, 1.18, 1.18, 1.18, 'Glass', yaw),
    sphere(p, 0.62, 'EmissivePart'),
    cylinder(at(p, 0, -1.15, 0), 0.34, 1.1, 'Copper'),
    cylinder(at(p, 0, -1.72, 0), 1.6, 0.18, 'High_tech'),
  ]
  for (const y of [-0.62, 0.62])
    for (const s of [-1, 1]) {
      parts.push(
        box(at(p, 0, y, 0).addScaledVector(side, s * 0.6), 1.26, 0.07, 0.07, 'Copper', yaw),
        box(at(p, 0, y, 0).addScaledVector(d, s * 0.6), 0.07, 0.07, 1.26, 'Copper', yaw),
      )
    }
  parts.push(
    barrel(p.clone().addScaledVector(d, 0.72), 0.36, 0.28, 'Copper', yaw),
    barrel(p.clone().addScaledVector(d, 0.87), 0.24, 0.04, 'EmissivePart', yaw),
  )
  // Two lamps above the cube show how many beams enter it.
  for (const i of [0, 1])
    parts.push(
      box(
        at(p, 0, 0.74, 0).addScaledVector(side, (i - 0.5) * 0.42),
        0.28,
        0.12,
        0.28,
        'Lamp' + i,
        yaw,
      ),
    )
  // An arrow on the floor points towards the output.
  const floor = p.clone().setY(p.y - 1.78)
  for (const s of [-1, 1])
    parts.push(
      box(
        floor
          .clone()
          .addScaledVector(d, 1.25)
          .addScaledVector(side, s * 0.18),
        0.55,
        0.03,
        0.08,
        'Glowing',
        yaw + (s * Math.PI) / 4,
      ),
    )
  return actor('fusion', p, parts)
}

// Prism: a crystal with one coloured bar above each output face.
export function prism(item, p) {
  const parts = [
    ['crystal', pose(p, vec(1.7, 0.7, 1.7)), 'Glass'],
    sphere(p, 0.42, 'EmissivePart'),
    cylinder(at(p, 0, -1.15, 0), 0.34, 1.1, 'Copper'),
    cylinder(at(p, 0, -1.72, 0), 1.6, 0.18, 'High_tech'),
  ]
  for (const s of [-1, 1]) parts.push(cylinder(at(p, 0, s * 0.74, 0), 1.6, 0.1, 'High_tech'))
  for (const [color, angle] of Object.entries(item.faces)) {
    const a = (angle * Math.PI) / 180
    const d = vec(Math.cos(a), 0, Math.sin(a))
    const yaw = -a
    parts.push(
      box(p.clone().addScaledVector(d, 0.7), 0.08, 1.4, 0.62, 'RGB' + color, yaw),
      box(at(p, 0, 0.86, 0).addScaledVector(d, 0.55), 0.5, 0.06, 0.2, 'RGB' + color, yaw),
    )
  }
  return actor('prism', p, parts)
}

// A carriage of tinted panes sliding along `axis`.
export function rack(item, p, axis) {
  const yaw = (-item.angle * Math.PI) / 180
  const parts = []
  item.panes.forEach((color, k) => {
    const c = p.clone().addScaledVector(axis, (k - (item.panes.length - 1) / 2) * 2.4)
    parts.push(
      box(c, 2.2, 1.6, 0.06, 'Tint' + color, yaw),
      box(at(c, 0, 0.87, 0), 2.32, 0.12, 0.16, 'RGB' + color, yaw),
      box(at(c, 0, -0.87, 0), 2.32, 0.12, 0.16, 'Copper', yaw),
      cylinder(at(c, 0, -1.25, 0), 0.22, 0.7, 'Copper'),
      cylinder(at(c, 0, -1.62, 0), 0.9, 0.12, 'High_tech'),
    )
  })
  parts.push(sphere(at(p, 0, 1.05, 0), 0.22, 'EmissivePart'))
  return actor('rack', p, parts, {
    rotatable: false,
    movable: true,
    slide: true,
    required: true,
  })
}

// A shutter slides into the floor once its latch has been lit.
export function shutter(from, to) {
  const center = from.clone().lerp(to, 0.5)
  const d = to.clone().sub(from)
  const yaw = Math.atan2(-d.z, d.x)
  const length = d.length()
  const p = center.clone().setY(1.45)
  return actor('shutter', p, [
    box(p, length, 2.9, 0.22, 'High_tech', yaw),
    box(at(p, 0, 1.3, 0), length + 0.05, 0.12, 0.26, 'Lamp0', yaw),
    box(at(p, 0, 0, 0), length + 0.05, 0.06, 0.26, 'Lamp0', yaw),
  ])
}
