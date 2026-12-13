import * as T from 'three'
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js'

const vertexShader = /* glsl */ `
  varying vec2 v;
  void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}
`
const depth = /* glsl */ `
  varying vec2 v;
  uniform highp sampler2D zBuffer;
  uniform vec2 pixel,planes;
  float distanceAt(vec2 uv) {
    float z=texture2D(zBuffer,uv).r;
    return planes.x*planes.y/(planes.y-z*(planes.y-planes.x));
  }
`

// Recover a view-space normal from the shorter depth differences. Sampling
// across both sides of a silhouette would paint a dark outline on the wall.
const occlusion =
  depth +
  /* glsl */ `
  uniform vec2 slope;
  vec3 pointAt(vec2 uv){
    return vec3((uv*2.-1.)*slope,-1.)*distanceAt(uv);
  }
  vec3 tangentAt(vec3 p,vec2 offset){
    vec3 a=p-pointAt(v-offset), b=pointAt(v+offset)-p;
    return abs(a.z)<abs(b.z)?a:b;
  }
  void main(){
    vec3 p=pointAt(v);
    vec3 normal=normalize(cross(tangentAt(p,vec2(pixel.x,0.)),tangentAt(p,vec2(0.,pixel.y))));
    float angle=6.283185*fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))));
    vec2 dir=vec2(cos(angle),sin(angle));
    const float radius=.39;
    vec2 rangeUV=.5*radius/(slope*max(-p.z,1.1));
    float sum=0.;
    for(int i=0;i<TAPS;i++){
      dir=mat2(-.73737,.67549,-.67549,-.73737)*dir;
      vec2 uv=v+rangeUV*dir*((float(i)+.75)/float(TAPS));
      vec3 delta=pointAt(uv)-p;
      float d2=dot(delta,delta);
      float facing=dot(normal,delta)*inversesqrt(max(d2,1e-6));
      sum+=max(0.,facing-.08)*max(0.,1.-d2/(radius*radius));
    }
    float shade=min(.8,3.8*sum/float(TAPS));
    gl_FragColor=vec4(shade,min(-p.z/32.,1.),0.,1.);
  }`

const reduce = /* glsl */ `
  varying vec2 v;
  uniform sampler2D source;
  uniform vec2 stepUV;
  void main(){
    vec2 d=stepUV;
    vec3 c=(texture2D(source,v+vec2(-d.x,d.y)).rgb+texture2D(source,v+d).rgb+
            texture2D(source,v-d).rgb+texture2D(source,v+vec2(d.x,-d.y)).rgb)*.25;
    #ifdef PREFILTER
      float peak=max(c.r,max(c.b,c.g));
      c*=smoothstep(.31,1.14,peak);
    #endif
    gl_FragColor=vec4(c,1.);
  }`

const composite =
  depth +
  /* glsl */ `
  uniform sampler2D source,smallGlow,midGlow,wideGlow,shade;
  uniform float power,transit,pulse;
  float contact(vec2 uv){
    float z=distanceAt(uv);
    float total=.001,result=0.;
    for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){
      vec2 tap=texture2D(shade,uv+vec2(float(i),float(j))*pixel*2.).rg;
      float weight=1./(1.+abs(tap.g*32.-z)*10.);
      result+=weight*tap.r;
      total+=weight;
    }
    return result/total;
  }
  vec3 halo(sampler2D image, vec2 uv, vec2 d){
    return (texture2D(image,uv+vec2(-d.x,d.y)).rgb+texture2D(image,uv+d).rgb+
            texture2D(image,uv-d).rgb+texture2D(image,uv+vec2(d.x,-d.y)).rgb)*.25;
  }
  vec3 filmic(vec3 c){
    // ACES approximation with a gentle toe to retain dark metal detail.
    return clamp((c*(2.51*c+.08))/(c*(2.43*c+.59)+.14),0.,1.);
  }
  void main(){
    vec2 d=v-.5;
    float radius=dot(d,d);
    vec2 q=v+d*transit*(radius-.45)*.26;
    vec3 c=texture2D(source,q).rgb;
    float fringe=.025*transit+.002*max(0.,1.-power);
    if(fringe>.0001){
      c.r=texture2D(source,q+d*fringe).r;
      c.b=texture2D(source,q-d*fringe).b;
    }
    float bright=max(c.r,max(c.g,c.b));
    c*=1.-contact(q)*(1.-smoothstep(.23,.9,bright))*(1.-transit);
    vec3 glow=halo(smallGlow,q,pixel*2.)*.38+halo(midGlow,q,pixel*5.)*.32+
              halo(wideGlow,q,pixel*13.)*.4;
    c+=glow*GLOW;
    c*=1.09-(1.14+.22*pulse)*radius;
    c=filmic(max(c-.0015,0.));
    // FXAA operates on display-referred luminance. Encode only here.
    gl_FragColor=sRGBTransferOETF(vec4(c,1.));
  }`

