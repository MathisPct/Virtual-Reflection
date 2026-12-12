import * as T from 'three'

const vertex = /* glsl */ `
varying vec3 wp, norm;
varying vec2 tex;
void main(){
  mat4 m=modelMatrix;
  #ifdef USE_INSTANCING
    m*=instanceMatrix;
  #endif
  vec4 p=m*vec4(position,1.);
  wp=p.xyz;
  mat3 basis=mat3(m);
  norm=normalize(basis*(normal/vec3(dot(basis[0],basis[0]),dot(basis[1],basis[1]),dot(basis[2],basis[2]))));
  tex=uv;
  gl_Position=projectionMatrix*viewMatrix*p;
}`

const fragment = /* glsl */ `
varying vec3 wp,norm;
varying vec2 tex;
uniform sampler2D albedo,bump;
uniform samplerCube probe;
uniform vec3 tint,emission,departure;
uniform float metal,power,transit,time,fog;
uniform vec4 lights[8],colors[8];
float hash(vec2 p){return fract(sin(dot(mod(p,1000.),vec2(12.9898,78.233)))*43758.5453);}
vec3 bumped(vec3 n,vec3 p,vec2 uv){
  vec3 dx=dFdx(p),dy=dFdy(p);
  vec2 s=dFdx(uv),t=dFdy(uv);
  vec3 a=cross(dy,n),b=cross(n,dx);
  vec3 u=a*s.x+b*t.x,v=a*s.y+b*t.y;
  vec3 map=texture2D(bump,uv).xyz*2.-1.;
  float scale=inversesqrt(max(max(dot(u,u),dot(v,v)),.00000000001));
  return normalize(n*max(.4,map.z)+scale*(u*map.x+v*map.y)*1.3);
}
void main(){
  vec3 view=cameraPosition-wp;
  float dist=length(view);
  vec3 eye=normalize(view);
  vec3 n=normalize(norm);
  if(!gl_FrontFacing)n=-n;
  vec3 base=tint;
  #ifdef TEXTURED
    base*=texture2D(albedo,tex).rgb;
    n=bumped(n,wp,tex);
  #endif
  float fres=pow(max(0.,1.-abs(dot(n,eye))),3.);
  vec3 diff=vec3(.11,.155,.19)*(.84+n.y*.25);
  vec3 spec=vec3(.02,.07,.08)*fres;
  for(int i=0;i<8;i++){
    vec3 l=lights[i].xyz-wp;
    float d=length(l);
    l/=max(d,.001);
    float fall=pow(max(0.,1.-d/lights[i].w),2.);
    float lit=max(0.,dot(n,l));
    vec3 light=colors[i].rgb*fall;
    diff+=light*(lit+.085);
    float shine=max(dot(n,normalize(l+eye)),0.);
    spec+=light*(pow(shine,34.)*.22+pow(shine,118.)*1.35)*lit;
  }
  vec3 color=power*(base*diff+spec*(.2+.65*metal))+emission*power;
  #ifdef MIRROR
    vec3 r=reflect(-eye,n);
    vec3 env=textureCube(probe,vec3(-r.x,r.yz)).rgb;
    float glint=pow(.5+.5*sin(r.x*9.+r.y*8.),12.);
    color=env*vec3(.64,.85,1.3)+(.1+fres)*vec3(.26,.65,.95)+spec*.13+vec3(.05,.13,.22)*glint;
  #endif
  color=mix(color,vec3(.01,.026,.037),1.-exp(-dist*fog));
  if(transit>.001){
    vec3 w=wp*2.;
    vec3 grid=abs(fract(w-.5)-.5)/max(fwidth(w),vec3(.001));
    vec3 lines=(1.-smoothstep(vec3(0.),vec3(1.25),grid))*(1.-abs(norm));
    vec2 cell=vec2(w.x+w.z,w.y)*vec2(3.,2.);
    cell.y+=time*(2.+hash(vec2(floor(cell.x),0.))*6.);
    float glyph=step(.73,hash(floor(cell)))*step(.46,hash(floor(cell*vec2(4.,6.))))*step(.22,fract(cell.x));
    float wave=smoothstep(-1.,1.,transit*36.-length(wp-departure));
    vec3 data=vec3(1.,.165,.027)*(.11+max(lines.x,max(lines.y,lines.z))*.88+glyph+fres);
    color=mix(color,color*.16+data,wave*min(transit*2.,1.));
  }
  gl_FragColor=vec4(color,1.);
  #include <colorspace_fragment>
}`

