import * as T from 'three'
import { buildRoom } from './space.js'

export async function loadMenu() {
  const loader = new T.TextureLoader()
  const [level, wide, compact] = await Promise.all([
    fetch('./menu.json').then((r) => r.json()),
    loader.loadAsync('./ui/fond5.webp'),
    loader.loadAsync('./ui/fond7.webp'),
  ])
  wide.colorSpace = compact.colorSpace = T.SRGBColorSpace
  // The narrower Unity pause sprite contains transparent side margins.
  compact.offset.x = 199 / compact.image.width
  compact.repeat.x = 853 / compact.image.width
  return { level, wide, compact }
}

// Menu.unity has its own enclosed room, with a curved canvas in front of the
// spawn point. Keep the labels in the DOM for keyboard and touch navigation.
export function makeMenu({ level, wide, compact }, models, palette, element) {
  const room = buildRoom(level, models, palette)
  const { camera, scene, shared } = room
  const origin = camera.position.clone()
  origin.x = -1.16
  shared.fog.value = 0
  shared.power.value = 0.42

  // Two overhead fixtures and the amber light cast by the display on the wall.
  const ceiling = level.lights.filter(([m]) => m[11] < -2 && m[3] > -4 && m[3] < 1)
  ceiling.forEach(([m, rgb], i) => {
    shared.lights.value[i].set(m[3], m[7], m[11], 4)
    shared.colors.value[i].set(...rgb.map((v) => v * 0.55), 1)
  })
  for (const [i, side] of [-1, 1].entries()) {
    shared.lights.value[4 + i].set(origin.x + side * 1.65, 1.9, -2.7, 4.5)
    shared.colors.value[4 + i].set(2.8, 0.55, 0.065, 1)
  }
  const surface = new T.PlaneGeometry(1, 1, 64, 1)
  const panel = new T.Mesh(
    surface,
    new T.MeshBasicMaterial({
      map: wide,
      transparent: true,
      opacity: 0.5,
      color: 0xe9b585,
      depthWrite: false,
    }),
  )
  const positions = surface.attributes.position
  scene.add(panel)

  room.fitMenu = () => {
    const { width, height, top } = element.getBoundingClientRect()
    camera.fov = camera.aspect < 1 ? 80 : 60
    camera.updateProjectionMatrix()
    // Project the curved panel into the same bounds as the interactive labels.
    const distance = 2.24 + origin.z
    const unit = (2 * distance * Math.tan(T.MathUtils.degToRad(camera.fov / 2))) / innerHeight
    const curve = Math.min(0.13, camera.aspect * 0.12)
    panel.material.map = width / height < 1.5 ? compact : wide
    for (let i = 0; i < positions.count; i++) {
      const u = surface.attributes.uv.getX(i) - 0.5
      const v = surface.attributes.uv.getY(i) - 0.5
      positions.setXYZ(
        i,
        u * width * unit * (1 - curve),
        v * height * unit * (1 - curve),
        4 * u * u * distance * curve,
      )
    }
    positions.needsUpdate = true
    surface.computeBoundingSphere()
    panel.position.copy(origin)
    panel.position.z -= distance
    panel.position.y += (innerHeight / 2 - top - height / 2) * unit
  }
  room.idle = (time, calm, power) => {
    shared.power.value = 0.42 * (calm ? 1 : 0.75 + power * 0.25)
    camera.position.copy(origin)
    if (!calm) camera.position.y += 0.004 * Math.sin(time * 1.55)
    camera.updateMatrixWorld()
    shared.time.value = time
  }
  return room
}
