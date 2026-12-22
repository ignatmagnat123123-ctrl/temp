import * as T from "three";
import {
  PANE,
  JOINERY,
  glazing,
  streetReflection,
  room,
  porch,
  isDwelling,
} from "./housing.js";
import { architecture } from "../architecture.js";
import { materials as studyMaterials } from "../materials.js";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";

// Palette entries are in display space. Distances and UVs are in metres.
const PLAIN = 0,
  BRICK = 1,
  STONE = 2,
  LAP = 3,
  SHINGLE = 4,
  MEMBRANE = 5,
  GLASS = 6,
  PANEL = 7,
  SHOP = 8;
const materialTags = new Set([
  "w303564622",
  "w303564624",
  "w332899385",
  "w332899386",
]);
const levels = {
  w303564622: 2,
  w303564624: 2,
  w303564639: 1,
  w332899385: 2,
  w332899386: 2,
  w332899392: 2,
  w332901765: 2,
  w332905543: 1,
  w1410934944: 4,
};
const brick = [
  0x9a5d44, 0x844b3b, 0x985444, 0xb28764, 0xaa7652, 0x7f5244, 0xb79a7a,
];
const boards = [
  0xe6dfc9, 0x9fae99, 0xb0bec3, 0xe6cc94, 0x758890, 0xebdfcc, 0xa69d89,
  0xcac1b2, 0x72817a,
];
const tiles = [0x635e59, 0x545154, 0x736356, 0x605854, 0x55595a, 0x7a7064];
const beige = 0xdcc6a3,
  frame = 0x332e28,
  white = 0xebe6d7;
const landmark = "w79236579";
function distanceSq(x, z, a, b) {
  const dx = b[0] - a[0],
    dz = b[1] - a[1];
  const t = T.MathUtils.clamp(
    ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1),
    0,
    1,
  );
  return (x - a[0] - t * dx) ** 2 + (z - a[1] - t * dz) ** 2;
}
function profile(b, index, roads) {
  const seed = (Number(b.id.slice(1)) * 16807) % 2147483647;
  const pick = (list, n = 0) => list[Math.floor(seed / (n + 1)) % list.length];
  const peak = b.parts.reduce((a, p) => (a.h > p.h ? a : p));
  const ring = b.rings[0],
    x = ring.reduce((s, p) => s + p[0], 0) / ring.length,
    z = ring.reduce((s, p) => s + p[1], 0) / ring.length;
  const canopy = b.kind === "roof";
  const garage =
    ["garage", "shed"].includes(b.kind) ||
    (b.kind === "yes" && b.area < 77 && peak.h < 6);
  const church =
    b.kind === "church" || /Church|House of Hope|River of Life/.test(b.name);
  const shop =
    !garage &&
    !church &&
    !canopy &&
    (["commercial", "retail"].includes(b.kind) ||
      (Math.abs(z - 89) < 47 &&
        !["apartments", "residential", "house"].includes(b.kind) &&
        b.area > 90));
  const home =
    !shop &&
    !church &&
    !canopy &&
    !garage &&
    b.area < 360 &&
    b.kind !== "apartments" &&
    peak.h < 13;
  const hero = b.id === landmark;
  const fabric =
    church || canopy
      ? STONE
      : materialTags.has(b.id) || shop
        ? BRICK
        : (home || garage) && seed % 4 !== 0
          ? LAP
          : BRICK;
  const tint = hero
    ? 0x9b593f
    : fabric === BRICK
      ? pick(brick, 1)
      : fabric === STONE
        ? 0xc1aa88
        : pick(boards, 2);
  const outer = b.rings.flatMap((r) =>
    r.map((a, i) => [a, r[(i + 1) % r.length]]),
  );
  const sides = [];
  for (const p of b.parts) {
    const eave = Math.min(...p.faces.flat(2).map((v) => v[2]));
    const floors =
      levels[b.id] ||
      (garage || church || hero
        ? 1
        : Math.max(1, Math.floor((eave + 0.47) / (shop ? 3.96 : 3.12))));
    for (const face of p.faces)
      face.forEach((r, j) => {
        const reverse =
          T.ShapeUtils.isClockWise(r.map((v) => new T.Vector2(v[0], v[1]))) !==
          (j === 0);
        r.forEach((v, i) => {
          if (!v[3]) return;
          let a = v,
            d = r[(i + 1) % r.length];
          if (reverse) [a, d] = [d, a];
          const length = Math.hypot(d[0] - a[0], d[1] - a[1]);
          if (length < 0.001) return;
          const u = (d[0] - a[0]) / length,
            w = (d[1] - a[1]) / length;
          const cx = (a[0] + d[0]) / 2,
            cz = (a[1] + d[1]) / 2;
          const exterior = outer.some(
            ([m, n]) => distanceSq(cx, cz, m, n) < 0.0025,
          );
          sides.push({
            a,
            d,
            cx,
            cz,
            u,
            w,
            length,
            exterior,
            flat: p.roof === "flat",
            floors,
            eave,
          });
        });
      });
  }
  // Prefer street-facing long edges. Alley access is more useful for garages.
  let front,
    score = -Infinity;
  for (const s of sides) {
    if (!s.exterior || s.length < 1.6) continue;
    let dist = 90;
    for (const [a, d, service] of roads) {
      if (service && !garage) continue;
      const dx = d[0] - a[0],
        dz = d[1] - a[1];
      if (Math.abs(s.u * dx + s.w * dz) < 0.7 * Math.hypot(dx, dz)) continue;
      if ((a[1] - s.cz) * s.u - (a[0] - s.cx) * s.w < 0) continue;
      dist = Math.min(dist, Math.sqrt(distanceSq(s.cx, s.cz, a, d)));
    }
    const rank =
      Math.min(18, s.length) -
      dist * 0.54 +
      (hero && s.u < -0.9 && s.cz < 104 ? 120 : 0);
    if (rank > score) {
      score = rank;
      front = s;
    }
  }
  front ||= sides.reduce((a, s) => (a.length > s.length ? a : s));
  return {
    b,
    index,
    x,
    z,
    canopy,
    garage,
    church,
    shop,
    home,
    hero,
    seed,
    pick,
    fabric,
    tint,
    front,
    sides,
    peak,
    note: hero
      ? "Витрины по фото JLL · упрощённо"
      : materialTags.has(b.id)
        ? "Кирпич по OSM · окна типовые"
        : canopy
          ? "Типовой навес"
          : "Типовой фасад · " +
            { 1: "кирпич", 2: "камень", 3: "сайдинг" }[fabric],
  };
}

const shadowSize = 3072;
export const sunShader = `
 uniform float sunlight;
 uniform mat4 shadowView;
 uniform sampler2D shadowMapLocal;
 float visibility(vec3 n,vec3 pos){
    if(sunlight<.5)return 1.;
    vec3 sc=(shadowView*vec4(pos+.028*n,1.)).xyz*.5+.5;
    float margin=max(abs(sc.x-.5),abs(sc.y-.5));
    if(margin>.498)return 1.;
    float sum=0.;
    for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){
      sum+=step(sc.z-.000116,texture2D(shadowMapLocal,sc.xy+vec2(float(i),float(j))/${shadowSize}.).r);
    }
    return mix(sum/9.,1.,smoothstep(.41,.498,margin));
 }
`;

