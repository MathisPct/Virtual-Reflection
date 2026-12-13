import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { MeshBasicMaterial, Vector3, Vector4, Color, Texture, TextureLoader } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { forward, modelLibrary, vec } from '../src/space.js'
import { generateChamber } from '../src/chamber-room.js'
import {
  chamberPlan,
  designs,
  simulate,
  solve,
  bounce,
  permute,
  R,
  G,
  B,
  W,
} from '../src/chambers.js'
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

// A tiny room for the optical rules: one row of parts along z = 0.
function bench(items) {
  return { length: 40, half: 9, items: items.map((i) => ({ rotatable: false, ...i })) }
}
const emit = (id, x, z, color, angle) => ({ id, kind: 'emitter', at: [x, z], color, angle })

test('Light adds in transformers, saturates above two beams and filters subtract', () => {
  const fusion = { id: 'f', kind: 'fusion', at: [10, 0], out: 0 }
  const target = { id: 'x', kind: 'receiver', at: [30, 0], facing: 0, color: R | G }
  const two = bench([emit('a', 2, 0, R, 0), emit('b', 10, -6, G, 90), fusion, target])
  let r = simulate(two)
  assert.equal(r.outputs.get(two.items[2]), R | G)
  assert.ok(r.solved)
  const three = bench([...two.items, emit('c', 10, 6, B, -90)])
  r = simulate(three)
  assert.equal(r.hits.get(three.items[2]).count, 3)
  assert.equal(r.outputs.get(three.items[2]), 0)
  assert.ok(!r.solved)
  // Complementary colours give white with only two beams.
  const white = bench([
    emit('a', 2, 0, R | G, 0),
    emit('b', 10, -6, B, 90),
    fusion,
    { ...target, color: W },
  ])
  assert.ok(simulate(white).solved)
  // Yellow and magenta filters only share red.
  const filtered = bench([
    emit('w', 2, 0, W, 0),
    { id: 'k', kind: 'rack', at: [8, 0], axis: [0, 1], angle: 90, panes: [R | G, R | B], stop: 0 },
    { id: 'j', kind: 'filter', at: [14, 0], angle: 90, color: R | B },
    { ...target, color: R },
  ])
  r = simulate(filtered)
  assert.ok(r.solved)
  assert.deepEqual(
    r.paths.map((p) => p.color),
    [W, R | G, R],
  )
  assert.ok(!simulate(filtered, { k: { stop: 1 } }).solved)
  assert.equal(permute(R | G, [B, R, G]), B | R)
})

test('Prisms split by face, splitters share a beam and latches open shutters', () => {
  const prism = { id: 'p', kind: 'prism', at: [8, 0], faces: { [R]: -90, [G]: 0, [B]: 90 } }
  const split = bench([
    emit('w', 2, 0, W, 0),
    prism,
    { id: 'xr', kind: 'receiver', at: [8, -6], facing: -90, color: R },
    { id: 'xg', kind: 'receiver', at: [20, 0], facing: 0, color: G },
    { id: 'xb', kind: 'receiver', at: [8, 6], facing: 90, color: B },
  ])
  assert.ok(simulate(split).solved)
  const share = bench([
    emit('b', 2, 0, B, 0),
    { id: 's', kind: 'splitter', at: [10, 0], angle: bounce(0, 90) },
    { id: 'x1', kind: 'receiver', at: [20, 0], facing: 0, color: B },
    { id: 'x2', kind: 'receiver', at: [10, 6], facing: 90, color: B },
  ])
  assert.ok(simulate(share).solved)
  const memory = bench([
    emit('r', 2, 0, R, 0),
    { id: 'm', kind: 'mirror', at: [10, 0], angle: bounce(0, -90) },
    { id: 'l', kind: 'receiver', at: [10, -6], facing: -90, color: R, latch: 'v' },
    emit('g', 20, 6, G, -90),
    { id: 'v', kind: 'shutter', from: [19, 2], to: [21, 2], at: [20, 2], latch: 'v' },
    { id: 'x', kind: 'receiver', at: [20, -6], facing: -90, color: G },
  ])
  let r = simulate(memory)
  assert.ok(r.latched.has('v'))
  assert.ok(r.solved)
  // Once remembered, the latch stays lit after the beam leaves it.
  r = simulate(memory, { m: { angle: 0 } }, r.latched)
  assert.ok(r.solved)
  assert.ok(!simulate(memory, { m: { angle: 0 } }).solved)
})

test('Chamber seeds reproduce colours, mirroring and starting angles', () => {
  for (const seed of [0, -1, 1000000, '42x', 2.5]) assert.throws(() => chamberPlan(seed, 0))
  assert.throws(() => chamberPlan(1, designs.length))
  assert.equal(designs.length, 7)
  assert.deepEqual(chamberPlan(4321, 3), chamberPlan(4321, 3))
  assert.notDeepEqual(chamberPlan(42, 0), chamberPlan(43, 0))
  const variants = new Set()
  for (let seed = 1; seed <= 200; seed++) {
    for (let i = 0; i < designs.length; i++) {
      const plan = chamberPlan(seed, i)
      variants.add(plan.order.join() + plan.flip)
      assert.ok(!simulate(plan).solved, 'seed ' + seed + ' chamber ' + (i + 1) + ' at start')
      assert.ok(solve(plan).result.solved, 'seed ' + seed + ' chamber ' + (i + 1))
    }
  }
  assert.equal(variants.size, 12)
})

