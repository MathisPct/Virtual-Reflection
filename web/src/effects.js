import * as T from 'three'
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
    color: 0xff3208,
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
  })
  const rod = new T.CylinderGeometry(1, 1, 1, 8)
  const layers = [
    [0.015, 0xffeee0, 1],
    [0.028, 0xff2103, 0.95],
    [0.062, 0xff1600, 0.3],
    [0.118, 0xff3000, 0.085],
  ]
  const surfaces = layers.map(
    ([, color, opacity]) =>
      new T.MeshBasicMaterial({
        color,
        opacity,
        transparent: true,
        blending: T.AdditiveBlending,
        depthWrite: false,
      }),
  )
  const beams = []
  function segment() {
    const group = new T.Group()
    surfaces.forEach((m, i) => {
      const part = new T.Mesh(rod, m)
      const radius = layers[i][0]
      part.scale.set(radius, 1, radius)
      group.add(part)
    })
    const hit = new T.Sprite(glow)
    hit.scale.setScalar(1.05)
    scene.add(group, hit)
    return { group, hit }
  }
  return (points) => {
    for (const s of beams) s.group.visible = s.hit.visible = false
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1],
        b = points[i],
        d = b.clone().sub(a)
      const { group, hit } = beams[i - 1] ?? (beams[i - 1] = segment())
      group.visible = hit.visible = true
      group.position.copy(a).lerp(b, 0.5)
      group.scale.y = d.length()
      group.quaternion.setFromUnitVectors(up, d.normalize())
      hit.position.copy(b).addScaledVector(d, -0.035)
    }
  }
}

export function decorate(room, optics, palette) {
  const { scene, actors, shared } = room
  const edge = new T.LineBasicMaterial({ color: 0xbdfbff })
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
      const outline = new T.LineSegments(new T.EdgesGeometry(a.prism.geometry, 25), edge)
      a.prism.add(outline)
      // The Unity prefab overrides the FBX face with Wall.mat. Laser bounces
      // depend only on the prism geometry in optics.js.
      a.prism.material = palette.mats.Wall
    }
    if (a.movable !== undefined) {
      a.focus = new T.Mesh(focusGeometry, selection)
      a.focus.visible = false
      a.focus.position.y = a.matrix[7] > 7 ? -1.8 : 0.35
      a.root.add(a.focus)
      const shadow = new T.Mesh(shadowGeo, shadowMat)
      shadow.position.y = 0.118 - a.root.position.y
      if (a.movable) a.root.add(shadow)
    }
    if (a.type === 'receiver') {
      const ring = new T.Mesh(new T.TorusGeometry(4.5, 0.36, 8, 36).rotateX(Math.PI / 2), a.indicator)
      ring.matrix.copy(matrix(a.sensor))
      ring.matrixAutoUpdate = false
      scene.add(ring)
    }
    if (a.type === 'exit') {
      a.closed = a.door.matrix.elements[13]
      a.height = (6.19 * Math.abs(a.door.matrix.elements[5])) / 1.07195
    }
  }
  const beam = createBeam(scene)
  const exit = actors.find((a) => a.type === 'exit')
  function refresh() {
    scene.updateMatrixWorld(true)
    const result = optics.update()
    room.result = result
    beam(result.points)
    for (const a of [...optics.mirrors, optics.receiver]) {
      a.indicator.uniforms.emission.value.set(result.lit.has(a) ? 0x23ffe6 : 0xff3009).multiplyScalar(2)
    }
    palette.mats.Glowing.uniforms.emission.value
      .set(result.unlocked ? 0x34ffe6 : 0x83f4ff)
      .multiplyScalar(result.unlocked ? 2.4 : 1.55)
    for (const [i, p] of [result.points[1], result.points.at(-1)].entries()) {
      shared.lights.value[6 + i].set(p.x, p.y, p.z, 2.7)
      shared.colors.value[6 + i].set(4, 0.13, 0.025, 1)
    }
    return result
  }
  let opening = 0
  function tick(dt) {
    opening = T.MathUtils.clamp(opening + dt * (room.result.unlocked ? 1 : -1) * 0.92, 0, 1)
    exit.door.matrix.elements[13] = exit.closed + exit.height * T.MathUtils.smoothstep(opening, 0, 1)
    exit.door.matrixWorldNeedsUpdate = true
  }
  room.refresh = refresh
  room.tickDoor = tick
  room.doorMoving = () => opening !== (room.result.unlocked ? 1 : 0)
  refresh()
}

// A quarter-size light buffer keeps the fluorescent halo affordable on phones.
export function screen(renderer, shared) {
  const target = new T.WebGLRenderTarget(1, 1, { depthBuffer: true })
  const blur = new T.WebGLRenderTarget(1, 1, { depthBuffer: false })
  const cam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2))
  const make = (fragmentShader) =>
    new T.ShaderMaterial({
      uniforms: {
        source: { value: target.texture },
        glow: { value: blur.texture },
        size: { value: new T.Vector2() },
        ...shared,
      },
      vertexShader: `varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}`,
      fragmentShader:
        `varying vec2 v;uniform sampler2D source,glow;uniform vec2 size;uniform float time,transit,power,pulse;` +
        fragmentShader,
    })
  const down = make(`void main(){
    vec3 col=vec3(0.);
    for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){
      vec3 c=texture2D(source,v+vec2(float(i),float(j))*1.6/size).rgb;
      col+=c*smoothstep(.38,.95,max(c.r,max(c.b,c.g)));
    }
    gl_FragColor=vec4(col/9.,1.);
  }`)
  const final = make(`
    float noise(vec2 p){return fract(52.982*fract(dot(p,vec2(.06711,.005837))));}
    void main(){
      vec2 d=v-.5;
      float radius=dot(d,d);
      vec2 q=v+d*transit*(radius-.45)*.26;
      vec2 shift=(.00065+.025*transit+.002*max(0.,1.-power))*d;
      vec3 c=vec3(texture2D(source,q+shift).r,texture2D(source,q).g,texture2D(source,q-shift).b);
      vec3 b=texture2D(glow,q).rgb*.25;
      for(int i=0;i<8;i++){
        float a=float(i)*.7854;
        vec2 delta=vec2(cos(a),sin(a))/size;
        b+=texture2D(glow,q+delta*5.).rgb*.06+texture2D(glow,q+delta*15.).rgb*.036;
      }
      c=(max(c-.007,0.)+b*.83)*(1.12-(.98+.20*pulse)*radius);
      c*=1.-.035*sin(v.y*size.y*3.1416);
      c+=(noise(gl_FragCoord.xy+fract(time)*147.)-.5)*.016;
      gl_FragColor=vec4(c,1.);
      #include <colorspace_fragment>
    }`)
  return {
    resize(w, h) {
      target.setSize(w, h)
      blur.setSize(Math.ceil(w / 4), Math.ceil(h / 4))
      for (const m of [down, final]) m.uniforms.size.value.set(w, h)
    },
    render(scene, camera) {
      renderer.setRenderTarget(target)
      renderer.render(scene, camera)
      quad.material = down
      renderer.setRenderTarget(blur)
      renderer.render(quad, cam)
      renderer.setRenderTarget(null)
      quad.material = final
      renderer.render(quad, cam)
    },
  }
}
