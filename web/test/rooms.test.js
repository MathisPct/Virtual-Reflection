import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { MeshBasicMaterial, Vector3, Vector4, Color, Texture, TextureLoader } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { forward, modelLibrary, vec } from '../src/space.js'
import { generateComplex } from '../src/complex-room.js'
import { nextSeed, workshop, primary, mix } from '../src/workshop.js'
import { complexPlan } from '../src/complex.js'
import { fixtureGrid } from '../src/lighting.js'
import { makeMaterials } from '../src/materials.js'
import { makeMenu } from '../src/menu.js'
import { attachRoom } from '../src/game.js'
import { cast, trace } from '../src/optics.js'

const data = (name) => readFileSync(new URL('../public/' + name, import.meta.url))
const glb = data('facility.glb')
const models = modelLibrary(
  (
    await new GLTFLoader().parseAsync(
      glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.length),
      '',
    )
  ).scene,
)
function makePalette() {
  const shader = () =>
    Object.assign(new MeshBasicMaterial(), { uniforms: { emission: { value: new Color() } } })
  const vectors = () => ({ value: Array.from({ length: 12 }, () => new Vector4()) })
  return {
    mats: { High_tech: shader(), Glowing: shader(), Wall: shader() },
    shader,
    lightRoom() {},
    shared: {
      departure: { value: new Vector3() },
      time: {},
      fog: {},
      power: {},
      transit: { value: 0 },
      lights: vectors(),
      colors: vectors(),
    },
  }
}
function build(i, calm = false, portrait = false, palette = makePalette()) {
  const level = JSON.parse(data('level' + i + '.json'))
  let exits = 0
  const room = attachRoom(level, i, models, palette, {
    portrait,
    selection() {},
    transit() {},
    calm: () => calm,
    update() {},
    next() {
      exits++
    },
  })
  room.exits = () => exits
  room.tick(0.01)
  assert.equal(room.result.unlocked, false)
  return room
}

test('Spotlight volume follows Unity forward, cone and range', () => {
  const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]
  const grid = fixtureGrid([[identity, [0.62, 1, 0.98], 2, 4, 0, 90, 25]])
  const { data, width, height, depth } = grid.map.image
  const voxel = (x, y, z) => {
    const [u, v, w] = vec(x, y, z)
      .sub(grid.origin)
      .divide(grid.scale)
      .multiply(vec(width, height, depth))
      .floor()
      .toArray()
    const offset = ((w * height + v) * width + u) * 4
    return data.slice(offset, offset + 4)
  }
  assert.ok(voxel(0, 0, -1)[3] > voxel(0, 0, -3)[3])
  assert.ok(voxel(0, 0, -1)[2] > 200)
  assert.equal(voxel(0, 0, 1)[3], 0)
  assert.equal(voxel(2, 0, -1)[3], 0)
  assert.equal(voxel(3, 0, -3)[3], 0)
})

test('Room changes replace the light grid, fog and laser impact lights', async (t) => {
  t.mock.method(TextureLoader.prototype, 'loadAsync', async () => new Texture())
  const palette = await makeMaterials()
  const { shared } = palette
  build(3, true, false, palette)
  const grid = shared.fixtures.value
  assert.ok(grid.isData3DTexture)
  assert.ok(grid.image.data.byteLength < 8 * 1024 * 1024)
  assert.ok(shared.haze.value.r > shared.haze.value.b)
  assert.equal(shared.fogSquared.value, true)
  let disposed = false
  grid.addEventListener('dispose', () => {
    disposed = true
  })
  const room = build(1, true, false, palette)
  assert.ok(disposed)
  assert.ok(shared.haze.value.b > shared.haze.value.r)
  assert.equal(shared.fogSquared.value, false)
  room.select(room.physics.tower)
  room.change(0, 0, 90)
  const active = () => shared.colors.value.slice(7).filter((v) => v.x > 0).length
  assert.equal(active(), 3)
  for (const [i, p] of room.result.points.slice(1).entries())
    assert.ok(
      vec()
        .copy(shared.lights.value[7 + i])
        .distanceTo(p) < 1e-6,
    )
  room.change(0, 0, -90)
  assert.equal(active(), 1)
  palette.lightRoom(JSON.parse(data('menu.json')), models)
  assert.equal(active(), 0)
  assert.equal(shared.fog.value, 0)
})

