import { Matrix4, Box3 } from 'three'
import { vec, up } from './space.js'
import { cell, rise, beamHeight, complexPlan, perimeter } from './complex.js'

const pack = (m) => m.transpose().toArray().slice(0, 12)
const pose = (p, scale, yaw = 0) =>
  pack(new Matrix4().makeRotationY(yaw).scale(scale).setPosition(p))
const look = (p, target) => pack(new Matrix4().lookAt(p, target, up).setPosition(p))
const box = (p, w, h, d, label, yaw) => ['box', pose(p, vec(w, h, d), yaw), label]
const cylinder = (p, diameter, height, label) => [
  'cylinder',
  pose(p, vec(diameter, height / 2, diameter)),
  label,
]

export function generateComplex(seed, models) {
  const plan = complexPlan(seed)
  const pieces = [],
    actors = [],
    lights = []
  const bounds = new Map()
  // Fit the existing Unity meshes to the modular sockets, including FBX
  // offsets. All submeshes in a fixture must receive the same transform.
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
  function view(type, eye, target, ceiling) {
    const m = look(eye, target)
    m[7] -= 1.9
    const arm = ceiling - eye.y - 0.55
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
  for (const deck of plan.decks) {
    const { floor, start, split, side, end, tiles } = deck
    const base = floor * rise
    const at = (x, h, z) => vec(x, base + h, z)
    const axis = (x, z = 0) => at(x * cell, beamHeight, z * cell)
    for (const t of tiles.values()) {
      const x = t.x * cell,
        z = t.z * cell
      const lift = floor ? start : end
      const shaft = t.z === 0 && (t.x === lift || t.x === lift - 1)
      const alongX = tiles.has(t.x + 1 + ',' + t.z) && tiles.has(t.x - 1 + ',' + t.z)
      const yaw = alongX ? 0 : Math.PI / 2
      if (!(floor && shaft)) {
        pieces.push(fit('Floor_Tile', at(x, t.platform ? -0.12 : -1.87, z), 6, 0.24, 6, 0, true))
        if (!t.platform) {
          pieces.push(fit('Floor_Tile', at(x, -0.12, z), 6, 0.24, 2.7, yaw, true))
          for (const sign of [-1, 1]) {
            const edge = (offset, h) =>
              at(x + (alongX ? offset : sign * 1.35), h, z + (alongX ? sign * 1.35 : offset))
            for (const i of [-2.9, 0, 2.9]) pieces.push(box(edge(i, 0.48), 0.09, 1, 0.09, 'Copper'))
            pieces.push(
              box(edge(0, 1), 6, 0.09, 0.09, 'Copper', yaw),
              box(edge(0, 0.15), 6, 0.035, 0.055, 'Glowing', yaw),
            )
          }
        }
      }
      if (floor && shaft) {
        // Leave the shaft open, with a landing on either side of the beam.
        for (const s of [-1, 1]) {
          pieces.push(
            fit('Floor_Tile', at(x, -0.12, z + 2.15 * s), 6, 0.24, 1.7, 0, true),
            box(at(x, -0.32, s * 1.33), 6, 0.28, 0.22, 'High_tech'),
            box(at(x, -0.33, s * 1.2), 5.5, 0.045, 0.05, 'Glowing'),
            box(at(x, 1, s * 1.36), 6, 0.09, 0.09, 'Copper'),
          )
          for (const i of [-2.9, 0, 2.9])
            pieces.push(box(at(x + i, 0.48, s * 1.36), 0.09, 1, 0.09, 'Copper'))
        }
      }
      if (floor || !shaft) {
        pieces.push(fit('Ceil_tech', at(x, 6.12, z), 6, 0.24, 6, 0, true))
        for (const s of [-1, 1]) {
          pieces.push(
            box(at(x + s * 1.9, 5.77, z), 0.36, 0.4, 5.95, 'High_tech'),
            box(at(x + s * 1.9, 5.55, z), 0.085, 0.06, 3.8, 'Glowing'),
          )
          lamp(at(x + s * 1.9, 4.35, z), at(x, 1, z))
        }
      }
      lamp(at(x, 3.15, z), at(x, 0, z))
    }
    for (const { x, z, dx, dz } of perimeter(deck)) {
      const yaw = Math.atan2(dx, dz)
      const edge = (i, h, inset) => at(x + i * dz - dx * inset, h, z - i * dx - dz * inset)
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
    function pedestal(x, z) {
      pieces.push(
        fit('Socle_miroir', at(x, 0.23, z), 1.85, 0.46, 1.85, 0, true),
        cylinder(at(x, 0.69, z), 0.27, 1, 'Copper'),
      )
    }
    const fork = axis(split)
    if (!floor) {
      const origin = axis(start)
      pedestal(origin.x, 0)
      pieces.push(
        box(origin, 1.35, 1.4, 1.3, 'High_tech'),
        box(origin.clone().add(vec(0.69, 0, 0)), 0.08, 0.38, 0.38, 'Glowing'),
      )
      view('spawn', at(origin.x - 1.95, 3.32, -side * 1.95), fork, base + 6)
    } else {
      view('camera', at(start * cell - 3.6, 3.45, 0.8), axis(start), base + 6)
    }
    // A diagonal pane in a copper frame distinguishes the fixed splitters.
    pedestal(fork.x, 0)
    const tilt = (-side * Math.PI) / 4
    pieces.push(box(fork, 2.05, 1.85, 0.055, 'Glass', tilt))
    for (const s of [-1, 1]) {
      pieces.push(
        box(at(fork.x, beamHeight + s * 0.92, 0), 2.2, 0.12, 0.16, 'Copper', tilt),
        box(at(fork.x, beamHeight + s * 0.83, 0), 2.1, 0.04, 0.08, 'Glowing', tilt),
        box(at(fork.x + 0.76 * s, beamHeight, 0.76 * s * side), 0.12, 1.94, 0.16, 'Copper', tilt),
      )
    }
    lamp(at(fork.x - 1.4, 4.6, -2 * side), fork, true)
    view('camera', at(fork.x - 1.8, 3.45, -side * 1.35), at(fork.x, 1.65, side * 2), base + 6)
    function door(x, type) {
      const p = at(x, 2, 0)
      for (const s of [-1, 1]) {
        pieces.push(
          box(at(x, 2.1, s * 2.45), 0.65, 4.2, 1.1, 'High_tech'),
          box(at(x - 0.35, 2.08, s * 1.98), 0.05, 3.95, 0.09, 'Glowing'),
        )
      }
      pieces.push(box(at(x, 5, 0), 0.78, 2, 6, 'High_tech'))
      actors.push({
        type,
        floor,
        matrix: pose(p, vec(1, 1, 1)),
        center: type === 'exit' ? at(x, 3.15, 0) : p,
        dest: look(at(x + 0.72, 0, 0), at(x + 2, 0, 0)),
        pieces: [fit('Door', p, 3.85, 4, 0.2, Math.PI / 2)],
      })
    }
    door((split + 1) * cell, 'gate')
    for (const m of deck.mirrors) {
      const p = axis(m.x, m.z)
      pedestal(p.x, p.z)
      const parts = [box(p, 2.1, 1.58, 0.075, 'Wall')]
      for (const s of [-1, 1]) {
        parts.push(
          box(p.clone().add(vec(0, s * 0.83, 0)), 2.22, 0.105, 0.17, 'EmissivePart'),
          box(p.clone().add(vec(s * 1.08, 0, 0)), 0.09, 1.72, 0.17, 'Copper'),
        )
      }
      actors.push({
        type: 'mirror',
        floor,
        center: p,
        angle: m.angle,
        matrix: pose(p, vec(1, 1, 1)),
        pieces: parts,
        movable: false,
        rotatable: true,
        required: true,
      })
      view('camera', at(m.eyeX, m.eyeY, m.eyeZ), p, base + 6)
    }
    function receiver(path) {
      const p = axis(...path.at(-1)),
        dir = p
          .clone()
          .sub(axis(...path.at(-2)))
          .normalize()
      const across = vec(-dir.z, 0, dir.x).multiplyScalar(0.82)
      pedestal(p.x, p.z)
      const sensor = new Matrix4()
        .makeBasis(up, dir, across.clone().normalize())
        .scale(vec(0.175, 0.175, 0.175))
        .setPosition(p)
      actors.push({
        type: 'receiver',
        floor,
        center: p,
        across,
        matrix: pose(p, vec(1, 1, 1)),
        sensor: pack(sensor),
        pieces: [
          fit(
            'receptor',
            p.clone().addScaledVector(dir, 0.72),
            1.44,
            2.18,
            2.18,
            -Math.atan2(dir.z, dir.x),
          ),
          ['sphere', pose(p, vec(0.52, 0.52, 0.52)), 'EmissivePart'],
        ],
      })
      lamp(at(p.x, 4.4, p.z).addScaledVector(dir, -2), p, true)
    }
    receiver(deck.route)
    if (floor) {
      receiver(deck.finish)
      door(end * cell + 2.35, 'exit')
    } else {
      // Two right-angle couplers connect the floors through the open well.
      pedestal(end * cell, 0)
      for (const h of [beamHeight, beamHeight + rise]) {
        const p = at(end * cell, h, 0)
        pieces.push(box(p, 1, 1, 1, 'Glass'), ['sphere', pose(p, vec(0.33, 0.33, 0.33)), 'Glowing'])
      }
      for (const s of [-1, 1])
        pieces.push(
          cylinder(at(end * cell, beamHeight + rise / 2, s * 0.6), 0.14, rise + 1, 'Copper'),
        )
      lamp(at(end * cell - 1.6, 6.7, 2.2), at(end * cell, 4.2, 0), true)
      // Opposite sides of the open slot keep the vertical sight line clear.
      pieces.push(box(at(end * cell - 8, 7.65, -1.2), 0.23, 0.16, 1.04, 'High_tech'))
      view('camera', at(end * cell - 8, 3.4, -0.8), at(end * cell, 5.5, 0), base + 7.65)
    }
  }
  return {
    plan,
    actors,
    pieces,
    lights,
    fog: { color: [1, 0.45773745, 0.13333334], mode: 3, density: 0.04 },
  }
}