export function screen(renderer, shared, mobile) {
  const hdr =
    renderer.extensions.has('EXT_color_buffer_float') ||
    renderer.extensions.has('EXT_color_buffer_half_float')
  const type = hdr ? T.HalfFloatType : T.UnsignedByteType
  const sceneBuffer = new T.WebGLRenderTarget(1, 1, { type, depthTexture: new T.DepthTexture(1, 1) })
  const shade = new T.WebGLRenderTarget(1, 1, { depthBuffer: false, format: T.RGFormat })
  const glows = [2, 4, 8, 16].map(() => new T.WebGLRenderTarget(1, 1, { type, depthBuffer: false }))
  const display = new T.WebGLRenderTarget(1, 1, { depthBuffer: false })
  const cam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2))
  const pass = (fragmentShader, uniforms, defines = {}) =>
    new T.ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms,
      defines,
      depthTest: false,
      depthWrite: false,
    })
  const common = {
    zBuffer: { value: sceneBuffer.depthTexture },
    planes: { value: new T.Vector2() },
    pixel: { value: new T.Vector2() },
  }
  const ao = pass(
    occlusion,
    { ...common, slope: { value: new T.Vector2() } },
    { TAPS: mobile ? 8 : 14 },
  )
  const blur = glows.map((_, i) =>
    pass(
      reduce,
      {
        source: { value: (i ? glows[i - 1] : sceneBuffer).texture },
        stepUV: { value: new T.Vector2() },
      },
      i === 0 ? { PREFILTER: 1 } : {},
    ),
  )
  const grade = pass(
    composite,
    {
      ...common,
      power: shared.power,
      pulse: shared.pulse,
      transit: shared.transit,
      source: { value: sceneBuffer.texture },
      shade: { value: shade.texture },
      smallGlow: { value: glows[1].texture },
      midGlow: { value: glows[2].texture },
      wideGlow: { value: glows[3].texture },
    },
    { GLOW: hdr ? 0.38 : 0.93 },
  )
  const aa = new T.ShaderMaterial({
    ...FXAAShader,
    uniforms: {
      resolution: common.pixel,
      tDiffuse: { value: display.texture },
    },
    depthTest: false,
    depthWrite: false,
  })
  function draw(material, target) {
    quad.material = material
    renderer.setRenderTarget(target)
    renderer.render(quad, cam)
  }
  return {
    resize(w, h) {
      sceneBuffer.setSize(w, h)
      display.setSize(w, h)
      common.pixel.value.set(1 / w, 1 / h)
      shade.setSize(Math.ceil(w / 2), Math.ceil(h / 2))
      glows.forEach((g, i) => {
        const src = i ? glows[i - 1] : sceneBuffer
        g.setSize(Math.ceil(src.width / 2), Math.ceil(src.height / 2))
        blur[i].uniforms.stepUV.value
          .setScalar(i ? 0.85 : 0.5)
          .divide(new T.Vector2(src.width, src.height))
      })
    },
    render(scene, camera) {
      const proj = camera.projectionMatrix.elements
      ao.uniforms.slope.value.set(1 / proj[0], 1 / proj[5])
      common.planes.value.set(camera.near, camera.far)
      renderer.setRenderTarget(sceneBuffer)
      renderer.render(scene, camera)
      draw(ao, shade)
      glows.forEach((g, i) => draw(blur[i], g))
      draw(grade, display)
      draw(aa, null)
    },
  }
}