// Instanced crowns, trunks and street furniture share the buildings' light-space depth.
function lightInstances(mat, uniforms, leaves) {
  mat.onBeforeCompile = (program) => {
    Object.assign(program.uniforms, uniforms);
    program.vertexShader =
      "varying vec3 worldPoint,plantNormal;\n" +
      program.vertexShader.replace(
        "#include <project_vertex>",
        `
    plantNormal=mat3(modelMatrix)*mat3(instanceMatrix)*normal;
    worldPoint=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;
    #include <project_vertex>`,
      );
    program.fragmentShader =
      sunShader +
      "varying vec3 worldPoint,plantNormal;\n" +
      program.fragmentShader
        .replace(
          "#include <opaque_fragment>",
          `
    if(!isOrthographic){
      float sunlit=visibility(vec3(0.,1.,0.),worldPoint);
      ${
        leaves
          ? `
        vec3 sunDir=normalize(vec3(-.68,1.,.46));
        vec3 V=normalize(cameraPosition-worldPoint);
        vec3 canopy=normalize(plantNormal);
        float through=pow(max(0.,-dot(V,sunDir)),2.4);
        float spread=.69+.43*abs(dot(canopy,sunDir));
        float vein=clamp(2.4*sampledDiffuseColor.g-.46,0.,1.);
        float scatter=(.093+.84*through)*(.28+.72*sunlit)*vein;
        outgoingLight*=vec3(.905,.966,.936)*spread;
        outgoingLight+=vec3(.32,.33,.041)*scatter;
        outgoingLight+=vec3(.013,.018,.012)*(1.-sunlit)*vein;
      `
          : ""
      }
      outgoingLight*=mix(${leaves ? "vec3(.505,.582,.63)" : "vec3(.47,.56,.67)"},${leaves ? "vec3(1.65,1.56,1.19)" : "vec3(1.14,1.08,.98)"},sunlit);
    }
    #include <opaque_fragment>`,
        )
        .replace(
          "#include <colorspace_fragment>",
          `
    #include <colorspace_fragment>
    if(!isOrthographic)gl_FragColor.rgb=mix(gl_FragColor.rgb,vec3(.837,.866,.895),smoothstep(42.,229.,distance(cameraPosition,worldPoint)));
   `,
        );
  };
  mat.customProgramCacheKey = () => (leaves ? "litLeaves" : "litSolid");
}

// Occlusion by nearby joinery, steps and piers, including the shaded side
// of the street. Reconstruct distances in metres from the walk camera.
export const contactShader = `
 uniform sampler2D closeDepth;
 uniform vec4 projectionInfo;
 uniform vec2 screenSize;
 float contact(vec3 normal,vec3 world){
   if(isOrthographic||projectionInfo.z<0.)return 1.;
   vec3 v=(viewMatrix*vec4(world,1.)).xyz;
   if(-v.z>23.)return 1.;
   vec3 n=mat3(viewMatrix)*normal;
   vec2 range=projectionInfo.zw;
   float sum=0.;
   for(int i=0;i<16;i++){
     float t=(float(i)+.5)/16.;
     float angle=float(i)*2.399963;
     vec2 offset=vec2(cos(angle),sin(angle))*(.015+.52*t*t)*.5/(-v.z*projectionInfo.xy);
     vec2 uv=gl_FragCoord.xy/screenSize+offset;
     if(any(greaterThan(abs(uv-.5),vec2(.5))))continue;
     float raw=texture2D(closeDepth,uv).r;
     float distanceZ=range.x*range.y/(range.y-raw*(range.y-range.x));
     vec3 delta=vec3((uv*2.-1.)*projectionInfo.xy,-1.)*distanceZ-v;
     float d=length(delta);
     sum+=max(0.,dot(delta,n)-.005)/(d+.0001)*(1.-smoothstep(.085,.56,d));
   }
   return 1.-min(.46,sum*.118)*(1.-smoothstep(10.,23.,-v.z));
 }`;