test('Mirror faces use the Unity wall finish in every room', async (t) => {
  t.mock.method(TextureLoader.prototype, 'loadAsync', async () => new Texture())
  const palette = await makeMaterials()
  for (const i of [1, 2, 3]) {
    const room = build(i, false, false, palette)
    for (const { prism } of room.physics.mirrors) {
      assert.equal(prism.material, palette.mats.Wall)
      assert.ok(!Object.values(prism.material.uniforms).some(({ value }) => value?.isCubeTexture))
    }
  }
})

test('A 45-degree mirror redirects the laser to the receiver and a wall stops it', () => {
  const mirror = { type: 'mirror' },
    receiver = { type: 'receiver' }
  const face = [vec(1, 0, -1), vec(3, 0, 1)]
  const target = [vec(1, 0, 3), vec(3, 0, 3), receiver]
  const ray = trace(vec(), vec(1, 0, 0), [[...face, mirror], target])
  assert.equal(ray.points.length, 3)
  assert.ok(ray.points[1].distanceTo(vec(2, 0, 0)) < 1e-6)
  assert.ok(ray.points[2].distanceTo(vec(2, 0, 3)) < 1e-6)
  assert.deepEqual([...ray.lit], [mirror, receiver])
  const blocked = trace(vec(), vec(1, 0, 0), [face, target])
  assert.equal(blocked.points.length, 2)
  assert.equal(blocked.lit.size, 0)
})

test('Closest obstruction, bounded range and two parallel reflectors', () => {
  const walls = [1, -1].map((x) => [vec(x, 0, -1), vec(x, 0, 1), { type: 'mirror' }])
  assert.equal(trace(vec(), vec(1, 0, 0), walls).points.length, 27)
  assert.equal(cast(vec(), vec(0, 0, 1), walls).point.z, 50)
  walls.push([vec(0.5, 0, -1), vec(0.5, 0, 1)])
  assert.equal(trace(vec(), vec(1, 0, 0), walls).points.at(-1).x, 0.5)
})
test('Room 1: aiming the emitter alone cannot open the door', () => {
  const r = build(1)
  r.select(r.physics.tower)
  // Sweep a full turn at the same resolution as a tap on the rotation controls.
  for (let step = 1; step <= 3600; step++) {
    r.change(0, 0, 0.1)
    assert.equal(r.result.unlocked, false, `Door opened at ${step / 10}°`)
  }
})
test('Room 1: gates, flight, history, unlock, movement and relock', () => {
  const r = build(1)
  r.teleport(r.exit)
  assert.equal(r.travelling, false)
  r.teleport(r.anchors[0])
  r.tick(0.25)
  assert.equal(r.travelling, true)
  r.tick(2)
  assert.equal(r.travelling, false)
  r.previous()
  r.tick(2)
  assert.equal(r.active.type, 'spawn')
  const { tower, mirrors, receiver } = r.physics
  const [last, first] = mirrors
  r.select(tower)
  r.change(0, 0, 90)
  assert.equal(r.result.unlocked, false)
  assert.deepEqual([...r.result.lit], [first, last])
  r.select(last)
  r.change(0, 0, -6)
  assert.equal(r.result.unlocked, true)
  assert.deepEqual([...r.result.lit], [first, last, receiver])
  r.tick(1.2)
  assert.ok(r.exit.door.matrix.elements[13] > r.exit.closed)
  r.select(tower)
  const before = tower.root.position.clone()
  r.change(0, 0.1, 0)
  assert.ok(tower.root.position.distanceTo(before) > 0.09)
  r.change(0, 0, 15)
  assert.equal(r.result.unlocked, false)
  r.tick(2)
  assert.equal(r.exit.door.matrix.elements[13], r.exit.closed)
})
test('Room 2: four reflections and two mandatory mirrors', () => {
  const r = build(2)
  assert.equal(r.physics.required.length, 3)
  const mirrors = r.physics.mirrors
  r.select(mirrors[3])
  for (let i = 0; i < 56; i++) r.change(0, 0.025, 0)
  assert.ok(Math.abs(mirrors[3].root.position.z - mirrors[3].initial.z + 1.4) < 0.001)
  for (const [index, angle] of [53.7, -92.9, -177.5, -109.2].entries()) {
    r.select(mirrors[index])
    r.change(0, 0, angle)
  }
  assert.equal(r.result.lit.size, 5)
  assert.equal(r.result.unlocked, true)
})
test('Room 3: the three Unity mirror rotations must be solved in the beam path', () => {
  const r = build(3)
  const [last, middle, first] = r.physics.mirrors
  const { receiver } = r.physics
  assert.deepEqual([...r.result.lit], [first])
  r.select(last)
  r.change(0, 0, 6)
  assert.equal(r.result.unlocked, false)
  r.change(0, 0, -6)
  // Undo the local Z rotations saved in level_3_d.unity to the nearest
  // keyboard step. The last mirror hangs upside down.
  for (const [mirror, angle, hits] of [
    [first, -45.4, [first, middle]],
    [middle, -30.2, [first, middle, last]],
    [last, 36.8, [first, middle, last, receiver]],
  ]) {
    assert.equal(r.result.unlocked, false)
    r.select(mirror)
    r.change(1, 1, angle)
    assert.ok(mirror.root.position.equals(mirror.initial))
    assert.deepEqual([...r.result.lit], hits)
  }
  assert.equal(r.result.unlocked, true)
  r.change(0, 0, 2)
  assert.equal(r.result.unlocked, false)
  r.change(0, 0, -2)
  assert.equal(r.result.unlocked, true)
  r.teleport(r.exit)
  r.tick(2)
  assert.equal(r.exits(), 1)
})
// Turn the view using the same input as a drag. A projected marker is only
// available when the target is inside the frame and the sight line is clear.
function lookAt(room, target) {
  const d = target.center.clone().sub(room.camera.position).normalize()
  const yaw = Math.atan2(-d.x, -d.z)
  const pitch = Math.asin(d.y)
  room.rotateView(room.camera.rotation.y - yaw, room.camera.rotation.x - pitch)
  room.tick(0.02)
  return room.project(target)
}

