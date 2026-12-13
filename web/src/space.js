import * as T from 'three'
import { spectrum } from './chambers.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

export const vec = (...a) => new T.Vector3(...a)
export const matrix = (m) => new T.Matrix4().set(...m, 0, 0, 0, 1)
export const position = (m) => vec(m[3], m[7], m[11])
export const forward = (m) => vec(-m[2], -m[6], -m[10]).normalize()
export const up = vec(0, 1, 0)

export async function loadModels() {
  const { scene } = await new GLTFLoader().loadAsync('./facility.glb')
  return modelLibrary(scene)
}

export function modelLibrary(scene) {
  const models = {}
  for (const node of scene.children) {
    const name =
      ['security_cam', 'receptor'].find(
        (k) => node.name.startsWith(k) && !node.name.endsWith('cabine'),
      ) || node.name
    node.traverse((obj) => {
      if (!obj.geometry) return
      ;(models[name] ??= []).push({ geo: obj.geometry, material: obj.material.name })
    })
  }
  models.Triangle = models.MirrorTriangle
  for (const [name, geo] of Object.entries({
    box: new T.BoxGeometry(),
    crystal: new T.CylinderGeometry(0.5, 0.5, 2, 3),
    cylinder: new T.CylinderGeometry(0.5, 0.5, 2, 24),
    plane: new T.PlaneGeometry(10, 10).rotateX(-Math.PI / 2),
    sphere: new T.SphereGeometry(0.5),
    capsule: new T.CapsuleGeometry(0.5, 1, 4, 12),
  }))
    models[name] = [{ geo, material: 'Dark metal plates' }]
  return models
}

export function buildRoom(level, models, palette) {
  const scene = new T.Scene()
  scene.background = new T.Color(0x07121b)
  const { mats, shader, lightRoom, shared } = palette
  lightRoom(level, models)
  const colors = new Map()
  const batches = new Map(),
    actors = [],
    clusters = []
  const pieces = (list, actor) => {
    for (const [name, m, label, fixed] of list) {
      if (label === 'ExitCollider') continue
      for (const { geo, material } of models[name]) {
        let mat = mats[name] || mats[material] || mats.High_tech
        if (level.plan && mats[label]) mat = mats[label]
        if (level.plan && label?.startsWith('Tint')) {
          if (!colors.has(label))
            colors.set(label, palette.tint?.(spectrum[Number(label.slice(4))]) ?? mats.Glass)
          mat = colors.get(label)
        }
        if (level.plan && label?.startsWith('Lamp')) {
          actor.lamps ??= []
          mat = actor.lamps[Number(label.slice(4))] ??= shader(null, 0, 0, 0x151721)
        }
        if (level.plan && label?.startsWith('RGB')) {
          const value = spectrum[Number(label.slice(3))]
          if (actor?.type === 'receiver') {
            // The receiver changes colour after its first exposure.
            actor.band = mat = shader(null, 0, 0, value)
          } else {
            if (!colors.has(label)) colors.set(label, shader(null, 0, 0, value))
            mat = colors.get(label)
          }
        }
        if (label === 'THE LIGHT') mat = mats.Glowing
        if (label === 'EmissivePart' || (actor?.type === 'receiver' && material === 'Glowing'))
          mat = actor.indicator
        if (!actor) {
          const key = geo.uuid + mat.uuid
          if (!batches.has(key)) batches.set(key, { geo, mat, items: [] })
          batches.get(key).items.push(matrix(m))
        } else {
          const obj = new T.Mesh(geo, mat)
          obj.name = name
          obj.userData.owner = actor
          const pivot =
            !fixed &&
            (name === 'Triangle' ||
              name === 'tige_miroir' ||
              label === 'Tube Canon' ||
              (level.plan && ['mirror', 'splitter', 'emitter'].includes(actor.type)))
              ? actor.rotor
              : actor.root
          obj.matrix
            .copy(matrix(m))
            .premultiply(
              new T.Matrix4().makeTranslation(...pivot.userData.offset.clone().negate().toArray()),
            )
          obj.matrixAutoUpdate = false
          pivot.add(obj)
          if (name === 'Triangle') actor.prism = obj
          if (name === 'Door') actor.door = obj
        }
      }
    }
  }
  pieces(level.pieces)
  for (const { geo, mat, items } of batches.values()) {
    const mesh = new T.InstancedMesh(geo, mat, items.length)
    items.forEach((v, i) => mesh.setMatrixAt(i, v))
    // Three culls InstancedMesh as a whole. Repack the visible subset to
    // avoid submitting the entire third level to a mobile GPU on each frame.
    if (!geo.boundingSphere) geo.computeBoundingSphere()
    const bounds = items.map((m) => geo.boundingSphere.clone().applyMatrix4(m))
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    mesh.frustumCulled = false
    clusters.push({ mesh, items, bounds })
    scene.add(mesh)
  }
  for (const a of level.actors) {
    const actor = {
      ...a,
      root: new T.Group(),
      rotor: new T.Group(),
      indicator: shader(null, 0, 0, 0xff3715),
    }
    const base = position(a.matrix),
      pivot = position(a.pieces.find(([n]) => n === 'Triangle')?.[1] || a.matrix)
    if (a.angle !== undefined) actor.rotor.rotation.y = -T.MathUtils.degToRad(a.angle)
    actor.root.position.copy(base)
    actor.root.userData.offset = base
    actor.rotor.position.subVectors(pivot, base)
    actor.rotor.userData.offset = pivot
    actor.root.add(actor.rotor)
    scene.add(actor.root)
    pieces(a.pieces, actor)
    actors.push(actor)
  }
  const spawn = actors.find((a) => a.type === 'spawn')
  const camera = new T.PerspectiveCamera(63, 1, 0.045, 140)
  camera.position.copy(position(spawn.matrix)).addScaledVector(up, 1.9)
  camera.lookAt(camera.position.clone().add(forward(spawn.matrix)))
  scene.updateMatrixWorld(true)
  const frustum = new T.Frustum(),
    vp = new T.Matrix4()
  const previous = new T.Matrix4()
  function cull() {
    camera.updateMatrixWorld()
    vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    if (previous.equals(vp)) return
    previous.copy(vp)
    frustum.setFromProjectionMatrix(vp)
    for (const { mesh, items, bounds } of clusters) {
      let visible = 0
      for (let i = 0; i < items.length; i++) {
        if (frustum.intersectsSphere(bounds[i])) mesh.setMatrixAt(visible++, items[i])
      }
      mesh.count = visible
      mesh.instanceMatrix.needsUpdate = true
    }
  }
  return { scene, actors, camera, level, shared, cull }
}