async function surfaces() {
  const loader = new T.TextureLoader();
  async function load(name) {
    const map = await loader.loadAsync("../assets/" + name + ".jpg");
    map.wrapS = map.wrapT = T.RepeatWrapping;
    map.anisotropy = 4;
    return map;
  }
  const keys = [
    "brick_wall_003_diffuse",
    "brick_wall_003_nor_gl",
    "brick_wall_003_rough",
    "travertine005_diff",
    "travertine005_nor_gl",
    "concrete_floor_02_diff",
    "fine_grained_wood_diff",
    "fine_grained_wood_nor_gl",
  ];
  const [clay, clayN, rough, stone, stoneN, grain, wood, woodN, env] =
    await Promise.all([
      ...keys.map(load),
      new HDRLoader().loadAsync("../assets/urban_street_03.hdr"),
    ]);
  env.wrapS = T.RepeatWrapping;
  env.generateMipmaps = true;
  env.minFilter = T.LinearMipmapLinearFilter;
  const transom = document.createElement("canvas");
  transom.width = 512;
  transom.height = 128;
  const ink = transom.getContext("2d");
  ink.fillStyle = "#26241f";
  ink.fillRect(0, 0, 512, 128);
  ink.fillStyle = "#f1debb";
  ink.textAlign = "center";
  ink.font = "74px Georgia";
  ink.fillText("8 5 0", 256, 90);
  const address = new T.CanvasTexture(transom);
  const uniforms = {
    shadowMapLocal: { value: null },
    closeDepth: { value: null },
    projectionInfo: { value: new T.Vector4() },
    screenSize: { value: new T.Vector2() },
    shadowView: { value: new T.Matrix4() },
    sunlight: { value: 0 },
  };
  for (const [k, value] of Object.entries({
    clay,
    clayN,
    rough,
    stone,
    stoneN,
    grain,
    wood,
    woodN,
    env,
    address,
    marked: -1,
    eye: new T.Vector3(),
  }))
    uniforms[k] = { value };
  return new T.ShaderMaterial({
    side: T.DoubleSide,
    uniforms,
    vertexShader: `
 attribute vec4 info,opening;
 attribute float drain;
 varying float drainDistance;
 attribute vec3 tint;
 varying vec3 pos,col,wallNormal;
 varying vec4 data,reveal;
 void main(){
   drainDistance=drain*.01;pos=position;wallNormal=normal;col=tint;data=info;reveal=opening;
   gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
 }`,
    fragmentShader: `
 varying float drainDistance;
 uniform sampler2D clay,clayN,rough,stone,stoneN,grain,wood,woodN,env,address;
 uniform vec3 eye;
 uniform float marked;
 ${sunShader}
 ${contactShader}
 varying vec3 pos,col,wallNormal;
 varying vec4 data,reveal;
 float noise2(vec2 p){
   vec3 q=fract(vec3(p.xyx)*vec3(.1031,.103,.0973));
   q+=dot(q,q.yzx+33.33);
   return fract((q.x+q.y)*q.z);
 }
 float seam(float f,float width){
   float px=max(fwidth(f),.0001);
   return (1.-smoothstep(width*.45,width+px*.5,abs(fract(f+.5)-.5)))*(1.-smoothstep(.15,.55,px));
 }
 void main(){
   vec2 uv=data.xy;
   int m=int(data.z+.5);
   vec3 n=normalize(wallNormal)*(gl_FrontFacing?1.:-1.);
   float sky=visibility(n,pos);
   float occlusion=contact(n,pos);
   vec3 c=col;
   vec3 sun=normalize(vec3(-.68,1.,.46));
   float r=.95;
   if(m==1||m==2||m==3)c*=.77+.23*smoothstep(-.4,.91,uv.y);
   // In the shaded elevations most depth comes from the contrast between
   // faces that see the sky and those in the shadow of a lip or mortar bed.
   vec3 facadeNormal=n;
   vec3 toEye=isOrthographic?eye:normalize(cameraPosition-pos);
   vec3 along=vec3(n.z,0.,-n.x);
   float nearWall=isOrthographic?0.:1.-smoothstep(8.,24.,distance(cameraPosition,pos));
   vec2 slope=vec2(dot(toEye,along),toEye.y)/max(.21,dot(toEye,n));
   float exposed=1.;
   if(reveal.x>0.){
     vec4 dims=reveal*.001;
     float y=mod(uv.y,dims.z);
     float dx=abs(mod(uv.x,dims.x)-dims.x*.5)-dims.y;
     float dy=max(.83-y,y-min(2.45,dims.z-.29));
     float d=length(max(vec2(dx,dy),vec2(0.)));
     if(uv.y>0. && uv.y<dims.z*dims.w){
       float edge=exp(-d*11.);
       float drip=exp(-abs(dx)*11.)*exp(-abs(y-.78)*3.2);
       c*=1.-edge*.28-drip*.19;
     }
     if(nearWall>0. && abs(n.y)<.2){
       vec2 section=uv+vec2(data.w*.373,0.);
       float streak=texture2D(grain,section*vec2(2.13,.098)).g;
       float damp=texture2D(grain,section*vec2(.55,.35)).r;
       float drip=exp(-abs(dx-.088)*17.)*exp(-abs(y-.75)*2.65)*step(y,.785);
       float toe=1.-smoothstep(.085,.29+damp*.32,uv.y);
       float pipe=exp(-abs(drainDistance)*5.85);
       float erosion=clamp(.19*toe+.46*drip+.28*pipe,0.,.55)*(.28+1.49*streak);
       exposed=1.-nearWall*erosion;
       c*=mix(vec3(1.),vec3(.39,.443,.308),1.-exposed);
       c*=1.+.105*(damp-.42);
     }
   }
   if(m==1||m==2){
     vec2 st=m==1?uv/1.31:uv/vec2(4.85,1.41);
     vec2 gradX=dFdx(st),gradY=dFdy(st);
     if(m==1 && nearWall>0. && reveal.x>0.){
       // A shallow relief walk, using the scanned joint contrast as a
       // depth proxy. Keep the original derivatives across mortar edges.
       vec2 shift=slope*(.009/1.31)*nearWall;
       float depth=0.;
       for(int i=0;i<5;i++){
         float surface=textureGrad(rough,st-shift*depth,gradX,gradY).r;
         float gap=1.-smoothstep(.534,.706,surface);
         depth+=clamp(gap-depth,0.,.2);
       }
       st-=shift*depth;
     }
     vec3 tex=m==1?textureGrad(clay,st,gradX,gradY).rgb:texture2D(stone,st).rgb;
     vec3 bump=(m==1?textureGrad(clayN,st,gradX,gradY).rgb:texture2D(stoneN,st).rgb)*2.-1.;
     vec3 t=abs(n.y)<.98?normalize(cross(vec3(0,1,0),n)):vec3(1,0,0);
     n=normalize(n+t*bump.x*.83+cross(n,t)*bump.y*.83);
     float lum=dot(tex,vec3(.26,.64,.10));
     if(m==1){
       float face=smoothstep(.285,.475,lum);
       c*=clamp(.03+1.9*lum,.29,1.59);
       c=mix(c,vec3(.39,.355,.318),.44*(1.-face));
       c*=.81+.39*texture2D(grain,uv*vec2(.17,.067)).r;
       c=mix(c,vec3(.72,.67,.59),smoothstep(.55,.74,lum)*.65);
       r=textureGrad(rough,st,gradX,gradY).r;
       if(reveal.x>0.){
         // Six bricks across, sixteen courses vertically in the scan.
         float course=floor(st.y*16.+.048);
         vec2 brickID=vec2(floor(st.x*6.-.057+mod(course,2.)*.5),course);
         float building=floor(data.w+.5);
         float kiln=noise2(brickID+vec2(.57,building));
         float warmth=noise2(brickID.yx+building)-.5;
         float relief=nearWall*face;
         c*=1.+relief*((kiln-.51)*.29+vec3(.14,.013,-.092)*warmth);
         c=mix(c,vec3(.458,.42,.378)*(.48+lum),nearWall*(1.-face)*.48);
         c*=1.+nearWall*(.29*n.y-.145*(1.-face));
         r=clamp(r+.18*(kiln-.5)*relief,.4,.94);
       }
     }else{
       c*=clamp(.53+1.43*lum,.48,1.41)*(1.-.25*max(seam(uv.x/1.22,.004),seam(uv.y/.59,.009)));
       r=.68;
     }
   }else if(m==3||m==7){
     float f=uv.y/(m==3?.155:.415);
     float joint=seam(f,.042);
     float lap=m==3?nearWall:0.;
     float height=fract(f);
     // Sloping face of a clapboard with a 13 mm overhang.
     vec2 board=uv+slope*(.013*(1.-height)*lap);
     vec2 cut=board.yx*vec2(1.35,.49)+vec2(.72,.58)*noise2(vec2(floor(f),floor(data.w+.5)));
     vec2 dx=dFdx(uv.yx)*vec2(1.35,.49),dy=dFdy(uv.yx)*vec2(1.35,.49);
     vec3 fibre=textureGrad(wood,cut,dx,dy).rgb;
     vec3 bump=textureGrad(woodN,cut,dx,dy).rgb*2.-1.;
     float close=1.-smoothstep(.2,.6,fwidth(f));
     vec3 tangent=vec3(n.z,0.,-n.x);
     float rim=seam(f-.044,.019)*lap;
     n=normalize(n+tangent*bump.y*.79+vec3(0.,bump.x*.81+.087-.26*joint-.33*rim,0.));
     c*=.89+.65*fibre.g;
     c*=1.+close*((.5-height)*.15-.42*joint-.17*exp(-12.*(1.-height))+.07*seam(f-.065,.031));
     float paint=noise2(vec2(floor(f),floor(data.w+.5)))-.5;
     c*=1.+(.054+.061*lap)*paint*close;
     float underside=1.-smoothstep(.02,.052+max(0.,-slope.y)*.083,height);
     c*=1.+lap*(.17*rim-.28*underside-.095*exp(-5.*(1.-height))+.59*(fibre.g-.185));
     r=.57+paint*.17;
     if(m==7)c*=1.-.1*seam(uv.x/.64,.018);
   }else if(m==4||m==5){
     c*=.81+.4*texture2D(grain,uv*.27).r;
     if(m==4){
       vec2 sh=uv/vec2(.56,.21);
       sh.x+=.5*mod(floor(sh.y),2.);
       c*=1.-.2*seam(sh.y,.06)-.13*seam(sh.x,.018);
       c*=1.+.21*(noise2(floor(sh))-.5)*(1.-smoothstep(.48,1.,fwidth(uv.y)*5.));
     }else c*=1.-.13*seam(uv.x/1.3,.01);
   }
   if(m<4){
     float wear=texture2D(grain,uv*vec2(.81,.125)).r;
     c*=.93+.17*wear;
     if(m==2)c*=.85+.22*texture2D(grain,uv*1.6).r;
     if(m==0)c+=vec3(.09,.086,.073)*pow(1.-abs(dot(n,normalize(cameraPosition-pos))),3.);
   }
   vec3 light=vec3(.70,.746,.81)+vec3(.63,.553,.413)*max(0.,dot(n,sun));
   c=c*light+vec3(.12,.104,.09)*pow(max(0.,dot(reflect(-sun,n),isOrthographic?eye:normalize(cameraPosition-pos))),24.)*(1.-r);
   if(m==9)c=texture2D(address,uv).rgb;
   if(nearWall>0. && (m==1||m==3||m==13||m==2)){
     float fres=pow(1.-clamp(dot(facadeNormal,toEye),0.,1.),4.);
     float soft=pow(max(0.,dot(n,normalize(sun+toEye))),mix(96.,11.,r));
     float facingSky=clamp(.48+.5*reflect(-toEye,n).y,0.,1.);
     c+=nearWall*(1.-r)*(.095*fres+.102*soft*sky+.046*facingSky)*vec3(.88,.947,1.);
   }
   if(m==11){
     float curtain=.81+.16*sin(uv.x*38.+uv.y*1.41)+.081*sin(uv.x*87.);
     float blind=.93-.38*seam(uv.y*32.,.13);
     c=col*(col.r>.819?blind:curtain)*(.34+.33*smoothstep(.03,.94,uv.y));
   }else if(m==12){
     float shaft=.62+.38*smoothstep(.17,.95,uv.y);
     c=col.r>.69?col*vec3(1.,.959,.86):col*shaft*.63;
   }else if(m==13){
     vec2 st=uv*vec2(.51,.21);
     float grainPaint=texture2D(wood,st).g;
     c*=.81+.85*grainPaint;
     c*=1.+nearWall*(.091*n.y+.089*(texture2D(grain,st*.83).r-.4));
     c+=.045*pow(1.-clamp(abs(dot(n,normalize(cameraPosition-pos))),0.,1.),3.);
   }else if(m==14){
     vec3 V=normalize(cameraPosition-pos),R=reflect(-V,n);
     vec3 hdr=texture2D(env,vec2(.735+atan(R.z,R.x)*.15915494,.51+asin(clamp(R.y,-.99,.99))*.31831)).rgb;
     c=c*.46+col*pow(hdr/(.28+hdr),vec3(.43));
   }else if(m==15)c*=1.-.21*seam(uv.y/.102,.058);
   if(m==7)c*=1.-.32*seam(uv.y/.051,.14);
   if(m==6||m==8){
     // The orthographic view has parallel rays. A virtual street panorama at
     // finite distance shifts the reflected scene across adjacent windows.
     vec3 gaze=isOrthographic?eye:normalize(cameraPosition-pos); vec3 v=reflect(-gaze,n);
     v.y=isOrthographic?v.y*.16+.156+(pos.y-3.)*.082:v.y*.9+.03;
     float along=dot(pos,vec3(n.z,0.,-n.x));
     vec2 st=vec2(atan(v.z,v.x)*.15915494+.735+(isOrthographic?along*.017:0.),
       asin(clamp(v.y,-.92,.92))*.31830989+.5);
     vec2 ripple=texture2D(grain,pos.xy*.17+pos.zy*.13).rg-.5;
     st+=.0011*ripple;
     vec3 hdr=texture2D(env,st).rgb;
     vec3 glass=pow(hdr/(.43+hdr),vec3(.52))*vec3(.84,.99,1.1);
     float fres=pow(1.-abs(dot(n,gaze)),3.);
     // Project a room behind the glass. Its ceiling and back wall have
     // separate depths, so their parallax changes as the viewer passes.
     vec2 ray=vec2(dot(gaze,vec3(n.z,0.,-n.x)),gaze.y)/max(.15,dot(n,gaze));
     vec2 room=uv-ray*(m==8?vec2(.68,.87):vec2(.36,.3));
     float edge=min(min(uv.x,1.-uv.x),min(uv.y,1.-uv.y));
     float ao=.46+.54*smoothstep(0.,m==8?.05:.13,edge);
     float halfBlind=.16+col.r*.71;
     float blind=step(.4,col.r)*step(halfBlind,uv.y)*(1.-.33*seam(uv.y*34.,.12));
     vec3 inside=col*(.21+.46*blind);
     // A sheer layer sits behind each residential sash, with independent
     // folds and blind height. Glazing remains reflective at grazing angles.
     float unit=noise2(vec2(data.w,col.r+col.b));
     if(m==6){
       vec2 curtain=uv-ray*.077;
       float width=.075+.36*unit;
       float cloth=1.-smoothstep(width-.02,width+.015,min(curtain.x,1.-curtain.x)+.05*sin(3.14*curtain.y));
       float pleat=.78+.15*sin(curtain.x*93.)+.07*sin(curtain.x*46.);
       vec3 linen=mix(vec3(.43,.36,.25),vec3(.6,.584,.547),unit);
       inside=mix(inside,linen*pleat,cloth*(.46+.47*step(.23,unit)));
       float lamp=length((room-vec2(.33+.32*unit,.78))*vec2(1.,1.4));
       inside+=vec3(.68,.415,.212)*step(.81,unit)*exp(-9.*lamp);
       inside*=1.-.27*smoothstep(.67,1.,uv.y);
     }
     if(m==8){
       float shopStyle=noise2(vec2(data.w,col.r));
       vec2 ceiling=vec2(uv.x,0.)-vec2(ray.x,-1.)*(1.-uv.y)/max(.02,-ray.y);
       vec2 spot=fract(ceiling*vec2(4.,3.)+.5)-.5;
       float lamp=length(spot);
       float downlight=.23*exp(-lamp*6.)+1.6*(1.-smoothstep(.034,.077,lamp));
       float bay=fract(room.x*2.7);
       float wash=.5+.5*cos(bay*6.283);
       inside=mix(vec3(.17,.21,.205),vec3(.48,.31,.16),shopStyle)*(.39+wash*.6)*(.7+.3*room.y);
       if(room.y>1.) inside=vec3(.16,.135,.11)+vec3(1.,.79,.49)*downlight;
       else if(room.y<.59) {
         vec2 rack=vec2(room.x*24.,room.y*9.);
         inside*=.42+.39*noise2(floor(rack));
         inside*=1.-.27*seam(rack.y,.027);
       }
       vec2 display=uv-ray*vec2(.19,.21);
       float railH=.37+.13*shopStyle;
       float pieces=fract(display.x*7.);
       float top=railH-.08*noise2(vec2(floor(display.x*7.),data.w));
       if(display.x>.05&&display.x<.95&&display.y>.09&&display.y<top&&pieces<.86){
          inside=mix(inside,mix(vec3(.135,.116,.097),vec3(.513,.432,.358),noise2(vec2(floor(display.x*7.),3.14+data.w))),.64);
       }
       if(abs(display.y-.09)<.009)inside*=.32;
       inside*=.98-.27*seam(room.x*2.7,.014);
       inside+=vec3(.118,.086,.045)*(1.-smoothstep(.03,.24,abs(room.y-.61)));
     }
     c=(inside*(1.-.74*fres)+glass*((m==6?.408:.51)+.35*fres))*ao;
     c+=.013*texture2D(grain,uv*2.).rgb;
   }
   // Only direct light is blocked. Retain the skylight in north-facing glass.
   float diffuse=max(0.,dot(n,sun));
   vec3 shade=mix(vec3(.88,.917,.975),vec3(.64,.71,.805),diffuse);
   if(m==6||m==8||m==9)shade=vec3(.96,.975,1.);
   c*=mix(shade,vec3(1.),sky)*occlusion;
   if(abs(marked-data.w)<.25)c=mix(c,vec3(1.,.34,.09),.53);
   if(!isOrthographic)c=mix(c,vec3(.837,.866,.895),smoothstep(42.,229.,distance(cameraPosition,pos)));
   gl_FragColor=vec4(c,1.);
 }`,
  });
}