export async function makeMaterials() {
  const textures = {}
  await Promise.all(
    [20, 47, 10].map(async (id) => {
      const images = await Promise.all(
        ['Diffuse', 'Normal'].map((k) => new T.TextureLoader().loadAsync('./' + id + k + '.webp')),
      )
      for (const t of images) {
        t.wrapS = t.wrapT = T.RepeatWrapping
        t.flipY = false
        t.anisotropy = 4
      }
      images[0].colorSpace = T.SRGBColorSpace
      textures[id] = images
    }),
  )
  const vecs = () => ({ value: Array.from({ length: 8 }, () => new T.Vector4(0, 0, 0, 1)) })
  const shared = {
    lights: vecs(),
    colors: vecs(),
    power: { value: 1 },
    pulse: { value: 0 },
    time: { value: 0 },
    fog: { value: 0.017 },
    transit: { value: 0 },
    departure: { value: new T.Vector3() },
  }
  const shader = (id, color, metal = 1, emission = 0) =>
    new T.ShaderMaterial({
      vertexShader: vertex,
      fragmentShader: fragment,
      side: T.DoubleSide,
      defines: id ? { TEXTURED: 1 } : {},
      uniforms: {
        ...shared,
        tint: { value: new T.Color(color) },
        metal: { value: metal },
        emission: { value: new T.Color(emission) },
        albedo: { value: textures[id]?.[0] },
        bump: { value: textures[id]?.[1] },
      },
    })
  const mats = {
    High_tech: shader(47, 0xeee9e5),
    Wall: shader(20, 0xffece3),
    Floor_Tile: shader(47, 0xd1d7df),
    'Dark metal plates': shader(47, 0x899aa7),
    'Plastic black': shader(null, 0x11151e, 0.25),
    'Material.002': shader(10, 0xa9bbc0),
    Copper: shader(null, 0xb05534),
    Glowing: shader(null, 0, 0, 0xb9ffff),
    Glass: new T.MeshBasicMaterial({
      color: 0x47cfde,
      transparent: true,
      opacity: 0.13,
      depthWrite: false,
    }),
    'Material.001': shader(null, 0x63acbe, 1, 0x295470),
  }
  const probe = await new T.CubeTextureLoader()
    .setPath('./probe/')
    .loadAsync(['px.jpg', 'nx.jpg', 'py.jpg', 'ny.jpg', 'pz.jpg', 'nz.jpg'])
  probe.colorSpace = T.SRGBColorSpace
  mats['Material.001'].defines.MIRROR = 1
  mats['Material.001'].uniforms.probe = { value: probe }
  function lightRoom(level) {
    const lamps = level.lights
      .filter((l) => l[4] === 2)
      .sort((a, b) => a[2] - b[2])
      .slice(0, 6)
    lamps.forEach(([m, c, p, r], i) => {
      shared.lights.value[i].set(m[3], m[7], m[11], Math.max(7, r * 1.3))
      shared.colors.value[i].set(...c.map((x) => Math.pow(x, 2.4) * Math.min(p, 8) * 0.81), 1)
    })
    for (let i = lamps.length; i < 8; i++) shared.colors.value[i].set(0, 0, 0, 1)
  }
  return { mats, shader, shared, lightRoom }
}