test('All original rooms can be explored by following visible cameras', (t) => {
  t.after(() => {
    delete globalThis.innerWidth
    delete globalThis.innerHeight
  })
  globalThis.innerWidth = 1280
  globalThis.innerHeight = 720
  const routes = [
    [1, 4, 3, 2],
    [1, 3, 6, 5, 4, 2],
    [3, 7, 5, 1, 6, 1, 4, 2, 8],
  ]
  for (const [i, route] of routes.entries()) {
    const room = build(i + 1, true)
    room.camera.aspect = innerWidth / innerHeight
    assert.equal(room.hasPrevious, false)
    for (const id of route) {
      const cam = room.anchors.find((a) => a.id === id)
      assert.ok(lookAt(room, cam), 'room ' + (i + 1) + ' camera ' + id)
      room.clicked(cam)
      room.tick(0.02)
      assert.equal(room.active.id, id)
    }
    assert.equal(room.hasPrevious, true)
    room.previous()
    room.tick(0.02)
    assert.equal(room.active.id, route.at(-2))
  }
})

test('Room 3: flights, free look and backtracking keep the horizon level', () => {
  const r = build(3)
  const upright = () => {
    const right = vec(1, 0, 0).applyQuaternion(r.camera.quaternion)
    assert.ok(Math.abs(right.y) < 1e-6)
    assert.ok(vec(0, 1, 0).applyQuaternion(r.camera.quaternion).y > 0)
  }
  for (const id of [3, 7, 5, 1, 6, 4, 2, 8, 0]) {
    r.rotateView(Math.PI / 2, id % 2 ? 2 : -2)
    r.tick(0.01)
    upright()
    r.teleport(r.anchors.find((a) => a.id === id))
    assert.equal(r.active.id, id)
    for (let i = 0; i < 17 && r.travelling; i++) {
      r.tick(0.1)
      upright()
    }
    assert.equal(r.travelling, false)
    const dir = r.camera.getWorldDirection(vec())
    assert.ok(Math.abs(dir.y) < 0.18)
    if (id === 8) assert.ok(dir.dot(forward(r.active.dest)) > 0.999)
    r.tick(0.01)
    assert.ok(dir.distanceTo(r.camera.getWorldDirection(vec())) < 1e-6)
  }
  r.previous()
  r.tick(2)
  assert.equal(r.active.id, 8)
  upright()
})
test('Room 3: follow the camera markers to the source and frame both return mirrors', () => {
  try {
    for (const [w, h] of [
      [1280, 720],
      [393, 852],
    ]) {
      globalThis.innerWidth = w
      globalThis.innerHeight = h
      const r = build(3, true, w < h)
      r.camera.aspect = w / h
      r.tick(0)
      const pick = (target) => {
        const p = r.project(target)
        assert.ok(p, target.type + target.id)
        assert.equal(r.pick(p.x, p.y), target)
      }
      for (const id of [3, 7, 5, 1, 6]) {
        const camera = r.anchors.find((a) => a.id === id)
        pick(camera)
        r.clicked(camera)
        r.tick(0.01)
      }
      const [last, middle, first] = r.physics.mirrors
      pick(first)
      r.previous()
      r.tick(0.01)
      assert.equal(r.active.id, 1)
      const junction = r.anchors.find((a) => a.id === 4)
      assert.ok(lookAt(r, junction))
      r.clicked(junction)
      r.tick(0.01)
      const second = r.anchors.find((a) => a.id === 2)
      pick(second)
      r.clicked(second)
      r.tick(0.01)
      pick(middle)
      pick(last)
    }
  } finally {
    delete globalThis.innerWidth
    delete globalThis.innerHeight
  }
})
test('Reduced effects: teleport without flight, same destination', () => {
  const r = build(1, true)
  const target = r.anchors[0]
  r.teleport(target)
  r.tick(0.01)
  assert.equal(r.travelling, false)
  assert.equal(r.shared.transit.value, 0)
  assert.ok(r.camera.position.distanceTo(target.destination) < 0.001)
})
test('Portrait: each control can be reached from a camera', () => {
  globalThis.innerWidth = 393
  globalThis.innerHeight = 852
  try {
    for (const i of [1, 2, 3]) {
      const room = build(i, true, true)
      room.camera.aspect = innerWidth / innerHeight
      const visible = new Set()
      for (const a of room.anchors) {
        room.teleport(a)
        room.tick(0.1)
        for (const control of room.controls) {
          if (room.project(control)) visible.add(control)
        }
      }
      for (const control of room.controls) {
        assert.ok(visible.has(control), 'Room ' + i + ': ' + control.type + control.id)
      }
    }
  } finally {
    delete globalThis.innerWidth
    delete globalThis.innerHeight
  }
})