// Indexed, interleaved tiles keep draw calls independent of window count.
export function geometry(items, base, detail) {
  const vertices = [],
    colors = [],
    panes = [],
    indices = [];
  let id,
    bay = null;
  let downpipe = null;
  const drains = [];
  const openings = [],
    windows = [];
  function vertex(p, color, kind, k = 1) {
    if (detail && bay && kind >= BRICK && kind <= LAP) openings.push(...bay);
    else openings.push(0, 0, 0, 0);
    drains.push(
      bay && downpipe !== null
        ? Math.round(T.MathUtils.clamp(p[3] - downpipe, -300, 300) * 100)
        : 32000,
    );
    vertices.push(p[0], p[1], p[2], p[3], p[4], kind, id);
    colors.push(
      Math.min(255, (color >> 16) * k),
      Math.min(255, ((color >> 8) & 255) * k),
      Math.min(255, (color & 255) * k),
    );
  }
  function quad(a, b, c, d, color, kind = PLAIN, shade = 1) {
    const i = vertices.length / 7;
    vertex(a, color, kind, shade);
    vertex(b, color, kind, shade);
    vertex(c, color, kind);
    vertex(d, color, kind);
    if (kind === PANE) {
      const p = new T.Vector3(...a),
        end = new T.Vector3(...c);
      const bounds = new T.Sphere(
        p.clone().lerp(end, 0.5),
        p.distanceTo(end) * 0.5,
      );
      const normal = new T.Vector3(a[2] - b[2], 0, b[0] - a[0]).normalize();
      windows.push({
        bounds,
        plane: new T.Plane().setFromNormalAndCoplanarPoint(normal, p),
      });
    }
    (kind === PANE ? panes : indices).push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  function cap(rings, level, color, kind) {
    const a = vertices.length / 7;
    const pts = rings.map((r) => r.map(([x, z]) => new T.Vector2(x, z)));
    const triangles = T.ShapeUtils.triangulateShape(pts[0], pts.slice(1));
    for (const r of rings)
      for (const p of r)
        vertex([p[0], level(p), p[1], p[0], p[1]], color, kind);
    for (const [i, j, k] of triangles) indices.push(a + i, a + k, a + j);
  }
  for (const item of items) {
    const {
      b,
      seed,
      pick,
      hero,
      shop,
      home,
      garage,
      church,
      fabric,
      tint,
      front,
      canopy,
    } = item;
    id = item.index;
    const dwelling = isDwelling(item);
    const datum = b.ground - base,
      bottom = b.bottom - b.ground;
    const edgeColor =
      fabric === LAP ? white : pick([0x685748, 0x443832, 0x59463d]);
    for (const part of b.parts) {
      const flat = part.roof === "flat";
      const paint = flat
        ? pick([0x9d978c, 0x918d86, 0xb6b1a3, 0x827c73, 0xaca292], 3)
        : pick(tiles, 4);
      for (const face of part.faces)
        cap(face, (p) => datum + p[2], paint, flat ? MEMBRANE : SHINGLE);
    }
    for (const s of item.sides) {
      const { a, d, u, w, length: L, flat, eave } = s;
      downpipe =
        home && L > 3.8 && Math.min(a[2], d[2]) > 3.1
          ? seed % 2 === 0
            ? 0.146
            : L - 0.146
          : null;
      const Y = (t) => a[2] + ((d[2] - a[2]) * t) / L;
      const at = (t, y, r = 0, U = t, V = y) => [
        a[0] + u * t - w * r,
        datum + y,
        a[1] + w * t + u * r,
        U,
        V,
      ];
      function panel(l, h, r, k, depth, color, m = 0, shade = 1) {
        if (r <= l || k <= h) return;
        quad(
          at(l, h, depth),
          at(r, h, depth),
          at(r, k, depth),
          at(l, k, depth),
          color,
          m,
          shade,
        );
      }
      function box(l, h, r, k, f, b, color, m = 0) {
        if (k <= h || r <= l) return;
        panel(l, h, r, k, f, color, m, 0.9);
        if (!detail) return;
        for (const t of [l, r])
          quad(
            at(t, h, b),
            at(t, h, f),
            at(t, k, f),
            at(t, k, b),
            color,
            m,
            0.74,
          );
        for (const y of [k, h])
          quad(
            at(l, y, b),
            at(r, y, b),
            at(r, y, f),
            at(l, y, f),
            color,
            m,
            0.75,
          );
      }
      function band(extra, thickness, depth, color, m) {
        const lo = (t, z) => at(t, Y(t) + extra - thickness, z);
        const hi = (t, z) => at(t, Y(t) + extra, z);
        quad(
          lo(0, depth),
          lo(L, depth),
          hi(L, depth),
          hi(0, depth),
          color,
          m,
          0.73,
        );
        if (!detail) return;
        quad(hi(0, -0.08), hi(L, -0.08), hi(L, depth), hi(0, depth), color, m);
        quad(lo(0, 0), lo(L, 0), lo(L, depth), lo(0, depth), color, m, 0.6);
        if (extra > 0)
          quad(
            lo(0, -0.08),
            lo(L, -0.08),
            hi(L, -0.08),
            hi(0, -0.08),
            color,
            m,
          );
      }
      function fill(l, r, y) {
        if (r - l < 0.001) return;
        quad(at(l, y), at(r, y), at(r, Y(r)), at(l, Y(l)), tint, fabric);
      }
      if (
        s.exterior &&
        Math.max(Math.hypot(...a.slice(0, 2)), Math.hypot(...d.slice(0, 2))) >
          500
      ) {
        panel(0, -23 - datum, L, bottom, 0, 0x958975);
      }
      if (canopy) {
        band(0, 0.35, 0, edgeColor, PLAIN);
        box(0, bottom, 0.16, a[2] - 0.26, 0.07, -0.09, 0x595346);
        continue;
      }
      if (!s.exterior || L < 1.45) {
        fill(0, L, bottom);
        continue;
      }
      const main = front === s;
      const parts = { at, quad, panel, box };
      const storefront =
        shop && (main || Math.abs(s.cz - 89) < 18 || Math.abs(s.cx + 66) < 13);
      const grand = hero && !s.extension && main;
      const faceHeight = Math.min(a[2], d[2]);
      const floors = Math.max(
        1,
        Math.min(s.floors, Math.floor(faceHeight / 2.54)),
      );
      const step = Math.min(church ? 12 : shop ? 5.55 : 3.64, eave / floors);
      const spacing = garage
        ? 3.35
        : church
          ? 3.95
          : storefront
            ? grand
              ? 5.5
              : 4.08
            : home
              ? 3.15
              : 2.86;
      const bays = Math.max(1, Math.round((L - 0.4) / spacing));
      const span = L / bays;
      const casing = shop
        ? frame
        : pick([white, 0xd3c7ac, 0xe3dbc9, 0x514b41], 9);
      const entry = grand ? 1 : Math.floor((bays - 1) / 2);
      if (garage && !main) {
        fill(0, L, bottom);
        band(0.02, 0.17, 0.1, edgeColor, PLAIN);
        continue;
      }
      for (let i = 0; i < bays; i++) {
        const door =
          main && (i === entry || (storefront && i % 4 === entry % 4));
        const mid = (i + 0.5) * span;
        const width = Math.min(
          span - 0.46,
          garage
            ? 3.48
            : storefront
              ? span - 0.56
              : church
                ? 1.44
                : home
                  ? door
                    ? 1.12
                    : pick([1.13, 1.26, 1.44, 1.58], 3)
                  : pick([1.34, 1.55, 1.76], 3),
        );
        const l = mid - width / 2,
          r = mid + width / 2;
        // Opening dimensions in millimetres for local contact shading on the original wall.
        if (!garage && !church && !storefront && detail)
          bay = [span, width / 2, step, floors].map((v) =>
            Math.round(v * 1000),
          );
        let lower = bottom;
        fill(i * span, l, bottom);
        fill(r, (i + 1) * span, bottom);
        for (let j = 0; j < floors; j++) {
          const entrance = j === 0 && door;
          const retail = storefront && j === 0;
          const ground = j * step;
          const h =
            ground +
            (dwelling && entrance
              ? Math.min(item.site?.threshold ?? 0.175, step - 0.9)
              : entrance || garage
                ? 0.06
                : retail
                  ? 0.35
                  : church
                    ? 1.32
                    : 0.83);
          const k = Math.min(
            faceHeight - 0.25,
            ground + step - 0.29,
            ground +
              (garage ? 2.45 : retail ? 4.16 : church ? step * 0.84 : 2.45),
          );
          if (k - h < 0.54) continue;
          panel(l, lower, r, h, 0, tint, fabric);
          lower = k;
          const depth = detail
            ? retail
              ? grand && entrance
                ? 0.85
                : 0.32
              : dwelling && !entrance
                ? fabric === BRICK
                  ? 0.216
                  : 0.142
                : 0.175
            : 0;
          if (detail) {
            // Masonry returns lead to recessed glass, with independent sills and lintels.
            for (const q of [l, r])
              quad(
                at(q, h, -depth),
                at(q, h),
                at(q, k),
                at(q, k, -depth),
                retail ? beige : tint,
                retail ? STONE : fabric,
                0.64,
              );
            for (const y of [h, k])
              quad(
                at(l, y, -depth),
                at(r, y, -depth),
                at(r, y),
                at(l, y),
                beige,
                STONE,
                0.48,
              );
          }
          const glass = retail
            ? pick([0x464035, 0x35443d, 0x543728, 0x6a4830], i + 4)
            : pick(
                [
                  0x756049, 0x282728, 0x393834, 0x53504c, 0xb6a98a, 0x454239,
                  0x383430,
                ],
                i + 4 + j * 9,
              );
          if (garage) panel(l, h, r, k, -depth, casing, PANEL, 0.79);
          else if (entrance && !retail) {
            panel(
              l,
              h,
              r,
              k,
              -depth,
              pick([0x833e2e, 0x27463c, 0x403733]),
              dwelling ? JOINERY : PANEL,
              0.8,
            );
            const a = l + 0.16,
              d = r - 0.16,
              b = h + 1.07,
              c = k - 0.17;
            if (detail && dwelling) panel(a, b, d, c, -depth + 0.006, 0x211c17);
            quad(
              at(a, b, -depth + 0.01, 0, 0),
              at(d, b, -depth + 0.01, 1, 0),
              at(d, c, -depth + 0.01, 1, 1),
              at(a, c, -depth + 0.01, 0, 1),
              0x293030,
              detail && dwelling ? PANE : GLASS,
            );
            if (detail && d > a + 0.24 && c > b + 0.15) {
              const joinery = pick([0x583128, 0x30443b, 0x59483c]);
              for (const x of [a, mid, d])
                box(
                  x - 0.019,
                  b,
                  x + 0.019,
                  c,
                  -depth + 0.048,
                  -depth,
                  joinery,
                );
              for (const y of [b, (b + c) * 0.5, c])
                box(
                  a - 0.04,
                  y - 0.019,
                  d + 0.04,
                  y + 0.019,
                  -depth + 0.05,
                  -depth,
                  joinery,
                );
              for (const x of [mid - 0.185, mid + 0.185])
                box(
                  x - 0.131,
                  h + 0.18,
                  x + 0.131,
                  h + 0.9,
                  -depth + 0.027,
                  -depth,
                  joinery,
                  dwelling ? JOINERY : PANEL,
                );
            }
          } else {
            if (detail && dwelling) {
              room(
                parts,
                l,
                r,
                h,
                k,
                depth,
                (seed + i * 17 + j * 31) % 997,
                casing,
                main,
              );
            } else
              quad(
                at(l, h, -depth, 0, 0),
                at(r, h, -depth, 1, 0),
                at(r, k, -depth, 1, 1),
                at(l, k, -depth, 0, 1),
                glass,
                retail ? SHOP : GLASS,
              );
          }
          if (!detail) continue;
          const surround = retail || church ? 0x352f2a : casing;
          const z = -depth + 0.05;
          for (const t of [l, r])
            box(t - 0.045, h - 0.03, t + 0.045, k + 0.04, z, -depth, surround);
          for (const y of [h, k])
            box(l, y - 0.048, r, y + 0.048, z, -depth, surround);
          if (dwelling && detail) {
            if (entrance && width > 0.91 && k > h + 1.79 && faceHeight > 2.65)
              porch(parts, item, l, r, h, k, bottom, L, faceHeight, casing);
            for (const x of [l - 0.039, r + 0.039]) {
              box(
                x - 0.052,
                h - 0.016,
                x + 0.052,
                k + 0.083,
                0.055,
                -depth,
                casing,
                JOINERY,
              );
              box(
                x - 0.036,
                h - 0.016,
                x + 0.036,
                k + 0.046,
                0.079,
                0.049,
                casing,
                JOINERY,
              );
            }
            box(
              l - 0.109,
              k - 0.026,
              r + 0.109,
              k + 0.111,
              0.084,
              -depth,
              casing,
              JOINERY,
            );
            if (
              !entrance &&
              main &&
              home &&
              fabric === LAP &&
              span > width + 0.99 &&
              seed % 3 === 1
            ) {
              const hue = pick([0x354338, 0x48372f, 0x354455], 4);
              for (const x of [l - 0.302, r + 0.302]) {
                box(x - 0.178, h, x + 0.178, k, 0.054, 0.003, hue, 7);
                for (const t of [x - 0.157, x + 0.157])
                  box(t - 0.021, h, t + 0.021, k, 0.077, 0.052, hue, JOINERY);
              }
            }
          } else if (retail) {
            const panes = Math.max(2, Math.round(width / 1.26));
            const rail = Math.min(k - 0.48, 2.77);
            for (let n = 1; n < panes; n++) {
              const t = l + (width * n) / panes;
              box(t - 0.036, h, t + 0.036, k, z + 0.01, -depth, frame);
            }
            box(l, rail - 0.061, r, rail + 0.061, z + 0.015, -depth, frame);
            box(l, h, r, h + 0.16, z + 0.02, -depth, frame);
            // Extruded glazing beads and bronze caps catch the sky on the street side.
            const pane = width / panes;
            for (let n = 0; n < panes; n++) {
              const x = l + n * pane;
              for (const t of [x + 0.05, x + pane - 0.05])
                box(t - 0.012, h, t + 0.012, k, z - 0.016, -depth, 0x645344);
              box(
                x + 0.035,
                h + 0.16,
                x + pane - 0.035,
                h + 0.182,
                z + 0.027,
                z,
                0xa08c75,
              );
              if (grand)
                box(
                  x + pane * 0.5 - 0.016,
                  rail,
                  x + pane * 0.5 + 0.016,
                  k - 0.04,
                  z,
                  -depth,
                  frame,
                );
            }
            box(l, rail + 0.06, r, rail + 0.079, z + 0.032, z, 0x827362);
            if (!entrance)
              box(
                l - 0.02,
                h - 0.08,
                r + 0.02,
                h + 0.014,
                0.079,
                -depth,
                beige,
                STONE,
              );
            if (entrance) {
              const t = l + pane;
              box(l + 0.043, 0.06, t - 0.043, 0.19, z + 0.034, z, 0x8c7963);
              for (const a of [l + 0.079, t - 0.079])
                box(a - 0.046, h, a + 0.046, 2.3, z + 0.045, z, frame);
              for (const y of [0.98, 1.54])
                box(
                  t - 0.18,
                  y - 0.021,
                  t - 0.13,
                  y + 0.021,
                  z + 0.11,
                  z,
                  0x887563,
                );
              box(
                l - 0.04,
                0.012,
                t + 0.04,
                0.07,
                0.155,
                -depth,
                0xa69179,
                STONE,
              );
              box(t - 0.17, 0.97, t - 0.137, 1.56, z + 0.1, z + 0.01, 0xe2cca1);
              box(l, 2.25, t, 2.34, z + 0.023, -depth, frame);
              if (grand && i === entry) {
                box(l, 2.34, t, rail - 0.061, z + 0.04, z, frame);
                quad(
                  at(l, 2.34, z + 0.043, 0, 0),
                  at(t, 2.34, z + 0.043, 1, 0),
                  at(t, rail - 0.061, z + 0.043, 1, 1),
                  at(l, rail - 0.061, z + 0.043, 0, 1),
                  frame,
                  9,
                );
              }
            }
            if (!grand && k - h > 2.42) {
              // Recessed plinth, signboard and bronze threshold.
              if (entrance)
                box(
                  l - 0.027,
                  0.03,
                  r + 0.027,
                  0.085,
                  0.12,
                  -depth,
                  0x867969,
                  STONE,
                );
              const lintel = pick([0x403931, 0x393e3d, 0x554339], 5);
              box(
                l - 0.097,
                k - 0.12,
                r + 0.097,
                k + 0.072,
                0.089,
                -depth,
                lintel,
              );
              box(
                l - 0.124,
                k + 0.058,
                r + 0.124,
                k + 0.107,
                0.131,
                -depth,
                0x93806a,
              );
              if (!entrance)
                box(
                  l - 0.02,
                  bottom,
                  r + 0.02,
                  h - 0.067,
                  0.039,
                  -0.04,
                  0x665d55,
                  STONE,
                );
              if (entrance && k > 3.75) {
                for (const y of [2.91, 3.55])
                  box(l - 0.184, y, l - 0.118, y + 0.057, 0.78, 0, 0x3d3832);
                box(l - 0.198, 2.834, l - 0.109, 3.688, 0.92, 0.19, lintel);
                box(l - 0.199, 2.862, l - 0.108, 2.91, 0.928, 0.19, 0xc4b491);
              }
            }
            if (grand) {
              // Shallow segmented arch and buff stone piers on the Grand Ave elevation.
              const arc = (t) => k - 0.38 + 0.35 * Math.sin(t * Math.PI);
              for (let n = 0; n < 16; n++) {
                const f = n / 16,
                  g = (n + 1) / 16,
                  x = l + width * f,
                  x2 = l + width * g;
                for (const [offset, high, paint, mat] of [
                  [-0.08, 0.01, frame, PLAIN],
                  [0, 0.32, beige, STONE],
                ]) {
                  quad(
                    at(x, arc(f) + offset, 0.11),
                    at(x2, arc(g) + offset, 0.11),
                    at(x2, high > 0.1 ? k + 0.15 : arc(g) + high, 0.11),
                    at(x, high > 0.1 ? k + 0.15 : arc(f) + high, 0.11),
                    paint,
                    mat,
                  );
                }
                quad(
                  at(x, arc(f) - 0.08, -depth),
                  at(x2, arc(g) - 0.08, -depth),
                  at(x2, arc(g) - 0.08, 0.11),
                  at(x, arc(f) - 0.08, 0.11),
                  beige,
                  STONE,
                  0.45,
                );
              }
              for (const t of [l - 0.14, r + 0.14]) {
                box(
                  t - 0.14,
                  bottom,
                  t + 0.14,
                  k + 0.37,
                  0.11,
                  -0.01,
                  beige,
                  STONE,
                );
                box(t - 0.178, bottom, t + 0.178, 0.47, 0.16, 0, beige, STONE);
                box(
                  t - 0.191,
                  0.47,
                  t + 0.191,
                  0.54,
                  0.183,
                  0,
                  0xb7a388,
                  STONE,
                );
                for (const y of [k - 0.47, k - 0.38])
                  box(
                    t - 0.175,
                    y,
                    t + 0.175,
                    y + 0.07,
                    0.159,
                    0,
                    beige,
                    STONE,
                  );
              }
            } else if ((seed + i) % 3 !== 1 && k - h > 2.65) {
              const cloth = pick([0x33433c, 0x493834, 0x3c474b, 0x763e30], 2);
              quad(
                at(l, k - 0.47, 0.86),
                at(r, k - 0.47, 0.86),
                at(r, k - 0.08, 0),
                at(l, k - 0.08, 0),
                cloth,
              );
              panel(l, k - 0.65, r, k - 0.47, 0.86, cloth);
              box(l, k - 0.659, r, k - 0.64, 0.869, 0.835, 0xc2b290);
              for (const x of [l + 0.091, r - 0.091]) {
                quad(
                  at(x, k - 1.08, 0.015),
                  at(x, k - 0.63, 0.834),
                  at(x, k - 0.602, 0.834),
                  at(x, k - 1.043, 0.015),
                  frame,
                );
              }
              panel(l, k - 0.87, r, k - 0.64, -depth + 0.005, 0x222724);
            }
          } else if (!garage) {
            if (!entrance) {
              box(
                l,
                (k + h) / 2 - 0.035,
                r,
                (k + h) / 2 + 0.035,
                z,
                -depth,
                surround,
              );
              if (width > 1.3 || church || (home && seed % 3 === 0))
                box(
                  mid - 0.026,
                  h,
                  mid + 0.026,
                  k,
                  z + 0.012,
                  -depth,
                  surround,
                );
              box(
                l - 0.115,
                h - 0.118,
                r + 0.115,
                h + 0.012,
                0.112,
                -depth,
                beige,
                STONE,
              );
            } else {
              box(
                l - 0.23,
                bottom,
                r + 0.23,
                h + 0.01,
                0.39,
                -depth,
                0x958777,
                STONE,
              );
              box(
                r - 0.165,
                h + 0.92,
                r - 0.09,
                h + 1.02,
                z + 0.05,
                -depth,
                0xbb9764,
              );
            }
            const lintel = beige;
            box(
              l - 0.116,
              k - 0.01,
              r + 0.116,
              k + 0.132,
              0.079,
              -depth,
              lintel,
              home ? PLAIN : STONE,
            );
            if (fabric === LAP)
              for (const t of [l, r])
                box(t - 0.062, h, t + 0.062, k, 0.047, z, casing);
          } else {
            for (let n = 0; n < 4; n++) {
              const t = l + 0.09 + ((width - 0.18) * n) / 4;
              panel(
                t,
                k - 0.47,
                t + (width - 0.18) * 0.21,
                k - 0.24,
                -depth + 0.02,
                0x373432,
                GLASS,
              );
            }
          }
        }
        fill(l, r, lower);
        bay = null;
      }
      if (detail) {
        if (dwelling && faceHeight > 2.85) {
          const plinth = main
            ? Math.max(0.112, (item.site?.threshold ?? 0.15) - 0.032)
            : 0.164;
          box(0.001, bottom, L - 0.001, plinth, 0.04, -0.019, 0x948677, STONE);
          box(
            0.001,
            plinth,
            L - 0.001,
            plinth + 0.051,
            0.056,
            0.001,
            0xb7ab99,
            STONE,
          );
          if (floors > 1 && main && step < faceHeight - 0.4 && seed % 2 === 0) {
            box(0, step - 0.135, L, step - 0.052, 0.066, 0, casing, JOINERY);
            box(0, step - 0.065, L, step - 0.032, 0.091, 0, casing, JOINERY);
          }
        }
        if (home && faceHeight > 3.1) {
          if (fabric === LAP)
            for (const x of [0, L - 0.114])
              box(x, bottom, x + 0.114, Y(x), 0.049, -0.003, casing);
          if (L > 3.8) {
            const x = downpipe;
            box(
              x - 0.043,
              bottom + 0.14,
              x + 0.043,
              Y(x),
              0.154,
              0.063,
              edgeColor,
            );
            for (let y = 0.4; y < Y(x); y += 2.6)
              box(x - 0.057, y, x + 0.057, y + 0.036, 0.167, 0.005, casing);
          }
          band(-0.123, 0.086, 0.14, casing, PLAIN);
        }
        if (!dwelling && !garage && !storefront && faceHeight > 3.1)
          box(0.01, bottom, L - 0.01, 0.045, 0.033, -0.01, 0x948574, STONE);
        if (storefront) {
          const y = Math.min(step - 0.12, 4.24);
          box(-0.04, y, L + 0.04, y + 0.17, 0.164, -0.01, beige, STONE);
          if (grand)
            box(
              -0.02,
              y + 0.18,
              L + 0.02,
              y + 0.47,
              0.125,
              -0.01,
              beige,
              STONE,
            );
        }
        if (!garage && flat && faceHeight > 4)
          band(-0.36, 0.097, 0.083, beige, STONE);
      }
      band(
        flat ? 0.18 : 0.016,
        flat ? 0.23 : 0.17,
        flat ? 0.085 : 0.19,
        flat ? 0x62584a : edgeColor,
        PLAIN,
      );
    }
  }
  const geo = new T.BufferGeometry();
  const buf = new T.InterleavedBuffer(new Float32Array(vertices), 7);
  geo.setAttribute("drain", new T.Int16BufferAttribute(drains, 1));
  geo.setAttribute("opening", new T.Uint16BufferAttribute(openings, 4));
  geo.setAttribute("position", new T.InterleavedBufferAttribute(buf, 3, 0));
  geo.setAttribute("info", new T.InterleavedBufferAttribute(buf, 4, 3));
  geo.setAttribute("tint", new T.Uint8BufferAttribute(colors, 3, true));
  geo.userData.windows = windows;
  geo.setIndex(panes.length ? indices.concat(panes) : indices);
  geo.addGroup(0, indices.length, 0);
  if (panes.length) geo.addGroup(indices.length, panes.length, 1);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

// Keep the overview resident. Build detailed geometry only in visible tiles
// and evict off-screen detail after panning through a few blocks.
export function facadePlan(volumes, roads) {
  const segments = [];
  for (const road of roads) {
    if (
      !["secondary", "tertiary", "residential", "service"].includes(road.kind)
    )
      continue;
    road.points
      .slice(1)
      .forEach((q, i) =>
        segments.push([road.points[i], q, road.kind === "service"]),
      );
  }
  const profiles = new Map(),
    cells = new Map();
  for (const [i, b] of volumes.buildings.entries()) {
    const p = profile(b, i, segments);
    profiles.set(b.id, p);
    const key = Math.floor(p.x / 64) + "," + Math.floor(p.z / 64);
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push(p);
  }
  return { profiles, cells };
}
// The measured street edge hosts a section of the standalone study. Its pavement,
// approach road and rear context stay out of the surveyed district.
async function entrance(profile, base) {
  const scene = new T.Scene();
  const m = await studyMaterials(scene, () => {});
  scene.background = null;
  scene.environmentIntensity = 0.74;
  const { front: s, b } = profile;
  const spanScale = 0.87,
    offset = 8.03 * spanScale,
    extent = 14.33 * spanScale;
  const floor = b.ground - base - 0.074;
  const mount = new T.Group();
  mount.position.set(s.a[0] + s.u * offset, floor, s.a[1] + s.w * offset);
  mount.rotation.y = Math.atan2(-s.w, s.u);
  mount.scale.set(spanScale, (b.ground - base + s.eave - floor) / 6.385, 1);
  mount.updateMatrixWorld();
  const inverse = m.glass.uniforms.worldToStreet.value
    .copy(mount.matrixWorld)
    .invert();
  architecture(mount, m, true).value = 0;
  scene.add(mount, new T.HemisphereLight(0xe1ecff, 0xf3c59d, 0.82));
  const direction = new T.DirectionalLight(0xffefd7, 0.45);
  direction.position.set(-0.68, 1, 0.46);
  scene.add(direction);
  const proxy = new T.Group();
  proxy.matrixAutoUpdate = false;
  proxy.matrix.copy(mount.matrixWorld);
  const depth = new T.MeshDepthMaterial({ side: T.DoubleSide });
  for (const mesh of mount.children)
    if (mesh.castShadow) proxy.add(new T.Mesh(mesh.geometry, depth));
  for (const [x, y, z, power] of [
    [-3, 2.7, -2, 6],
    [1.5, 2.6, -4, 7],
    [-0.4, 2.16, -1.23, 1.95],
    [4.13, 2.57, -3.48, 9.7],
    [1.32, 3.51, -1.23, 0.62],
    [4.24, 3.51, -1.23, 0.62],
  ]) {
    const bulb = new T.PointLight(0xffbb60, power, 6, 2);
    bulb.position.set(x, y, z);
    mount.add(bulb);
  }
  const extension = {
    ...s,
    extension: true,
    length: s.length - extent,
    a: [s.a[0] + s.u * extent, s.a[1] + s.w * extent, s.a[2], 1],
  };
  const rest = {
    ...profile,
    front: extension,
    sides: profile.sides.map((edge) => (edge === s ? extension : edge)),
  };
  const bounds = new T.Box3().setFromObject(mount);
  function draw(renderer, camera) {
    // Share the depth buffer. The physical materials have their own exposure.
    const clear = renderer.autoClear,
      tone = renderer.toneMapping;
    try {
      renderer.autoClear = false;
      renderer.toneMapping = T.ACESFilmicToneMapping;
      renderer.render(scene, camera);
    } finally {
      renderer.autoClear = clear;
      renderer.toneMapping = tone;
    }
  }
  return { inverse, rest, proxy, draw, bounds };
}
export async function facades(
  volumes,
  roads,
  base,
  plan = facadePlan(volumes, roads),
) {
  const group = new T.Group();
  const { profiles, cells } = plan;
  const hero = profiles.get(landmark);
  const [material, entry] = await Promise.all([
    surfaces(),
    entrance(hero, base),
  ]);
  const walls = [material, glazing(material)];
  const reflect = streetReflection(walls[1]);
  const tiles = Array.from(cells.values(), (items) => {
    const coarse = geometry(items, base, false);
    const mesh = new T.Mesh(coarse, walls);
    group.add(mesh);
    return { items, coarse, mesh };
  });
  const entryTile = tiles.find((tile) => tile.items.includes(hero));
  const streetGeometry = geometry(
    entryTile.items.map((p) => (p === hero ? entry.rest : p)),
    base,
    true,
  );
  const frustum = new T.Frustum(),
    matrix = new T.Matrix4(),
    cache = new Set();
  const sun = new T.OrthographicCamera(-55, 55, 55, -55, 1, 310);
  const depth = new T.MeshDepthMaterial({ side: T.DoubleSide });
  const buffer = new T.WebGLRenderTarget(shadowSize, shadowSize, {
    depthTexture: new T.DepthTexture(shadowSize, shadowSize),
  });
  const { sunlight, shadowView, shadowMapLocal } = material.uniforms;
  const { closeDepth, projectionInfo, screenSize } = material.uniforms;
  const lighting = {
    sunlight,
    shadowView,
    shadowMapLocal,
    closeDepth,
    projectionInfo,
    screenSize,
  };
  const nearby = new T.WebGLRenderTarget(1, 1, {
    depthTexture: new T.DepthTexture(1, 1),
  });
  const casters = [];
  const materials = new Map();
  function addCasters(...groups) {
    for (const g of groups) {
      casters.push(g);
      for (const obj of g.children) {
        if (!obj.isInstancedMesh) continue;
        const mat = obj.material;
        const cutout = mat.alphaTest > 0 && !!mat.map;
        const pass = cutout
          ? new T.MeshDepthMaterial({
              side: T.DoubleSide,
              map: mat.map,
              alphaTest: obj.userData.foliage ? 0.58 : mat.alphaTest,
            })
          : depth;
        materials.set(obj, { mat, pass });
        lightInstances(mat, lighting, !!obj.userData.foliage);
      }
    }
  }
  let lastPass = "";
  const previous = new T.Vector3(Infinity, 0, Infinity);
  function update(camera, scale, target, renderer) {
    camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(
      matrix.multiplyMatrices(
        camera.projectionMatrix,
        camera.matrixWorldInverse,
      ),
    );
    camera.getWorldDirection(material.uniforms.eye.value).negate();
    let dirty = false;
    const showEntry =
      camera.isPerspectiveCamera && entry.bounds.distanceToPoint(target) < 78;
    entry.proxy.visible = showEntry;
    for (const tile of tiles) {
      if (tile === entryTile && showEntry) {
        if (tile.mesh.geometry !== streetGeometry) dirty = true;
        tile.mesh.geometry = streetGeometry;
        continue;
      }
      if (
        scale >= 9 &&
        (!camera.isPerspectiveCamera ||
          tile.coarse.boundingSphere.distanceToPoint(target) < 42) &&
        frustum.intersectsSphere(tile.coarse.boundingSphere)
      ) {
        if (!tile.fine) tile.fine = geometry(tile.items, base, true);
        if (tile.mesh.geometry !== tile.fine) dirty = true;
        tile.mesh.geometry = tile.fine;
        cache.delete(tile);
        cache.add(tile);
      } else tile.mesh.geometry = tile.coarse;
    }
    material.uniforms.sunlight.value = scale >= 16 ? 1 : 0;
    const pass = camera.isPerspectiveCamera
      ? "walk" + casters[0].visible + showEntry
      : "map";
    if (
      scale >= 16 &&
      (dirty || lastPass !== pass || previous.distanceTo(target) > 9)
    ) {
      lastPass = pass;
      previous.copy(target);
      sun.position
        .set(-0.68, 1, 0.46)
        .normalize()
        .multiplyScalar(148)
        .add(target);
      sun.lookAt(target);
      sun.updateMatrixWorld();
      // Keep projected texels aligned when the cached sun camera follows the walk.
      const unit = 110 / shadowSize;
      for (const row of [12, 13]) {
        const m = sun.matrixWorldInverse.elements;
        m[row] = Math.round(m[row] / unit) * unit;
      }
      sun.matrixWorld.copy(sun.matrixWorldInverse).invert();
      sun.position.setFromMatrixPosition(sun.matrixWorld);
      material.uniforms.shadowView.value.multiplyMatrices(
        sun.projectionMatrix,
        sun.matrixWorldInverse,
      );
      const original = renderer.getRenderTarget();
      for (const t of tiles) t.mesh.material = depth;
      renderer.setRenderTarget(buffer);
      const clear = renderer.autoClear;
      try {
        renderer.render(group, sun);
        if (camera.isPerspectiveCamera) {
          renderer.autoClear = false;
          if (showEntry) renderer.render(entry.proxy, sun);
          for (const [obj, { pass }] of materials) obj.material = pass;
          for (const g of casters) if (g.visible) renderer.render(g, sun);
        }
      } finally {
        renderer.autoClear = clear;
        renderer.setRenderTarget(original);
        for (const t of tiles) t.mesh.material = walls;
        for (const [obj, { mat }] of materials) obj.material = mat;
      }
      material.uniforms.shadowMapLocal.value = buffer.depthTexture;
    }
    if (camera.isPerspectiveCamera) {
      const size = renderer.getDrawingBufferSize(screenSize.value);
      nearby.setSize(size.x, size.y);
      const proj = camera.projectionMatrix.elements;
      projectionInfo.value.set(
        1 / proj[0],
        1 / proj[5],
        camera.near,
        camera.far,
      );
      const original = renderer.getRenderTarget();
      try {
        for (const t of tiles) {
          t.mesh.visible =
            t.mesh.geometry !== t.coarse &&
            t.coarse.boundingSphere.distanceToPoint(camera.position) < 24;
          t.mesh.material = depth;
        }
        renderer.setRenderTarget(nearby);
        renderer.render(group, camera);
        closeDepth.value = nearby.depthTexture;
      } finally {
        renderer.setRenderTarget(original);
        for (const t of tiles) {
          t.mesh.material = walls;
          t.mesh.visible = true;
        }
      }
    }
    for (const t of cache) {
      if (cache.size <= 32) break;
      if (t.mesh.geometry === t.fine) continue;
      t.fine.dispose();
      t.fine = null;
      cache.delete(t);
    }
  }
  return {
    group,
    profiles,
    lighting,
    entry,
    addCasters,
    reflect(scene, eye, renderer, sky) {
      reflect(scene, eye, renderer, tiles, frustum, sky);
    },
    update,
    mark(p) {
      material.uniforms.marked.value = p?.index ?? -1;
    },
    landmark: profiles.get(landmark),
  };
}
