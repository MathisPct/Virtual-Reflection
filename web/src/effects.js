import * as T from 'three'
import { spectrum } from './workshop.js'
import { up, matrix } from './space.js'

function halo() {
  const size = 128,
    pixels = new Uint8Array(size * size * 4)
  for (let i = 0; i < size * size; i++) {
    const r = Math.hypot((i % size) - 63.5, Math.floor(i / size) - 63.5) / 64
    pixels.set([255, 255, 255, Math.round(255 * Math.exp(-r * 5.2) * Math.max(0, 1 - r))], 4 * i)
  }
  const map = new T.DataTexture(pixels, size, size)
  map.magFilter = T.LinearFilter
  map.needsUpdate = true
  return map
}

export function createBeam(scene) {
  const glow = new T.SpriteMaterial({
    map: halo(),
    color: new T.Color(0xff410e).multiplyScalar(3.2),
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
  })
  // One continuous falloff from the white core to the red outer glow. Limit
  // its near-camera width when a ray travels just past a viewing anchor.
  const rod = new T.PlaneGeometry(0.17, 1, 1, 32)
  const beamMaterial = new T.ShaderMaterial({
    uniforms: { tint: { value: new T.Color() } },
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
    side: T.DoubleSide,
    forceSinglePass: true,
    vertexShader: /* glsl */ `
      varying float radial,thickness;
      void main(){
        vec3 axis=normalize(modelViewMatrix[1].xyz);
        vec4 center=modelViewMatrix*vec4(0.,position.y,0.,1.);
        vec3 across=cross(axis,center.xyz);
        across*=inversesqrt(max(1.e-8,dot(across,across)));
        vec3 offset=across*position.x;
        thickness=clamp(-center.z*.48,.06,1.);
        radial=position.x*thickness/.085;
        center.xyz+=offset*thickness;
        gl_Position=projectionMatrix*center;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 tint;
      varying float radial,thickness;
      void main(){
        float x=radial/thickness;
        float r=abs(x);
        float w=clamp(.55*fwidth(x),.035,.52);
        float core=(1.-smoothstep(.115-w,.115+w,r))*min(1.,.21/w);
        vec3 outer=tint*exp(-r*5.7);
        gl_FragColor=vec4(outer+vec3(2.6,1.8,1.65)*core,1.);
      }`,
  })
  const beams = []
  function segment() {
    const beamMesh = new T.Mesh(rod, beamMaterial)
    const hit = new T.Sprite(glow)
    hit.scale.setScalar(1.05)
    scene.add(beamMesh, hit)
    return { beamMesh, hit }
  }
  return (points, color) => {
    if (color) {
      glow.color.set(spectrum[color]).multiplyScalar(3.2)
      beamMaterial.uniforms.tint.value.copy(glow.color)
    } else beamMaterial.uniforms.tint.value.setRGB(3.1, 0.033, 0.007)
    for (const s of beams) s.beamMesh.visible = s.hit.visible = false
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1],
        b = points[i],
        d = b.clone().sub(a)
      const { beamMesh, hit } = beams[i - 1] ?? (beams[i - 1] = segment())
      beamMesh.visible = hit.visible = true
      beamMesh.position.copy(a).lerp(b, 0.5)
      beamMesh.scale.y = d.length()
      beamMesh.quaternion.setFromUnitVectors(up, d.normalize())
      hit.position.copy(b).addScaledVector(d, -0.035)
    }
  }
}