test('Unity menu keeps the projected panel aligned after a screen rotation', () => {
  const level = JSON.parse(data('menu.json'))
  const wide = new Texture(),
    compact = new Texture()
  let bounds
  const room = makeMenu({ level, wide, compact }, models, makePalette(), {
    getBoundingClientRect: () => bounds,
  })
  const panel = room.scene.children.find((o) => o.material?.map === wide)
  assert.ok(panel)
  assert.deepEqual(
    room.actors.map((a) => a.type),
    ['spawn'],
  )
  try {
    for (const [w, h, width, height, image] of [
      [1280, 720, 1050, 525, wide],
      [390, 844, 359, 405, compact],
      [844, 390, 554, 296, wide],
    ]) {
      globalThis.innerHeight = h
      room.camera.aspect = w / h
      bounds = { width, height, top: (h - height) / 2 }
      room.fitMenu()
      room.idle(0, true, 1)
      panel.updateMatrixWorld()
      assert.equal(panel.material.map, image)
      const point = vec().fromBufferAttribute(panel.geometry.attributes.position, 0)
      point.applyMatrix4(panel.matrixWorld).project(room.camera)
      assert.ok(Math.abs(point.x * w + width) < 0.01)
      assert.ok(Math.abs(point.y * h - height) < 0.01)
      assert.ok(point.z > 0 && point.z < 1)
    }
  } finally {
    delete globalThis.innerHeight
  }
})