// Navigate like a player: teleport to cameras seen from the current one,
// select each part through its marker and apply the authored moves.
function playChamber(seed, index, width, height) {
  globalThis.innerWidth = width
  globalThis.innerHeight = height
  const level = generateChamber(seed, index, models)
  let exits = 0
  const room = attachRoom(level, 4, models, makePalette(), {
    portrait: width < height,
    selection() {},
    transit() {},
    calm: () => true,
    update() {},
    next() {
      exits++
    },
  })
  room.camera.aspect = width / height
  room.tick(0.01)
  const where = 'seed ' + seed + ', chamber ' + (index + 1) + ', ' + width + '×' + height
  assert.equal(room.result.unlocked, false, where)
  const go = (anchor) => {
    room.teleport(anchor)
    room.tick(0.01)
  }
  // Every camera can be reached by sight from the entrance.
  const seen = new Set([room.spawn])
  const queue = [room.spawn]
  const sees = new Map()
  while (queue.length) {
    const from = queue.shift()
    go(from)
    for (const to of room.anchors) {
      if (to === from) continue
      const p = lookAt(room, to)
      if (!p || room.pick(p.x, p.y) !== to) continue
      if (!seen.has(to)) {
        seen.add(to)
        queue.push(to)
      }
    }
    sees.set(
      from,
      room.targets.filter((a) => a !== from && lookAt(room, a)),
    )
  }
  assert.equal(seen.size, room.anchors.length, where + ': unreachable camera')
  for (const control of room.controls)
    assert.ok(
      [...sees.values()].some((list) => list.includes(control)),
      where + ': ' + control.key + ' is never visible',
    )
  for (const [key, value] of level.plan.solution) {
    const actor = room.controls.find((a) => a.key === key)
    const from = [...sees].find(([, list]) => list.includes(actor))[0]
    go(from)
    assert.ok(lookAt(room, actor), where + ': ' + key)
    room.clicked(actor)
    assert.equal(room.selected, actor, where + ': select ' + key)
    if (typeof value === 'number') {
      const now = -(actor.rotor.rotation.y * 180) / Math.PI
      room.change(0, 0, value - now)
    } else {
      for (let i = 0; i < 6 && actor.stop !== value.stop; i++) {
        const before = actor.stop
        room.change(1, 0, 0)
        if (
          Math.abs(actor.stop - value.stop) > Math.abs(before - value.stop) ||
          actor.stop === before
        ) {
          room.change(-1, 0, 0)
          if (actor.stop === before) room.change(-1, 0, 0)
        }
      }
      assert.equal(actor.stop, value.stop, where + ': rail ' + key)
    }
    room.select(null)
  }
  assert.equal(room.result.unlocked, true, where + ': solved')
  room.tick(2)
  assert.equal(room.exit.opening, 1)
  const door = [...sees.keys()].find((a) => {
    go(a)
    const p = lookAt(room, room.exit)
    return p && room.pick(p.x, p.y) === room.exit
  })
  assert.ok(door, where + ': exit door is never visible')
  room.clicked(room.exit)
  room.tick(2)
  assert.equal(exits, 1, where)
  return room
}

test('Every chamber is solved by following visible cameras, in landscape and portrait', (t) => {
  t.after(() => {
    delete globalThis.innerWidth
    delete globalThis.innerHeight
  })
  const seeds = [1, 2, 3, 7, 42, 123456, 999999]
  if (process.env.CHECK_CHAMBERS)
    for (let i = 1; i <= 300; i++) seeds.push(((i * 7919) % 999999) + 1)
  for (const seed of seeds)
    for (let index = 0; index < designs.length; index++) {
      playChamber(seed, index, 1280, 720)
      playChamber(seed, index, 390, 844)
    }
})

test('Shutters sink after the latch and saturation turns a transformer off in the room', (t) => {
  t.after(() => {
    delete globalThis.innerWidth
    delete globalThis.innerHeight
  })
  const room = playChamber(
    5,
    designs.findIndex((d) => d.key === 'memory'),
    1280,
    720,
  )
  const shutter = room.actors.find((a) => a.type === 'shutter')
  assert.equal(shutter.opening, 1)
  assert.ok(shutter.root.position.y < -1)
  const level = generateChamber(5, 1, models)
  globalThis.innerWidth = 1280
  globalThis.innerHeight = 720
  const second = attachRoom(level, 4, models, makePalette(), {
    selection() {},
    transit() {},
    calm: () => true,
    update() {},
    next() {},
  })
  second.tick(0.01)
  const fusion = level.plan.items.find((i) => i.id === 'f2')
  for (const id of ['m1', 'm2']) {
    const a = second.controls.find((c) => c.key === id)
    second.select(a)
    second.change(
      0,
      0,
      level.plan.items.find((i) => i.id === id).solve - -(a.rotor.rotation.y * 180) / Math.PI,
    )
  }
  assert.equal(second.result.sim.hits.get(fusion).count, 3)
  assert.equal(second.result.sim.outputs.get(fusion), 0)
  assert.equal(second.result.unlocked, false)
})
