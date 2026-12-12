import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { MeshBasicMaterial, Vector3, Vector4, Color } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { modelLibrary, vec } from '../src/space.js'
import { attachRoom } from '../src/game.js'
import { cast, trace } from '../src/optics.js'

const data = (name) => readFileSync(new URL('../public/' + name, import.meta.url))
const glb = data('facility.glb')
const models = modelLibrary(
  (await new GLTFLoader().parseAsync(glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.length), ''))
    .scene,
)
function build(i, calm = false, portrait = false) {
  const level = JSON.parse(data('level' + i + '.json'))
  const shader = () =>
    Object.assign(new MeshBasicMaterial(), { uniforms: { emission: { value: new Color() } } })
  const vectors = () => ({ value: Array.from({ length: 8 }, () => new Vector4()) })
  const palette = {
    mats: { High_tech: shader(), Glowing: shader(), 'Material.001': shader() },
    shader,
    lightRoom() {},
    shared: {
      departure: { value: new Vector3() },
      time: {},
      power: {},
      transit: {},
      lights: vectors(),
      colors: vectors(),
    },
  }
  let exits = 0
  const room = attachRoom(level, i, models, palette, {
    portrait,
    selection() {},
    transit() {},
    calm: () => calm,
    hum() {},
    crackle() {},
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
test('Closest obstruction, bounded range and two parallel reflectors', () => {
  const walls = [1, -1].map((x) => [vec(x, 0, -1), vec(x, 0, 1), { type: 'mirror' }])
  assert.equal(trace(vec(), vec(1, 0, 0), walls).points.length, 27)
  assert.equal(cast(vec(), vec(0, 0, 1), walls).point.z, 50)
  walls.push([vec(0.5, 0, -1), vec(0.5, 0, 1)])
  assert.equal(trace(vec(), vec(1, 0, 0), walls).points.at(-1).x, 0.5)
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
  const t = r.physics.tower
  r.select(t)
  r.change(0, 0, 90)
  assert.equal(r.result.unlocked, true)
  assert.equal(r.result.lit.size, 3)
  r.tick(1.2)
  assert.ok(r.exit.door.matrix.elements[13] > r.exit.closed)
  const before = t.root.position.clone()
  r.change(0, 0.1, 0)
  assert.ok(t.root.position.distanceTo(before) > 0.09)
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
test('Room 3: rotation only, six-degree correction and exit', () => {
  const r = build(3)
  const m = r.physics.mirrors[0]
  r.select(m)
  r.change(1, 1, 6)
  assert.ok(m.root.position.equals(m.initial))
  assert.equal(r.result.unlocked, true)
  r.teleport(r.exit)
  r.tick(2)
  assert.equal(r.exits(), 1)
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