test('Complex seeds reproduce the route, count, camera offsets and starting angles', () => {
  for (const seed of [0, -1, 1000000, '42x', 2.5]) assert.throws(() => complexPlan(seed))
  // Kept in sync with the Unity editor check.
  assert.deepEqual(
    complexPlan(42).mirrors.map((m) => m.angle),
    [9, -10, -10, -107, -69, 102],
  )
  assert.deepEqual(complexPlan(4321), complexPlan(4321))
  assert.notDeepEqual(complexPlan(42), complexPlan(43))
  assert.deepEqual(
    new Set(Array.from({ length: 50 }, (_, i) => complexPlan(i + 1).mirrors.length)),
    new Set([5, 6, 7]),
  )
})

test('RGB, calibration, timed loss, retry and permanent lock', () => {
  assert.deepEqual([0, 1, 2].map(mix), [5, 3, 6])
  assert.equal(nextSeed(999999), 7919)
  assert.throws(() => complexPlan(12, 3))
  for (const mode of [0, 1, 2]) {
    const spec = complexPlan(42, mode).decks[1].workshop
    const machine = workshop(spec),
      { state } = machine
    function aim(index) {
      const c = spec.contacts[index]
      state.slot = c.slot
      state.bank = c.bank
      state.phase = [0, 1, 2].find((i) => [primary(i), mix(i)].includes(c.color))
      return machine.resolve(true)
    }
    assert.ok(!aim(spec.contacts.length - 1).powered)
    assert.equal(state.stage, 0)
    aim(0)
    machine.tick(120)
    assert.equal(state.height, 1)
    assert.equal(state.remaining, [0, 30, 15][mode])
    if (spec.exposure) {
      aim(1)
      assert.equal(state.stage, 1)
      aim(0)
      machine.expose(true, spec.target)
      assert.ok(!state.calibrated)
      machine.expose(true, spec.exposure)
      assert.ok(state.calibrated)
    }
    state.bank *= -1
    machine.resolve(true)
    machine.tick(60)
    assert.equal(state.height, mode ? 0 : 1)
    assert.equal(state.stage, mode ? 0 : 1)
    for (let i = 0; i < spec.contacts.length; i++) aim(i)
    machine.tick(2)
    assert.ok(machine.locked())
    assert.equal(state.height, 1)
    state.phase = (state.phase + 1) % 3
    assert.ok(!machine.resolve(true).powered)
    machine.tick(60)
    assert.equal(state.height, 1)
    assert.ok(aim(spec.contacts.length - 1).powered)
    assert.ok(!machine.resolve(false).powered)
  }
})

