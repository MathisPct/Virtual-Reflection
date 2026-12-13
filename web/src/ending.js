import * as T from 'three'
import { vec } from './space.js'

// One set of draw calls for the 30 cells. The front cap is removed as
// the camera backs through it, revealing the other subjects' cells.
export function makeEnding(models, palette, caption) {
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(64, 1, 0.04, 180)
  const { mats, shared, shader } = palette
  scene.background = new T.Color(0x02060b)
  palette.lightRoom({ lights: [], pieces: [] }, models)
  shared.haze.value.setRGB(0.01, 0.026, 0.037)
  shared.power.value = 1
  shared.transit.value = 0
  shared.colors.value.forEach((v) => v.set(0, 0, 0, 1))
  const lit = shader(null, 0, 0, 0x42ffdc),
    warm = shader(null, 0, 0, 0xff5726)
  shared.lights.value[0].set(0, 0.1, 1, 7)
  shared.colors.value[0].set(0.65, 2.4, 2.6, 1)
  const box = new T.BoxGeometry(),
    batches = new Map()
  function add(geo, material, x, y, z, w, h, d) {
    const key = geo.uuid + material.uuid
    if (!batches.has(key)) batches.set(key, { geo, material, instances: [] })
    batches.get(key).instances.push(new T.Matrix4().makeScale(w, h, d).setPosition(x, y, z))
  }
  function panel(name, mat, x, y, z, w, h, d) {
    const geo = models[name][0].geo
    geo.computeBoundingBox()
    const size = geo.boundingBox.getSize(vec()),
      c = geo.boundingBox.getCenter(vec())
    const m = new T.Matrix4().makeRotationX(Math.PI / 2).scale(vec(w / size.x, d / size.y, h / size.z))
    const offset = c.clone().applyMatrix4(m)
    const key = name + mat.uuid
    if (!batches.has(key)) batches.set(key, { geo, material: mat, instances: [] })
    batches.get(key).instances.push(m.setPosition(vec(x, y, z).sub(offset)))
  }
  for (let col = 0; col < 6; col++)
    for (let row = 0; row < 5; row++) {
      const x = (col - 2) * 4,
        y = (row - 2) * 4
      const light = (col === 2 && row === 2) || Math.random() > 0.3 ? lit : warm
      for (const sign of [-1, 1]) {
        panel('Wall_Tech', mats.Wall, x + sign, y, -2, 2, 4, 0.22)
        add(box, mats.High_tech, x + sign * 2, y, 0, 0.2, 4, 4)
        add(box, mats.Floor_Tile, x, y + sign * 2, 0, 4, 0.18, 4)
        add(box, mats['Dark metal plates'], x + sign * 1.7, y, -1.7, 0.3, 4, 0.36)
        add(box, light, x + sign * 1.69, y, -1.5, 0.055, 3.54, 0.06)
        for (const depth of [-1.4, 1.35]) {
          add(box, mats['Dark metal plates'], x, y + sign * 1.74, depth, 3.87, 0.31, 0.52)
          add(box, light, x, y + sign * 1.69, depth + 0.27, 3.16, 0.061, 0.041)
        }
        add(box, light, x + sign * 1.85, y, 1.93, 0.035, 3.1, 0.04)
      }
    }
  for (const { geo, material, instances } of batches.values()) {
    const mesh = new T.InstancedMesh(geo, material, instances.length)
    instances.forEach((m, i) => mesh.setMatrixAt(i, m))
    scene.add(mesh)
  }
  const cap = new T.Mesh(box, mats.Wall)
  cap.position.z = 2
  cap.scale.set(4, 4, 0.15)
  scene.add(cap)
  let time = 0,
    yaw = 0,
    pitch = 0,
    shown = false,
    ready = false
  function rotateView(x, y) {
    if (time > 11.6) return
    yaw -= x
    pitch = T.MathUtils.clamp(pitch - y, -1.44, 1.44)
  }
  function tick(dt) {
    time += dt
    shared.time.value = time
    const center = T.MathUtils.smootherstep(time, 11.6, 14.6)
    const t = T.MathUtils.clamp((time - 14.6) / 24, 0, 1),
      travel = t * t
    const depth =
      (1.18 * Math.max(10, 12 / camera.aspect)) / Math.tan(T.MathUtils.degToRad(camera.fov * 0.5))
    const z = depth * travel
    camera.position.set(2 * travel, -0.55 * travel, z)
    cap.visible = z < 2
    camera.rotation.set(
      pitch * (1 - center),
      Math.atan2(Math.sin(yaw), Math.cos(yaw)) * (1 - center),
      0,
      'YXZ',
    )
    shared.fog.value = 0.008 + 0.14 * Math.pow(1 - t, 2)
    shared.power.value = T.MathUtils.smoothstep(time, 0, 1.6) * (0.9 + 0.1 * Math.sin(time * 1.6))
    if (time > 40.1 && !shown) {
      shown = true
      caption(false)
    }
    if (time > 44.1 && !ready) {
      ready = true
      caption(true)
    }
  }
  return {
    scene,
    camera,
    rotateView,
    tick,
    get ready() {
      return ready
    },
  }
}
