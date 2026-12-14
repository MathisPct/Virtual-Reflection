import * as T from 'three'
import { buildRoom, position, forward, matrix, up, vec } from './space.js'
import { createOptics } from './optics.js'
import { cell } from './chambers.js'
import { chamberOptics } from './chamber-optics.js'
import { decorate } from './effects.js'

const { clamp, degToRad, lerp, smootherstep } = T.MathUtils
const raw = (m) => position(m).addScaledVector(up, 1.9)
const point = new T.Vector3(),
  localCast = new T.Raycaster()
const facing = (direction) =>
  new T.Euler().setFromRotationMatrix(new T.Matrix4().lookAt(vec(), direction, up), 'YXZ')

// Use the opaque shell for sight lines. Thin decorative trim and glass should
// not steal taps, and this avoids testing hundreds of thousands of triangles.
function blockers(level, models) {
  const blocks = []
  // The diagonal corner pillars leave an opening into the emitter corridor.
  // Share one local-space mesh test across all instances after the box test.
  const solid = new T.MeshBasicMaterial({ side: T.DoubleSide })
  const pillar = models.Pilier_Corner.map(({ geo }) => new T.Mesh(geo, solid))
  for (const [name, m] of level.pieces) {
    if (!['Wall_Tech', 'box', 'Floor_Tile', 'Ceil_tech', 'Pilier_Corner'].includes(name)) continue
    const geo = models[name][0].geo
    if (!geo.boundingBox) geo.computeBoundingBox()
    blocks.push({
      inverse: matrix(m).invert(),
      box: geo.boundingBox,
      detail: name === 'Pilier_Corner' ? pillar : null,
    })
  }
  return blocks
}
function lineBlocked(blocks, from, to, sight = false) {
  const localRay = localCast.ray
  for (const { inverse, box, detail, gate } of blocks) {
    if (gate && gate.open && gate.opening === 1) continue
    localRay.origin.copy(from).applyMatrix4(inverse)
    localRay.direction.copy(to).applyMatrix4(inverse).sub(localRay.origin)
    const d = localRay.direction.length()
    localRay.direction.normalize()
    localCast.far = d * 0.982
    if (!localRay.intersectBox(box, point) || point.distanceTo(localRay.origin) >= localCast.far)
      continue
    if (!sight || !detail || localCast.intersectObjects(detail, false).length) return true
  }
  return false
}

// Fit one smooth parabola before takeoff. Sampling the horizontal route
// every 10 cm keeps the arc independent of frame rate, in either direction.
function galleryRise({ tiles, lintel }, from, to, distance) {
  let rise = 0.06 * distance
  const steps = Math.ceil(distance / 0.1)
  for (let i = 1; i < steps; i++) {
    const t = i / steps
    const x = lerp(from.x, to.x, t),
      z = lerp(from.z, to.z, t)
    const tile = tiles.find((p) => Math.abs(x - p.x) <= cell / 2 && Math.abs(z - p.z) <= cell / 2)
    // A long return via the pause menu can cross empty space outside the map.
    if (!tile) return null
    const underGate =
      Math.abs(x - lintel.x) <= lintel.depth / 2 + 0.2 && Math.abs(z - lintel.z) <= lintel.width / 2
    // Leave room for the projecting cornice at a change of ceiling height.
    const limit = underGate ? lintel.bottom - 0.2 : tile.top - 0.5
    // y(t) = straight line + 4t(1-t) * rise. A low opening can require a dip.
    rise = Math.min(rise, (limit - lerp(from.y, to.y, t)) / (4 * t * (1 - t)))
  }
  return rise
}

