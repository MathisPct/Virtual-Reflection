import * as T from 'three'
import { lightRoom } from './lighting.js'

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
uniform sampler2D albedo,bump,finish;
uniform highp sampler3D fixtures;
uniform vec3 gridOrigin,gridSize,gridTint,haze;
uniform bool fogSquared;
uniform vec3 tint,emission,departure;
uniform float metal,power,transit,time,fog;
uniform vec4 lights[12],colors[12],spots[7];
float hash(vec2 p){return fract(sin(dot(mod(p,1000.),vec2(12.9898,78.233)))*43758.5453);}
vec3 bumped(vec3 n,vec3 p,vec2 uv,vec3 map){
  vec3 dx=dFdx(p),dy=dFdy(p);
  vec2 s=dFdx(uv),t=dFdy(uv);
  vec3 a=cross(dy,n),b=cross(n,dx);
  vec3 u=a*s.x+b*t.x,v=a*s.y+b*t.y;

  float scale=inversesqrt(max(max(dot(u,u),dot(v,v)),.00000000001));
  return normalize(n*max(.4,map.z)+scale*(u*map.x-v*map.y)*1.22);
}
// A broad highlight underneath the sharper, worn metal coat.
vec3 illuminate(vec3 l,vec3 n,vec3 eye,vec3 base,float gloss,float rim){
  float nl=max(0.,dot(n,l));
  vec3 h=l+eye;
  float nh=clamp(dot(n,h*inversesqrt(max(dot(h,h),.00001))),0.,1.);
  float sheen=pow(nh,16.)*.16+pow(nh,mix(28.,144.,gloss))*(.25+gloss*1.5);
  return base*(nl+.055)+sheen*(.12+.88*metal)*(.82+rim)*nl;
}
void main(){
  vec3 view=cameraPosition-wp;
  float dist=length(view);
  vec3 eye=normalize(view);
  vec3 n=normalize(norm);
  if(!gl_FrontFacing)n=-n;
  vec3 base=tint;
  float gloss=.52;
  #ifdef TEXTURED
    base*=texture2D(albedo,tex).rgb;
    vec3 map=texture2D(bump,tex).xyz*2.-1.;
    n=bumped(n,wp,tex,map);
    gloss=clamp(texture2D(finish,tex).r*1.65,.12,.88);
    // Reduce subpixel sparkle on distant bevels.
    vec3 footprint=fwidth(map);
    gloss/=1.+.38*dot(footprint,footprint);
  #endif
  float fres=pow(max(0.,1.-abs(dot(n,eye))),3.);
  vec3 ambient=mix(vec3(.053,.044,.059),vec3(.125,.138,.17),.5+.5*n.y);
  vec3 color=base*ambient+vec3(.031,.057,.06)*fres*metal;
  vec4 fill=texture(fixtures,(wp-gridOrigin)/gridSize);
  if(fill.a>0.) {
    vec3 l=fill.rgb*2.-1.;
    float alignment=clamp(length(l),.01,1.);
    l/=alignment;
    vec3 diffuse=base*.42;
    color+=gridTint*(4.2*fill.a*fill.a)*mix(diffuse,illuminate(l,n,eye,base,gloss*.65,fres),alignment);
  }
  for(int i=0;i<7;i++){
    vec3 l=lights[i].xyz-wp;
    float d2=dot(l,l), r=lights[i].w*1.25;
    if(d2>=r*r)continue;
    l*=inversesqrt(max(d2,.00001));
    float a=1.-d2/(r*r);
    float fall=a*a/(1.+.19*d2);
    if(spots[i].w>0.)fall*=smoothstep(spots[i].w,colors[i].w,dot(-l,spots[i].xyz));
    color+=colors[i].rgb*fall*illuminate(l,n,eye,base,gloss,fres);
  }
  for(int i=7;i<12;i++){
    vec3 delta=lights[i].xyz-wp;
    float d2=dot(delta,delta);
    float pool=max(0.,1.-d2*1.12);
    color+=colors[i].rgb*(base+.055)*pool*pool/(1.+d2*21.);
  }
  float depth=max(0.,dist-2.5)*fog;
  float mist=1.-exp(-(fogSquared?depth*depth:depth));
  vec3 radiance=emission;
  #ifdef LENS
    float front=clamp(dot(n,eye),0.,1.);
    vec3 shine=reflect(-eye,n);
    float glint=pow(max(0.,dot(shine,normalize(vec3(-.4,.75,.6)))),36.);
    radiance*=.18+1.6*pow(front,2.);
    radiance+=vec3(.85,.96,1.)*glint*1.35;
  #endif
  color=power*(mix(color,haze,mist*smoothstep(0.,.51,depth))+radiance*(1.-mist*.68));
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
  const [trim, wall] = await Promise.all(
    [32, 37].map((id) => new T.TextureLoader().loadAsync('./' + id + 'Specular.webp')),
  )
  await Promise.all(
    [20, 47, 10].map(async (id) => {
      const images = await Promise.all(
        ['Diffuse', 'Normal'].map((k) => new T.TextureLoader().loadAsync('./' + id + k + '.webp')),
      )
      images.push(id === 20 ? wall : trim)
      for (const t of images) {
        t.wrapS = t.wrapT = T.RepeatWrapping
        t.flipY = false
        // Avoid invalid anisotropic samples on degenerate UVs in WebKit.
        // A NaN in the HDR target would propagate across the whole glow.
        t.minFilter = T.LinearMipmapLinearFilter
      }
      images[0].colorSpace = T.SRGBColorSpace
      textures[id] = images
    }),
  )
  const vecs = (length = 12) => ({ value: Array.from({ length }, () => new T.Vector4(0, 0, 0, 1)) })
  const shared = {
    lights: vecs(),
    colors: vecs(),
    spots: vecs(7),
    fixtures: { value: null },
    gridOrigin: { value: new T.Vector3() },
    gridSize: { value: new T.Vector3() },
    gridTint: { value: new T.Color() },
    haze: { value: new T.Color() },
    fogSquared: { value: false },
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
        finish: { value: textures[id]?.[2] },
      },
    })
  const mats = {
    High_tech: shader(47, 0xeee9e5),
    Wall: shader(20, 0xfff1e8),
    Floor_Tile: shader(47, 0xb6afb0),
    'Dark metal plates': shader(47, 0x947370),
    'Plastic black': shader(null, 0x11151e, 0.25),
    'Material.002': shader(10, 0xa9bbc0),
    Copper: shader(null, 0xb05534),
    Recessed: shader(null, 0, 0, 0xa2d0d2),
    Glowing: shader(null, 0, 0, 0xb9ffff),
    Glass: new T.ShaderMaterial({
      vertexShader: vertex,
      fragmentShader: /* glsl */ `
        varying vec3 wp,norm;
        uniform float power;
        void main(){
          vec3 n=normalize(norm);
          vec3 eye=normalize(cameraPosition-wp);
          float rim=pow(1.-clamp(abs(dot(n,eye)),0.,1.),2.);
          vec3 r=reflect(-eye,n);
          float strip=pow(max(0.,1.-abs(r.y-.67)),36.);
          vec3 tint=vec3(.03,.31,.38)+rim*vec3(.13,.5,.5)+strip*.85;
          gl_FragColor=vec4(tint*power,.075+rim*.36+strip*.34);
        }`,
      uniforms: { power: shared.power },
      transparent: true,
      depthWrite: false,
    }),
  }
  // Tinted filter panes: coloured glass that stays readable through the haze.
  const tint = (color) =>
    new T.ShaderMaterial({
      vertexShader: vertex,
      fragmentShader: /* glsl */ `
        varying vec3 wp,norm;
        uniform vec3 tint;
        uniform float power;
        void main(){
          vec3 n=normalize(norm);
          vec3 eye=normalize(cameraPosition-wp);
          float rim=pow(1.-clamp(abs(dot(n,eye)),0.,1.),2.);
          gl_FragColor=vec4(tint*(.55+rim*1.2)*power,.34+rim*.4);
        }`,
      uniforms: { power: shared.power, tint: { value: new T.Color(color).convertSRGBToLinear() } },
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
    })
  return {
    mats,
    shader,
    shared,
    tint,
    lightRoom: (level, models) => lightRoom(level, shared, models),
  }
}
