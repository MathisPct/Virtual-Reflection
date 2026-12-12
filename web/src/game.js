import * as T from 'three'
import { buildRoom, position, forward, matrix, up, vec } from './space.js'
import { createOptics } from './optics.js'
import { decorate } from './effects.js'

const { clamp, degToRad, smootherstep } = T.MathUtils
const raw = (m) => position(m).addScaledVector(up, 1.9)
const point = new T.Vector3(),
  localRay = new T.Ray()
const facing = (m) =>
  new T.Quaternion().setFromRotationMatrix(new T.Matrix4().lookAt(vec(), forward(m), up))

// Use the opaque shell for sight lines. Thin decorative trim and glass should
// not steal taps, and this avoids testing hundreds of thousands of triangles.
function blockers(level, models) {
  const blocks = []
  for (const [name, m] of level.pieces) {
    if (!['Wall_Tech', 'box', 'Floor_Tile', 'Ceil_tech', 'Pilier_Corner'].includes(name)) continue
    const geo = models[name][0].geo
    if (!geo.boundingBox) geo.computeBoundingBox()
    blocks.push({ inverse: matrix(m).invert(), box: geo.boundingBox })
  }
  return blocks
}
function lineBlocked(blocks, from, to) {
  for (const { inverse, box } of blocks) {
    localRay.origin.copy(from).applyMatrix4(inverse)
    localRay.direction.copy(to).applyMatrix4(inverse).sub(localRay.origin)
    const d = localRay.direction.length()
    localRay.direction.normalize()
    if (localRay.intersectBox(box, point) && point.distanceTo(localRay.origin) < d * 0.982) return true
  }
  return false
}
export function attachRoom(level, number, models, palette, options) {
  const room = buildRoom(level, models, palette)
  const { scene, camera, actors, shared } = room
  const physics = createOptics(level, models, actors)
  const { mirrors } = physics
  // The saved third scene otherwise sends the beam straight to the exit.
  if (number === 3) mirrors[0].rotor.rotation.y = degToRad(6)
  decorate(room, physics, palette)
  const anchors = actors.filter((a) => ['camera', 'spawn', 'cabin'].includes(a.type))
  const spawn = anchors.find((a) => a.type === 'spawn'),
    exit = actors.find((a) => a.type === 'exit')
  const controls = actors.filter((a) => a.rotatable || a.movable)
  const blocks = blockers(level, models)
  const targets = [...controls, ...anchors, exit]
  const history = []
  let current = spawn,
    selected = null,
    flight = null,
    yaw = 0,
    pitch = 0,
    elapsed = 0,
    idle = 0,
    dip = 0,
    nextGlitch = 5,
    blackout = 0
  let base = raw(spawn.matrix)
  const raycaster = new T.Raycaster()
  const num = { mirror: 0, camera: 0 }
  const look = new T.Euler(0, 0, 0, 'YXZ')
  for (const a of targets) {
    a.id = a.type in num ? ++num[a.type] : 0
    if (a.type === 'camera') {
      const model = matrix(a.pieces.find((p) => p[0] === 'security_cam')[1])
      a.center = vec(0, 5.25, 0).applyMatrix4(model)
    } else if (a.type === 'exit')
      a.center = position(a.dest).lerp(position(a.pieces.find((p) => p[0] === 'Door')[1]), 0.6)
    else if (a.type === 'tower') a.center = position(a.laser)
    else if (a.type === 'mirror') a.center = a.rotor.getWorldPosition(vec())
    else a.center = position(a.dest || a.matrix).addScaledVector(up, 0.38)
    a.destination = raw(a.dest || a.matrix)
    a.facing = facing(a.dest || a.matrix)
    a.initial = a.root.position.clone()
    a.initialAngle = a.rotor.rotation.y
    a.bounds = new T.Box3()
    if (controls.includes(a)) a.bounds.setFromObject(a.root)
    else a.bounds.setFromCenterAndSize(a.center, vec(1.25, 1.65, 1.25))
  }
  // Keep the Unity positions. Where an anchor would frame an empty wall,
  // point at a visible control or at the next camera, especially in portrait.
  const sightlines = {
    1: { 1: 'camera4', 3: 'tower0', 4: 'mirror1' },
    2: { 1: 'mirror4', 2: 'mirror1', 4: 'mirror3', 5: 'mirror2', 6: 'mirror4' },
    3: { 2: 'mirror1', 3: 'camera7', 4: 'mirror1', 6: 'mirror3', 8: 'mirror1' },
  }
  for (const a of anchors) {
    const focus = sightlines[number][a.id]
    const b = targets.find((x) => x.type + x.id === focus)
    if (b) a.facing.setFromRotationMatrix(new T.Matrix4().lookAt(a.destination, b.center, up))
  }
  if (number === 1 && options.portrait) {
    const target = anchors.find((a) => a.type === 'camera' && a.id === 1)
    spawn.facing.setFromRotationMatrix(new T.Matrix4().lookAt(spawn.destination, target.center, up))
  }
  function select(a) {
    if (selected?.focus) selected.focus.visible = false
    selected = a
    if (a) a.focus.visible = true
    options.selection(a)
  }
  function teleport(a, remember = true) {
    if (flight || a === current || !a || (a === exit && !room.result.unlocked)) return
    if (remember) history.push(current)
    select(null)
    const start = camera.position.clone(),
      distance = start.distanceTo(a.destination)
    flight = {
      start,
      orientation: camera.quaternion.clone(),
      duration: clamp(distance / 14, 0.7, 1.6),
      t: 0,
      height: 0.12 * distance,
    }
    shared.departure.value.copy(start)
    current = a
    options.transit(a)
  }
  function clicked(a) {
    if (flight) return
    if (anchors.includes(a) || a === exit) teleport(a)
    else select(a === selected ? null : a)
  }
  const screenPosition = vec()
  function project(a) {
    if (flight || a === current) return null
    const p = screenPosition.copy(a.center).project(camera)
    if (p.z < 0 || p.z > 1 || Math.abs(p.x) > 0.98 || Math.abs(p.y) > 0.96) return null
    if (lineBlocked(blocks, camera.position, a.center)) return null
    return { x: (0.5 + p.x * 0.5) * innerWidth, y: (0.5 - p.y * 0.5) * innerHeight }
  }
  function pick(x, y) {
    raycaster.setFromCamera({ x: (x / innerWidth) * 2 - 1, y: 1 - (y / innerHeight) * 2 }, camera)
    let target = null,
      nearest = Infinity
    for (const a of targets) {
      if (a === current || (a === exit && !room.result.unlocked)) continue
      const hit = raycaster.ray.intersectBox(a.bounds, point)
      if (!hit) continue
      const distance = point.distanceTo(camera.position)
      if (distance < nearest && !lineBlocked(blocks, camera.position, point.clone())) {
        nearest = distance
        target = a
      }
    }
    return target
  }
  function rotateView(dx, dy) {
    if (flight) return
    yaw -= dx
    pitch = clamp(pitch - dy, -1.48, 1.48)
    idle = 0
  }
  function change(dx, dz, angle) {
    if (!selected || flight) return
    const a = selected
    let changed = false
    if (angle && a.rotatable) {
      a.rotor.rotation.y -= degToRad(angle)
      changed = true
    }
    if (a.movable && (dx || dz)) {
      const f = camera.getWorldDirection(vec())
      f.y = 0
      f.normalize()
      const delta = vec().crossVectors(f, up).multiplyScalar(dx).addScaledVector(f, dz)
      const next = a.center.clone().add(delta)
      const valid =
        !controls.some((b) => a !== b && Math.hypot(next.x - b.center.x, next.z - b.center.z) < 1.36) &&
        next.distanceTo(physics.target) > 0.95 &&
        !lineBlocked(blocks, a.center, next.clone().addScaledVector(delta.clone().normalize(), 0.65)) &&
        blocks.some(({ box, inverse }) =>
          box.containsPoint(next.clone().setY(0.05).applyMatrix4(inverse)),
        )
      if (valid) {
        a.root.position.add(delta)
        a.center.copy(next)
        changed = true
      }
    }
    if (!changed) return
    a.bounds.setFromObject(a.root)
    const previous = room.result
    options.update(room.refresh(), previous)
  }
  function tick(dt) {
    elapsed += dt
    idle += dt
    shared.time.value = elapsed
    room.tickDoor(dt)
    const tension = room.result.lit.size / (mirrors.length + 1)
    if (flight) {
      const f = flight
      f.t = options.calm() ? f.duration : Math.min(f.duration, f.t + dt)
      const t = options.calm() ? 1 : smootherstep(f.t / f.duration, 0, 1)
      camera.position.copy(f.start).lerp(current.destination, t)
      camera.position.y += 2 * f.height * t * (1 - t)
      camera.quaternion.slerpQuaternions(f.orientation, current.facing, t)
      shared.transit.value = Math.sin((Math.PI * f.t) / f.duration)
      if (f.t === f.duration) {
        shared.transit.value = 0
        flight = null
        base = current.destination.clone()
        yaw = pitch = idle = 0
        dip = options.calm() ? 0 : 0.045
        if (current === exit) options.next()
      }
    } else {
      const motion = options.calm() ? 0 : smootherstep(idle, 0.55, 2)
      const breath = Math.sin(elapsed * (1.55 + tension)) * 0.011 * motion
      dip *= Math.exp(-5 * dt)
      camera.position.copy(base)
      camera.position.y += breath - dip
      look.set(pitch + breath * 0.15, yaw + Math.sin(elapsed * 0.59) * 0.002 * motion, 0)
      camera.quaternion.copy(current.facing).multiply(new T.Quaternion().setFromEuler(look))
    }
    if (!options.calm()) {
      nextGlitch -= dt
      if (nextGlitch <= 0) {
        nextGlitch = 3 + Math.random() * 9 - 2.7 * tension
        blackout = Math.random() < 0.25 * tension ? 0.32 : 0.12
        options.crackle()
      }
      blackout = Math.max(0, blackout - dt)
    }
    shared.power.value =
      blackout && !options.calm() ? (blackout > 0.14 ? 0.025 : 0.25 + 0.75 * Math.random()) : 1
    options.hum(dt, tension, shared.power.value)
    camera.fov = Math.min(88, 63 + Math.max(0, 1 - camera.aspect) * 38) + shared.transit.value * 18
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
  }
  Object.defineProperties(room, {
    active: { get: () => current },
    selected: { get: () => selected },
    travelling: { get: () => !!flight },
  })
  return Object.assign(room, {
    physics,
    anchors,
    spawn,
    exit,
    targets,
    controls,
    tick,
    rotateView,
    select,
    teleport,
    clicked,
    project,
    pick,
    change,
    previous() {
      teleport(history.pop() || spawn, false)
    },
  })
}