test('Complex cameras, split beams, intermediate shutters, relocking and exit', (t) => {
  t.after(() => {
    delete globalThis.innerWidth
    delete globalThis.innerHeight
  })
  globalThis.innerWidth = 390
  globalThis.innerHeight = 844
  const seeds = [1, 2, 3, 4, 5, 6, 7, 8, 12, 42, 123456, 966119, 999999]
  if (process.env.CHECK_COMPLEX)
    for (let i = 1; i <= 10000; i++) seeds.push(((i * 7919) % 999999) + 1)
  for (const seed of seeds) {
    const level = generateComplex(seed, models, seed % 3)
    let exits = 0
    const room = attachRoom(level, 4, models, makePalette(), {
      portrait: true,
      selection() {},
      transit() {},
      calm: () => true,
      update() {},
      next() {
        exits++
      },
    })
    room.camera.aspect = innerWidth / innerHeight
    room.tick(0.01)
    assert.deepEqual(room.result.open, [false, false])
    assert.deepEqual(new Set(room.result.colors), new Set([1, 2, 4, 7]))
    assert.equal(room.result.unlocked, false)
    const { mirrors, gates } = room.physics
    assert.ok(!room.result.lit.has(mirrors[0]))
    assert.equal(room.result.paths.at(-1).at(-1).x, gates[0].center.x)
    assert.deepEqual(room.result.paths[0][1], room.result.paths[1][0])
    const visit = (target) => {
      const p = lookAt(room, target)
      const step = 'seed ' + seed + ', camera ' + room.active.id + ' to ' + target.type + target.id
      assert.ok(p && room.pick(p.x, p.y) === target, step)
      room.clicked(target)
      room.tick(1.5)
      assert.ok((target.rotatable ? room.selected : room.active) === target, step)
    }
    let cameraIndex = 0,
      mirrorIndex = 0
    const solveMirror = () => {
      const mirror = mirrors[mirrorIndex]
      const m = level.plan.mirrors[mirrorIndex++]
      visit(mirror)
      if (m.slide) room.change(-m.slide.offset, 0, 0)
      room.change(0, 0, m.solution - m.angle)
      room.tick(1.5)
      assert.ok(room.result.lit.has(mirror), 'seed ' + seed + ' mirror ' + mirrorIndex)
    }
    for (const deck of level.plan.decks) {
      const fork = ++cameraIndex
      visit(room.anchors[fork])
      const { machine, shuttle, prism } = room.physics.circuits[deck.floor]
      const { state } = machine
      const gallery = room.anchors[++cameraIndex]
      const high = room.anchors[++cameraIndex]
      const last = cameraIndex + deck.route.length - 2
      const beyond = room.anchors[last + 1]
      assert.equal(lookAt(room, beyond), null)
      room.clicked(beyond)
      assert.equal(room.active.id, fork)
      function tuneWing() {
        visit(room.anchors[fork])
        const first = cameraIndex + 1
        while (cameraIndex < last) {
          visit(room.anchors[++cameraIndex])
          solveMirror()
        }
        for (let i = last - 1; i >= first; i--) visit(room.anchors[i])
        visit(room.anchors[fork])
      }
      visit(gallery)
      for (const [index, c] of deck.workshop.contacts.entries()) {
        visit(prism)
        for (let i = 0; i < 3 && ![primary(state.phase), mix(state.phase)].includes(c.color); i++)
          room.change(0, 0, 1)
        visit(shuttle)
        for (let i = 0; i < 2 && state.slot !== c.slot; i++) room.change(c.slot - state.slot, 0, 0)
        if (state.bank !== c.bank) room.change(0, 0, 1)
        room.tick(2)
        assert.equal(state.stage, index + 1)
        if (index === 0 && deck.workshop.exposure) {
          assert.ok(!state.calibrated)
          tuneWing()
          assert.ok(state.calibrated)
          visit(gallery)
        }
      }
      assert.ok(machine.locked())
      visit(high)
      if (!deck.workshop.exposure) tuneWing()
      else visit(room.anchors[fork])
      assert.deepEqual(room.result.open, [true, deck.floor === 1])
      visit(room.anchors[++cameraIndex])
      if (deck.floor === 0) visit(room.anchors[++cameraIndex])
    }
    solveMirror()
    assert.equal(room.result.unlocked, true)
    assert.deepEqual(room.result.open, [true, true])
    assert.ok(room.result.paths.some((path) => path.at(-1).y - path[0].y === 8))
    assert.equal(room.result.colors.at(-1), level.plan.decks[1].workshop.contacts.at(-1).color)
    const second = mirrors[level.plan.decks[0].mirrors.length]
    room.select(second)
    room.change(0, 0, 45)
    assert.deepEqual(room.result.open, [true, false])
    assert.equal(room.result.unlocked, false)
    room.change(0, 0, -45)
    room.tick(2)
    for (const door of [...gates, room.exit]) assert.equal(door.opening, 1)
    room.select(mirrors[0])
    room.change(0, 0, 45)
    assert.equal(room.result.unlocked, false)
    assert.deepEqual(room.result.open, [false, false])
    room.tick(2)
    for (const door of [...gates, room.exit]) assert.equal(door.opening, 0)
    room.teleport(room.exit)
    assert.equal(room.travelling, false)
    room.change(0, 0, -45)
    room.tick(2)
    const door = lookAt(room, room.exit)
    assert.ok(door && room.pick(door.x, door.y) === room.exit)
    room.clicked(room.exit)
    room.tick(0.02)
    assert.equal(exits, 1)
  }
})