export function decorate(room, optics, palette) {
  const { scene, actors, shared } = room
  // Pull the narrow bevel forward in clip space to avoid coplanar dotted lines.
  const edge = new T.ShaderMaterial({
    vertexShader: `void main(){
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      gl_Position.z-=.00004*gl_Position.w;
    }`,
    fragmentShader: `void main(){ gl_FragColor=vec4(.19,.28,.27,1.); }`,
  })
  const selection = new T.MeshBasicMaterial({
    color: 0x79ffee,
    transparent: true,
    opacity: 0.8,
    side: T.DoubleSide,
  })
  const focusGeometry = new T.TorusGeometry(0.92, 0.018, 6, 56).rotateX(-Math.PI / 2)
  const shadowMat = new T.MeshBasicMaterial({
    color: 0x000000,
    transparent: true,
    opacity: 0.95,
    map: halo(),
    depthWrite: false,
  })
  const shadowGeo = new T.PlaneGeometry(3.6, 3.6).rotateX(-Math.PI / 2)
  for (const a of actors) {
    if (a.prism) {
      a.indicator.defines = { ...a.indicator.defines, LENS: 1 }
      const outline = new T.LineSegments(new T.EdgesGeometry(a.prism.geometry, 25), edge)
      a.prism.add(outline)
      // The Unity prefab overrides the FBX face with Wall.mat. Laser bounces
      // depend only on the prism geometry in optics.js.
      a.prism.material = palette.mats.Wall
    }
    if (a.movable !== undefined) {
      a.focus = new T.Mesh(focusGeometry, selection)
      a.focus.visible = false
      a.focus.position.y = room.level.plan ? -1.32 : a.matrix[7] > 7 ? -1.8 : 0.35
      a.root.add(a.focus)
      const shadow = new T.Mesh(shadowGeo, shadowMat)
      shadow.position.y = 0.118 - a.root.position.y
      if (a.movable && !room.level.plan) a.root.add(shadow)
    }
    if (a.type === 'receiver') {
      const ring = new T.Mesh(
        new T.TorusGeometry(4.5, 0.36, 8, 36).rotateX(Math.PI / 2),
        a.indicator,
      )
      ring.matrix.copy(matrix(a.sensor))
      ring.matrixAutoUpdate = false
      scene.add(ring)
    }
    if (a.door) {
      a.closed = a.door.matrix.elements[13]
      a.height = room.level.plan ? 4.1 : (6.19 * Math.abs(a.door.matrix.elements[5])) / 1.07195
    }
  }
  const beams = [createBeam(scene)]
  const exit = actors.find((a) => a.type === 'exit')
  function refresh() {
    scene.updateMatrixWorld(true)
    const result = optics.update()
    room.result = result
    const paths = result.paths || [result.points]
    paths.forEach((path, i) => (beams[i] ??= createBeam(scene))(path, result.colors?.[i]))
    for (let i = paths.length; i < beams.length; i++) beams[i]([])
    optics.gates?.forEach((a, i) => {
      a.open = result.open[i]
    })
    exit.open = result.unlocked
    for (const a of [...optics.mirrors, ...(optics.receivers || [optics.receiver])]) {
      a.indicator.uniforms.emission.value
        .set(result.lit.has(a) ? 0x23ffe6 : 0xff3009)
        .multiplyScalar(2)
    }
    optics.circuits?.forEach(({ contacts, shuttle, combiner, deck, relay, machine }, i) => {
      relay.band.uniforms.emission.value.set(
        spectrum[machine.state.calibrated ? deck.workshop.target : deck.workshop.exposure],
      )
      const signal = result.signals[i]
      const power = !i || result.open[i - 1]
      for (const a of contacts)
        a.indicator.uniforms.emission.value
          .set(result.lit.has(a) ? 0x63ffe3 : 0x151721)
          .multiplyScalar(2)
      shuttle.indicator.uniforms.emission.value
        .set(spectrum[power ? signal.channel : 0])
        .multiplyScalar(1.8)
      combiner.indicator.uniforms.emission.value.set(spectrum[signal.output]).multiplyScalar(2)
    })
    palette.mats.Glowing.uniforms.emission.value
      .set(result.unlocked ? 0x64ffea : 0x91ffe9)
      .multiplyScalar(result.unlocked ? 3.7 : 2.85)
    // Keep an impact at the endpoint even if a beam loops between mirrors.
    const impacts = result.points.slice(1, -1).slice(0, 4)
    impacts.push(result.points.at(-1))
    if (result.colors) {
      impacts.splice(
        0,
        impacts.length,
        ...result.paths
          .map((path, i) => ({ point: path.at(-1), color: result.colors[i] }))
          .sort(
            (a, b) =>
              a.point.distanceToSquared(room.camera.position) -
              b.point.distanceToSquared(room.camera.position),
          ),
      )
    }
    for (let i = 0; i < 5; i++) {
      const p = impacts[i]?.point ?? impacts[i]
      if (p) {
        shared.lights.value[7 + i].set(p.x, p.y, p.z, 1)
        if (result.colors) {
          const c = new T.Color(spectrum[impacts[i].color]).multiplyScalar(4)
          shared.colors.value[7 + i].set(c.r, c.g, c.b, 1)
        } else shared.colors.value[7 + i].set(5, 0.17, 0.024, 1)
      } else shared.colors.value[7 + i].set(0, 0, 0, 1)
    }
    return result
  }
  const doors = [...(optics.gates || []), exit]
  for (const door of doors) door.opening = 0
  function tick(dt) {
    for (const a of doors) {
      a.opening = T.MathUtils.clamp(a.opening + dt * (a.open ? 1 : -1) * 0.92, 0, 1)
      a.door.matrix.elements[13] = a.closed + a.height * T.MathUtils.smoothstep(a.opening, 0, 1)
      a.door.matrixWorldNeedsUpdate = true
    }
  }
  room.refresh = refresh
  room.tickDoor = tick
  room.doorMoving = () => doors.some((a) => a.opening !== Number(a.open))
  refresh()
}