export function attachRoom(level, number, models, palette, options) {
  const room = buildRoom(level, models, palette)
  const { scene, camera, actors, shared } = room
  const physics = level.plan
    ? chamberOptics(level.plan, actors)
    : createOptics(level, models, actors)
  decorate(room, physics, palette)
  const anchors = actors.filter((a) => ['camera', 'spawn', 'cabin'].includes(a.type))
  const spawn = anchors.find((a) => a.type === 'spawn'),
    exit = actors.find((a) => a.type === 'exit')
  const controls = actors.filter((a) => a.rotatable || a.movable)
  const blocks = blockers(level, models)
  for (const gate of physics.shutters || []) {
    blocks.push({
      gate,
      inverse: new T.Matrix4(),
      box: new T.Box3().setFromCenterAndSize(gate.center, vec(0.5, 4, 6)),
    })
  }
  const targets = [...controls, ...anchors, exit]
  const history = []
  let current = spawn,
    selected = null,
    flight = null,
    elapsed = 0,
    idle = 0,
    dip = 0
  let base = raw(spawn.matrix)
  const raycaster = new T.Raycaster()
  const num = { mirror: 0, camera: 0, prism: 0, shuttle: 0 }
  for (const a of targets) {
    a.id = a.type in num ? ++num[a.type] : 0
    if (a.center) a.center = a.center.clone()
    else if (a.type === 'camera') {
      const model = matrix(a.pieces.find((p) => p[0] === 'security_cam')[1])
      a.center = vec(0, 5.25, 0).applyMatrix4(model)
    } else if (a.type === 'exit')
      a.center = position(a.dest).lerp(position(a.pieces.find((p) => p[0] === 'Door')[1]), 0.6)
    else if (a.type === 'tower') a.center = position(a.laser)
    else if (a.type === 'mirror') a.center = a.rotor.getWorldPosition(vec())
    else a.center = position(a.dest || a.matrix).addScaledVector(up, 0.38)
    a.destination = raw(a.dest || a.matrix)
    a.facing = facing(forward(a.dest || a.matrix))
    a.initial = a.root.position.clone()
    a.initialAngle = a.rotor.rotation.y
    a.bounds = new T.Box3()
    if (level.plan && a.type === 'rack') a.bounds.setFromObject(a.root)
    else if (level.plan && controls.includes(a))
      a.bounds.setFromCenterAndSize(a.center, vec(2.2, 1.9, 2.2))
    else if (controls.includes(a)) a.bounds.setFromObject(a.root)
    else a.bounds.setFromCenterAndSize(a.center, vec(1.25, 1.65, 1.25))
  }
  // Keep the Unity positions. Where an anchor would frame an empty wall,
  // point at a visible control or at the next camera, especially in portrait.
  const sightlines = {
    1: { 1: 'camera4', 3: 'tower0', 4: 'mirror1' },
    2: { 1: 'mirror4', 2: 'mirror1', 4: 'mirror3', 5: 'mirror2', 6: 'mirror4' },
    3: {
      1: 'camera6',
      2: ['mirror1', 'mirror2'],
      3: 'camera7',
      4: 'camera2',
      5: 'camera1',
      6: 'mirror3',
    },
  }
  for (const a of anchors) {
    const focus = sightlines[number]?.[a.id]
    if (!focus) continue
    // Bisect the two sight lines at camera 02 so both mirrors fit on a phone.
    const direction = vec()
    for (const id of Array.isArray(focus) ? focus : [focus]) {
      const b = targets.find((x) => x.type + x.id === id)
      if (b) direction.add(b.center.clone().sub(a.destination).normalize())
    }
    if (direction.lengthSq()) a.facing = facing(direction)
    if (number === 3) a.facing.x = clamp(a.facing.x, -degToRad(10), degToRad(10))
  }
  // Frame one device when a narrow screen cannot show both.
  if (level.plan && options.portrait) {
    for (const [i, { tx, ty, tz, portraitTx, portraitTz }] of level.plan.cameras.entries()) {
      if (portraitTx === undefined && portraitTz === undefined) continue
      anchors[i].facing = facing(
        vec(portraitTx ?? tx, ty, portraitTz ?? tz).sub(anchors[i].destination),
      )
    }
  }
  if (number === 1 && options.portrait) {
    const target = anchors.find((a) => a.type === 'camera' && a.id === 1)
    spawn.facing = facing(target.center.clone().sub(spawn.destination))
  }
  camera.rotation.copy(spawn.facing)
  let yaw = spawn.facing.y,
    pitch = spawn.facing.x
  if (level.plan) spawn.root.visible = false
  function select(a) {
    if (selected === a || a?.disabled) return
    const previous = selected
    if (selected?.focus) selected.focus.visible = false
    selected = a
    if (a) a.focus.visible = true
    options.selection(a, previous)
  }
  const exitReady = () =>
    room.result.unlocked && (!level.plan || (camera.position.x < 18 && camera.position.z > -3))
  function teleport(a, remember = true) {
    if (flight || a === current || !a || (a === exit && !exitReady())) return
    if (remember) history.push(current)
    select(null)
    const start = camera.position.clone(),
      distance = start.distanceTo(a.destination)
    // Interpolate the shortest turn around world up, independently of pitch.
    // Slerping between tilted views can bank the horizon during a half-turn.
    const delta = a.facing.y - camera.rotation.y
    const turn = Math.atan2(Math.sin(delta), Math.cos(delta))
    // Close, opposing cameras (05 to 01) need time for the half-turn.
    const turnTime = Math.abs(turn) / degToRad(120)
    flight = {
      start,
      yaw: camera.rotation.y,
      pitch: camera.rotation.x,
      turn,
      duration: clamp(Math.max(distance / 14, turnTime), 0.7, 1.6),
      t: 0,
      rise:
        level.plan && a !== exit
          ? galleryRise(level.plan, start, a.destination, distance)
          : 0.06 * distance,
    }
    shared.departure.value.copy(start)
    if (level.plan) {
      current.root.visible = true
      a.root.visible = !anchors.includes(a)
    }
    current = a
    options.transit(a)
  }
  function clicked(a) {
    if (flight) return
    // A marker may still be in the DOM for a frame after turning away.
    if (level.plan && a && !project(a)) return
    if (anchors.includes(a) || a === exit) teleport(a)
    else select(a === selected ? null : a)
  }
  const screenPosition = vec()
  function project(a) {
    if (flight || a.disabled || a === current || (level.plan && a === exit && !exitReady()))
      return null
    const p = screenPosition.copy(a.center).project(camera)
    if (p.z < 0 || p.z > 1 || Math.abs(p.x) > 0.98 || Math.abs(p.y) > 0.96) return null
    if (lineBlocked(blocks, camera.position, a.center, true)) return null
    const x = (0.5 + p.x * 0.5) * innerWidth
    const y = (0.5 - p.y * 0.5) * innerHeight
    // A nearer camera or mirror can hide a target even in an open corridor.
    if (level.plan && pick(x, y) !== a) return null
    return { x, y }
  }
  function pick(x, y) {
    raycaster.setFromCamera({ x: (x / innerWidth) * 2 - 1, y: 1 - (y / innerHeight) * 2 }, camera)
    let target = null,
      nearest = Infinity
    for (const a of targets) {
      if (a.disabled || a === current || (a === exit && !exitReady())) continue
      const hit = raycaster.ray.intersectBox(a.bounds, point)
      if (!hit) continue
      const distance = point.distanceTo(camera.position)
      if (distance < nearest && !lineBlocked(blocks, camera.position, point.clone(), true)) {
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
    if (a.slide && (dx || dz)) {
      // Follow the arrow that points the same way as the rail on screen.
      const f = camera.getWorldDirection(vec())
      f.y = 0
      f.normalize()
      const right = vec().crossVectors(f, up)
      const along = dx * a.axis.dot(right) + dz * a.axis.dot(f)
      physics.step(a, Math.abs(along) > 0.2 ? Math.sign(along) : Math.sign(dx || dz))
      const previous = room.result
      options.update(room.refresh(), previous)
      if (!angle) return
    }
    let changed = false
    if (angle && a.rotatable) {
      a.rotor.rotation.y -= degToRad(angle)
      changed = true
    }
    if (a.movable && !a.slide && (dx || dz)) {
      const f = camera.getWorldDirection(vec())
      f.y = 0
      f.normalize()
      const delta = vec().crossVectors(f, up).multiplyScalar(dx).addScaledVector(f, dz)
      const next = a.center.clone().add(delta)
      const valid =
        !controls.some(
          (b) => a !== b && Math.hypot(next.x - b.center.x, next.z - b.center.z) < 1.36,
        ) &&
        next.distanceTo(physics.target) > 0.95 &&
        !lineBlocked(
          blocks,
          a.center,
          next.clone().addScaledVector(delta.clone().normalize(), 0.65),
        ) &&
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
    if (!level.plan) a.bounds.setFromObject(a.root)
    const previous = room.result
    options.update(room.refresh(), previous)
  }
  function tick(dt, tension = 0.15, elapsedSeconds = dt) {
    elapsed += dt
    idle += dt
    shared.time.value = elapsed
    if (physics.tick?.(elapsedSeconds)) {
      const previous = room.result
      options.update(room.refresh(), previous)
    }
    room.tickDoor(dt)
    if (flight) {
      const f = flight
      const instant = options.calm() || f.rise === null
      f.t = instant ? f.duration : Math.min(f.duration, f.t + dt)
      const t = instant ? 1 : smootherstep(f.t / f.duration, 0, 1)
      camera.position.copy(f.start).lerp(current.destination, t)
      if (!instant) camera.position.y += 4 * f.rise * t * (1 - t)
      camera.rotation.set(lerp(f.pitch, current.facing.x, t), f.yaw + f.turn * t, 0)
      shared.transit.value = Math.sin((Math.PI * f.t) / f.duration)
      if (f.t === f.duration) {
        shared.transit.value = 0
        flight = null
        base = current.destination.clone()
        yaw = current.facing.y
        pitch = current.facing.x
        idle = 0
        dip = instant ? 0 : 0.045
        if (current === exit) options.next()
      }
    } else {
      const motion = options.calm() ? 0 : smootherstep(idle, 0.55, 2)
      const breath = Math.sin(elapsed * (1.55 + tension)) * 0.011 * motion
      dip *= Math.exp(-5 * dt)
      camera.position.copy(base)
      camera.position.y += breath - dip
      camera.rotation.set(pitch + breath * 0.15, yaw + Math.sin(elapsed * 0.59) * 0.002 * motion, 0)
    }
    camera.fov = Math.min(88, 63 + Math.max(0, 1 - camera.aspect) * 38) + shared.transit.value * 18
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
  }
  Object.defineProperties(room, {
    active: { get: () => current },
    hasPrevious: { get: () => history.length > 0 },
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
    exitReady,
    previous() {
      if (!flight) teleport(history.pop() || spawn, false)
    },
  })
}
