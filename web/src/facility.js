import { Box3, Matrix4 } from 'three'
import { vec, up } from './space.js'
import { pack, box, cylinder } from './chamber-parts.js'

export const look = (p, target) => pack(new Matrix4().lookAt(p, target, up).setPosition(p))

// FBX pivots are in model space. Keep the submeshes of a fixture together.
export function fittings(models) {
  const bounds = new Map()
  return function fit(name, p, w, h, d, yaw = 0, flat = false) {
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
}

export function securityCamera(fit, type, eye, target, ceiling) {
  const m = look(eye, target)
  m[7] -= 1.9
  const arm = ceiling - eye.y - 0.55
  const mount = eye.clone().addScaledVector(up, 0.55 + arm / 2)
  return {
    type,
    matrix: m,
    center: eye,
    pieces: [
      fit('security_cam', eye, 1.15, 1.36, 1.15, Math.atan2(eye.x - target.x, eye.z - target.z)),
      cylinder(mount, 0.13, arm, 'High_tech'),
      cylinder(eye.clone().addScaledVector(up, 0.51), 0.88, 0.065, 'Glowing'),
    ],
  }
}

// The original kit uses 2m panels with a copper conduit and recessed light
// along the skirting and cornice. Local +z faces into the room.
export function architecture(fit, pieces, lights) {
  function lamp(p, target, warm = false) {
    lights.push([
      look(p, target),
      warm ? [1, 0.31, 0.06] : [0.618, 1, 0.977],
      warm ? 16 : 2.4,
      warm ? 9 : 4,
      0,
      148,
      22,
    ])
  }
  function wall(x, z, dx, dz, bottom, top, width = 6) {
    const yaw = Math.atan2(-dx, -dz)
    const edge = (u, h, inset) => vec(x + u * dz - dx * inset, h, z - u * dx - dz * inset)
    const tiers = Math.max(1, Math.round((top - bottom) / 4.2))
    const height = (top - bottom) / tiers
    if (width === 1) {
      pieces.push(box(edge(0, (bottom + top) / 2, 0), 1, top - bottom, 0.25, 'Wall', yaw))
      return
    }
    for (let i = 1 - width / 2; i < width / 2; i += 2) {
      for (let j = 0; j < tiers; j++) {
        pieces.push(
          fit(
            'Wall_Tech',
            edge(i, bottom + height * (j + 0.5), -0.1),
            2.005,
            height + 0.02,
            0.27,
            yaw,
            true,
          ),
        )
      }
      pieces.push(
        fit('Floor_Corner', edge(i, bottom + 0.32, 0.37), 1.99, 0.74, 0.72, yaw, true),
        fit('Ceil_Corner', edge(i, top - 0.4, 0.44), 1.99, 0.91, 0.86, yaw, true),
      )
      pieces.push(
        box(edge(i, bottom + 0.21, 0.738), 1.81, 0.046, 0.039, 'Glowing', yaw),
        box(edge(i, top - 0.31, 0.879), 1.85, 0.052, 0.044, 'Glowing', yaw),
      )
      lamp(edge(i, top - 0.78, 0.97), edge(i, top - 3.1, 2.1))
    }
  }
  function rib(x, z, dx, dz, bottom, top) {
    pieces.push(
      fit(
        'Pilier_Corner',
        vec(x, (bottom + top) / 2, z),
        0.66,
        top - bottom,
        0.87,
        Math.atan2(-dx, -dz),
        true,
      ),
    )
  }
  function tile(x, z, base, top, axis = 0) {
    const floor = (y, w, d, yaw = 0) =>
      fit('Floor_Tile', vec(x, y - 0.13, z), w, 0.26, d, yaw, true)
    pieces.push(floor(base, 6, 6), fit('Ceil_tech', vec(x, top + 0.13, z), 6, 0.26, 6, 0, true))
    lamp(vec(x, top - 1.1, z), vec(x, top - 3, z))
    if (!axis) return
    const yaw = axis === 1 ? 0 : Math.PI / 2
    pieces.push(floor(0, 6, 2.65, yaw))
    for (const s of [-1, 1]) {
      const at = (u, h, v) => (axis === 1 ? vec(x + u, h, z + s * v) : vec(x + s * v, h, z + u))
      pieces.push(
        box(at(0, -0.24, 1.3), 6, 0.4, 0.18, 'High_tech', yaw),
        box(at(0, -0.21, 1.405), 5.86, 0.047, 0.05, 'Glowing', yaw),
        box(at(0, 0.82, 1.32), 6, 0.075, 0.075, 'Copper', yaw),
      )
      for (const u of [-2.88, 0, 2.88])
        pieces.push(box(at(u, 0.4, 1.32), 0.072, 0.8, 0.072, 'High_tech'))
    }
  }
  return { wall, rib, tile, lamp }
}
