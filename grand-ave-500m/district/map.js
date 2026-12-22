import { streetView } from "./walk.js";
import { streetKit } from "./street-kit.js";
import { grove, gardens, lawn } from "./trees.js";
import { approaches } from "./housing.js";
import { facades, sunShader, contactShader, facadePlan } from "./facades.js";
import { massing } from "./buildings.js";
import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

const $ = (s) => document.querySelector(s);
const fmt = (n, d = 2) => n.toFixed(d).replace(".", ",");
const canvas = $("canvas");
const R = 500,
  base = 280;
const imgSide = 1024;
async function get(path) {
  const r = await fetch(path);
  if (!r.ok) throw Error(path);
  return r;
}

// The same projected, metre-based coordinate system drives every layer.
// Pixel centres are half a sample in from the edges.
function sampler(grid) {
  return (x, z) => {
    const u = 1023.5 + 2 * x,
      v = 1023.5 + 2 * z;
    const ix = Math.floor(u),
      iy = Math.floor(v),
      a = u - ix,
      b = v - iy,
      o = iy * 2048 + ix;
    return (
      ((grid[o] * (1 - a) + grid[o + 1] * a) * (1 - b) +
        (grid[o + 2048] * (1 - a) + grid[o + 2049] * a) * b) /
      100
    );
  };
}

function terrain(height) {
  // Grow each ring's segment count with its radius, triangulating adjacent
  // rings with different counts. The outside edge follows the 500 m circle.
  const pos = [0, height(0, 0) - base, 0],
    uv = [0.5, 0.5],
    indices = [];
  let start = 0,
    last = 1;
  for (let radius = 2; radius <= R; radius += 2) {
    const first = pos.length / 3,
      count = Math.ceil((Math.PI * radius) / 4) * 4;
    for (let i = 0; i < count; i++) {
      const theta = (i * 2 * Math.PI) / count,
        x = radius * Math.cos(theta),
        z = radius * Math.sin(theta);
      pos.push(x, height(x, z) - base, z);
      uv.push(0.5 + x / imgSide, 0.5 - z / imgSide);
    }
    let i = 0,
      j = 0;
    while (j < count || i < last) {
      const a = start + (i % last),
        b = first + (j % count);
      if (j < count && (last === 1 || (j + 1) * last <= (i + 1) * count)) {
        indices.push(a, first + ((j + 1) % count), b);
        j++;
      } else {
        if (last > 1) indices.push(a, start + ((i + 1) % last), b);
        i++;
      }
    }
    start = first;
    last = count;
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

function skirt(height, mult) {
  const pos = [],
    colors = [],
    indices = [];
  const bands = [
    [0, 0x646348],
    [1.3, 0x534c3e],
    [2, 0xa59982],
    [0.36, 0x564f43],
    [3.5, 0xb7aa94],
    [0.6, 0x948975],
    [4, 0xa49882],
    [1, 0x8e816e],
    [0, 0x7d715e],
  ];
  const count = 1572,
    levels = bands.length;
  for (let i = 0; i <= count; i++) {
    const angle = (i * Math.PI * 2) / count,
      x = R * Math.cos(angle),
      z = R * Math.sin(angle);
    const top = (height(x, z) - base) * mult;
    let y = top;
    for (let j = 0; j < levels; j++) {
      const [d, tint] = bands[j];
      y -= d;
      // Keep the bottom level even when exaggerating height.
      if (j === levels - 1) y = -23 - (mult - 1) * 5;
      pos.push(x, y, z);
      const c = new T.Color(tint).multiplyScalar(
        (0.89 + 0.1 * Math.cos(angle + 1.1)) *
          (0.96 + 0.04 * Math.sin(i * 12.83)),
      );
      colors.push(c.r, c.g, c.b);
      const k = i * levels + j;
      if (i < count && j < levels - 1)
        indices.push(k, k + 1, k + levels, k + 1, k + levels + 1, k + levels);
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  g.setIndex(indices);
  return g;
}

function streets(features) {
  const c = document.createElement("canvas");
  c.width = c.height = 4096;
  const ctx = c.getContext("2d");
  ctx.scale(4, 4);
  ctx.translate(512, 512);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  function line(way, w, stroke, dash = []) {
    ctx.beginPath();
    ctx.setLineDash(dash);
    ctx.lineWidth = w;
    ctx.strokeStyle = stroke;
    way.points.forEach(([x, z], i) =>
      i ? ctx.lineTo(x, z) : ctx.moveTo(x, z),
    );
    ctx.stroke();
  }
  const road = features.filter(
    (w) => !["footway", "construction", "crossing"].includes(w.kind),
  );
  for (const w of features)
    if (w.kind === "footway") {
      line(w, w.width + 0.62, "#746e61");
      line(w, w.width, "#f1dfb8");
    }
  for (const w of road) line(w, w.width + 1.15, "#d4cbb6");
  for (const w of road)
    line(w, w.width, w.kind === "service" ? "#717674" : "#4d5554");
  for (const w of road)
    if (w.kind === "secondary" || w.kind === "tertiary")
      line(w, 0.44, "#e3bf72", [4, 4]);
  for (const w of features) {
    if (w.kind === "crossing") line(w, w.width, "#fff9e8", [0.59, 0.66]);
    if (w.kind === "construction") line(w, 2.18, "#f46132", [3.4, 2.5]);
  }
  const tex = new T.CanvasTexture(c);
  tex.anisotropy = 8;
  return tex;
}

function shader(photo, paths, mask, forest, kit, lighting) {
  return new T.ShaderMaterial({
    uniforms: {
      ...lighting,
      entryInverse: { value: new T.Matrix4() },
      insideShop: { value: false },
      photo: { value: photo },
      paths: { value: paths },
      mask: { value: mask },
      crownShade: { value: forest.shade },
      grass: { value: forest.grass },
      grassN: { value: forest.grassN },
      showTrees: { value: true },
      surfaces: { value: kit.mask },
      nearMask: { value: kit.local },
      maskCenter: { value: kit.center },
      asphaltN: { value: kit.asphaltN },
      asphaltR: { value: kit.asphaltR },
      concreteN: { value: kit.concreteN },
      concreteR: { value: kit.concreteR },
      asphalt: { value: kit.asphalt },
      concrete: { value: kit.concrete },
      mode: { value: 1 },
      vertical: { value: 1 },
    },
    vertexShader: `
    varying vec2 coord;
    varying float h;
    varying vec3 n;
    uniform float vertical;
    void main(){
      h=position.y+280.;coord=uv;
      n=normalize(vec3(normal.x*vertical,normal.y,normal.z*vertical));
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    }`,
    fragmentShader: `
    uniform sampler2D photo,paths,mask,crownShade,surfaces,asphalt,concrete,grass,grassN;uniform bool showTrees;
    ${sunShader}
    ${contactShader}
    uniform int mode; uniform mat4 entryInverse;uniform bool insideShop;
    uniform sampler2D nearMask,asphaltN,asphaltR,concreteN,concreteR;
    uniform vec2 maskCenter;
    varying vec3 n;
    float randomSlab(vec2 tile){
      vec3 q=fract(tile.xyx*vec3(.1031,.103,.0973));
      q+=dot(q,q.yzx+33.33);
      return fract((q.x+q.y)*q.z);
    }
    float relief(vec3 bump,float roughness,vec3 v){
      vec3 normal=normalize(n+vec3(bump.x,0.,-bump.y)*.86);
      vec3 sun=normalize(vec3(-.68,1.,.46));
      float sheen=pow(max(0.,dot(normal,normalize(sun+v))),16.);
      float grazing=pow(1.-clamp(dot(v,normal),0.,1.),4.);
      return .48+.66*max(0.,dot(normal,sun))+(1.-roughness)*(.29*sheen+.23*grazing);
    }
    varying vec2 coord;
    varying float h;
    vec3 palette(float t){
      vec3 a=mix(vec3(.26,.41,.42),vec3(.57,.68,.58),smoothstep(.0,.32,t));
      a=mix(a,vec3(.835,.81,.62),smoothstep(.22,.55,t));
      a=mix(a,vec3(.82,.62,.44),smoothstep(.48,.8,t));
      return mix(a,vec3(.67,.39,.30),smoothstep(.75,1.,t));
    }
    void main(){
      // Both the aerial and line texture are encoded in display space.
      vec3 image=texture2D(photo,coord).rgb;
      vec4 street=texture2D(paths,coord);
      float light=dot(normalize(n),normalize(vec3(-.6,.79,-.56)));
      vec3 rgb=image;
      if(mode==1){
        vec3 base=mix(image,vec3(dot(image,vec3(.3,.56,.14))),.22);
        base=base*vec3(.98,1.,.945)+vec3(.021,.017,.007);
        rgb=mix(base,street.rgb,.84*street.a)*clamp(1.+.57*(light-.69),.63,1.14);
      }
      if(mode==2){
        float dz=max(.0001,fwidth(h));
        float lines=1.-smoothstep(.15,.96,abs(fract(h+.5)-.5)/dz);
        vec3 land=palette(clamp((h-275.11)/8.17,.0,1.));
        land*=clamp(.65+.54*light,.52,1.22);
        land*=1.-.32*lines*(1.-smoothstep(.22,.68,dz));
        rgb=mix(land,street.rgb,street.a*.68);
      }
      if(mode>=3){
        vec3 layer=texture2D(mask,coord).rgb;
        float lum=dot(image,vec3(.27,.58,.15));
        vec3 lawn=mix(vec3(.48,.545,.395),vec3(.93,.88,.76),1.-smoothstep(-.04,.085,image.g-image.r));
        vec3 land=mix(lawn,image,.21)*(.82+.34*lum);
        float hatch=smoothstep(.42,.52,fract((coord.x+coord.y)*205.));
        land=mix(land,mix(vec3(.99,.78,.55),vec3(.83,.46,.25),hatch),layer.r);
        vec3 road=mix(street.rgb,vec3(.78,.76,.69),.23);
        rgb=mix(land,road,street.a*.94)*clamp(.8+.25*light,.7,1.1);
        if(mode==4){
          vec3 kind=texture2D(surfaces,coord).rgb;
          vec2 pos=vec2(coord.x-.5,.5-coord.y)*1024.;
          if(insideShop){
            vec3 q=(entryInverse*vec4(pos.x,h-280.,pos.y,1.)).xyz;
            if(q.x> -8.02 && q.x<6.28 && q.z<-.018 && q.z> -7.9)discard;
          }
          vec2 local=pos-maskCenter;
          if(!isOrthographic){
            float blend=smoothstep(22.,28.,max(abs(local.x),abs(local.y)));
            kind=mix(texture2D(nearMask,vec2(.5)+local*vec2(1.,-1.)/81.92).rgb,kind,blend);
          }
          vec3 viewDir=isOrthographic?vec3(0.,1.,0.):normalize(cameraPosition-vec3(pos.x,h-280.,pos.y));
          vec2 path=pos/4.86+vec2(.054*sin(.67*pos.y),.023*sin(.41*pos.x));
          vec2 aggregate=mat2(.8,-.6,.6,.8)*pos/2.39;
          vec3 small=texture2D(asphalt,aggregate).rgb;
          vec3 chip=mix(texture2D(asphalt,path).rgb,small,.3);
          vec2 slabUV=pos/vec2(1.87,1.84);
          vec2 slab=floor(slabUV+.5);
          float batch=randomSlab(slab);
          vec2 screed=pos/3.72+vec2(batch,batch*.6);
          vec3 grit=textureGrad(concrete,screed,dFdx(pos)/3.72,dFdy(pos)/3.72).rgb;
          float variation=texture2D(concrete,pos/19.4).r;
          float finish=texture2D(asphaltR,path).r;
          float stoneFinish=textureGrad(concreteR,screed,dFdx(pos)/3.72,dFdy(pos)/3.72).r;
          vec3 tarBump=texture2D(asphaltN,path).rgb*2.-1.;
          vec3 slabBump=textureGrad(concreteN,screed,dFdx(pos)/3.72,dFdy(pos)/3.72).rgb*2.-1.;
          vec3 tarmac=chip*vec3(.849,.89,.965)*(.74+.52*variation);
          tarmac*=relief(tarBump,finish,viewDir)*(.29+.71*kind.r);
          vec3 cement=grit*vec3(1.41,1.436,1.47)+vec3(.10,.104,.11);
          vec2 seam=abs(fract(slabUV)-.5);
          float dist=min(seam.x,seam.y);
          float aa=clamp(fwidth(dist)*.65,.0007,.045);
          float joint=(1.-smoothstep(.002-aa,.005+aa,dist+.006*(small.r-.24)))*min(1.,.006/aa);
          float edge=1.-smoothstep(.007,.023+aa,dist);
          cement*=relief(slabBump,stoneFinish,viewDir)*(.932+.12*batch);
          cement*=(1.-.44*joint+.064*edge-.14*exp(-dist*16.));
          float green=smoothstep(-.02,.054,image.g-image.r);
          vec3 yard=mix(vec3(.59,.55,.44),vec3(.43,.505,.267),green);
          vec2 turf=pos/3.65;
          vec3 blades=mix(texture2D(grass,turf).rgb,texture2D(grass,vec2(-pos.y,pos.x)/5.63).rgb,.29);
          vec3 tuft=texture2D(grassN,turf).rgb*2.-1.;
          yard=mix(yard,blades*vec3(.8,1.015,.71),.51+.39*green);
          yard*=(.71+.52*variation+.21*chip.r)*(.93+.19*dot(tuft,normalize(vec3(-.68,-.46,1.))));
          if(showTrees){
            vec3 soil=texture2D(crownShade,coord).rgb;
            float bare=smoothstep(.19,.751,soil.b-soil.r+.59*(blades.g-.5));
            yard=mix(yard,blades*vec3(.689,.597,.5)*(.61+chip.g),bare*.92);
          }
          rgb=mix(yard,cement,smoothstep(.35,.68,kind.g));
          rgb=mix(rgb,tarmac,smoothstep(.38,.62,kind.r));
          vec3 paint=mix(vec3(.968,.709,.18),vec3(.915,.902,.84),smoothstep(.018,.19,kind.g));
          float intact=smoothstep(.103,.235,small.g+.33*(chip.g-.28));
          float coverage=kind.b*mix(.24,.91,intact)*smoothstep(.46,.79,kind.r);
          rgb=mix(rgb,paint*(.58+chip.r*1.14)*(.86+.3*variation),coverage);
          rgb=mix(rgb,isOrthographic?land:mix(cement,grit,.62),layer.r*.89);
          rgb*=clamp(.8+.24*light,.63,1.1);
        }
        float crown=(mode==4&&showTrees)?texture2D(crownShade,coord).r:1.;
        float baked=(1.-.46*layer.g-.41*layer.b)*crown;
        if(mode==4&&!isOrthographic){
          vec3 p=vec3((coord.x-.5)*1024.,h-280.,(.5-coord.y)*1024.);
          float direct=visibility(normalize(n),p);
          float fade=smoothstep(32.,46.,distance(cameraPosition,p));
          vec3 radiance=mix(vec3(.61,.683,.79),vec3(1.115,1.065,.975),direct);
          radiance*=mix(.58,1.,crown)*(1.-.35*layer.b);
          rgb*=mix(radiance,vec3(baked),fade)*contact(normalize(n),p);
        }else rgb*=baked;
      }
      if(!isOrthographic)rgb=mix(rgb,vec3(.837,.866,.895),smoothstep(42.,229.,distance(cameraPosition.xz,vec2(coord.x-.5,.5-coord.y)*1024.)));
      gl_FragColor=vec4(rgb,1.);
    }`,
  });
}

function shadow() {
  const img = document.createElement("canvas");
  img.width = img.height = 512;
  const ctx = img.getContext("2d"),
    g = ctx.createRadialGradient(256, 256, 0, 256, 256, 256);
  for (const [x, a] of [
    [0, 0.36],
    [0.74, 0.34],
    [0.806, 0.28],
    [0.87, 0.095],
    [1, 0],
  ])
    g.addColorStop(x, "rgba(39,31,16," + a + ")");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 512);
  const mesh = new T.Mesh(
    new T.PlaneGeometry(1212, 1212),
    new T.MeshBasicMaterial({
      map: new T.CanvasTexture(img),
      transparent: true,
      depthWrite: false,
    }),
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(12, -23.3, 17);
  return mesh;
}
async function start() {
  const [info, raw, photo, volumes, vegetation, furniture] = await Promise.all([
    get("streets.json").then((r) => r.json()),
    get("terrain.bin").then((r) => r.arrayBuffer()),
    new T.TextureLoader().loadAsync("naip-2025.jpg"),
    get("buildings.json").then((r) => r.json()),
    get("trees.json").then((r) => r.json()),
    get("street-kit.json").then((r) => r.json()),
  ]);
  if (raw.byteLength !== 8388608 || photo.image.width !== 2048)
    throw Error("Неверные размеры исходных данных");
  photo.anisotropy = 8;
  const height = sampler(new Uint16Array(raw));
  const renderer = new T.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
    preserveDrawingBuffer: true,
  });
  const scene = new T.Scene(),
    camera = new T.OrthographicCamera(-800, 800, 550, -550, 1, 6000);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = false;
  controls.screenSpacePanning = false;
  controls.minPolarAngle = 0.001;
  controls.maxPolarAngle = 1.37;
  controls.minZoom = 0.72;
  controls.maxZoom = 90;
  const model = massing(volumes, base);
  $("output").textContent = "Загружаю материалы улиц и фасадов…";
  const plan = facadePlan(volumes, info.streets);
  const walks = approaches(
    plan.profiles,
    info.streets,
    height,
    vegetation.trees,
  );
  const street = streetKit(furniture, info.streets, height, base, walks);
  const [skins, forest, kit] = await Promise.all([
    facades(volumes, info.streets, base, plan),
    grove(vegetation.trees, height, base, street),
    street,
  ]);
  for (const light of [...forest.group.children])
    if (light.isLight) kit.group.add(light);
  gardens(forest, skins.profiles, kit.mask, height, base);
  skins.addCasters(forest.group, kit.group);
  scene.add(model.group, skins.group, forest.group, kit.group);
  canvas.dataset.facades = String(skins.profiles.size);
  controls.zoomSpeed = 1.38;
  const ground = new T.Mesh(
    terrain(height),
    shader(
      photo,
      streets(info.streets),
      model.mask,
      forest,
      kit,
      skins.lighting,
    ),
  );
  const side = new T.Mesh(
    skirt(height, 1),
    new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide }),
  );
  const floor = shadow();
  const grassland = lawn(ground, sunShader, forest.exclusion);
  scene.add(ground, side, floor, grassland.mesh);
  const buttons = [...document.querySelectorAll("nav [data-mode]")],
    stops = [],
    pins = [];
  let vertical = 1,
    selected = 4,
    mode = 1,
    ready = false,
    scheduled = false,
    span,
    gap = 0;
  function render() {
    scheduled = false;
    if (!ready) return;
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    const scale = (w * camera.zoom) / span;
    const shift = gap / (2 * scale);
    camera.left = -span / 2 - shift;
    camera.right = span / 2 - shift;
    camera.updateProjectionMatrix();
    kit.group.visible = mode === 4;
    forest.group.visible =
      mode === 4 && ground.material.uniforms.showTrees.value;
    grassland.mesh.visible = walk.enabled && forest.group.visible;
    side.visible = floor.visible = !walk.enabled;
    ground.material.uniforms.insideShop.value = false;
    if (walk.enabled) {
      const eye = walk.update();
      kit.follow(eye.position);
      forest.follow(forest.group.visible ? eye.position : null);
      if (grassland.mesh.visible) grassland.follow(eye.position);
      skins.update(eye, 24, eye.position, renderer);
      ground.material.uniforms.insideShop.value = skins.entry.proxy.visible;
      ground.material.uniforms.entryInverse.value = skins.entry.inverse;
      skins.reflect(scene, eye, renderer, walk.sky);
      renderer.render(scene, eye);
      if (skins.entry.proxy.visible) skins.entry.draw(renderer, eye);
      return;
    }
    forest.follow(null);
    if (mode === 4) skins.update(camera, scale, controls.target, renderer);
    renderer.render(scene, camera);
    $("main").classList.toggle(
      "detail",
      camera.zoom > 1.08 || controls.target.length() > 32,
    );
    const bearing = controls.getAzimuthalAngle();
    $("#compass").style.transform = "rotate(" + bearing + "rad)";
    $("#top").setAttribute(
      "aria-pressed",
      String(controls.getPolarAngle() < 0.015),
    );
    const meter =
      [200, 100, 50, 25, 10, 5, 2, 1].find((m) => scale * m < 147) || 1;
    $("#meter").style.width = scale * meter + "px";
    $("#meter").textContent = meter + " м";
    const used = [];
    const sorted = [
      selected,
      ...pins.map((_, i) => i).filter((i) => i !== selected),
    ];
    for (const i of sorted) {
      const p = info.points[i],
        pin = pins[i];
      const pos = new T.Vector3(p.x, (p.height - base) * vertical, p.z).project(
        camera,
      );
      const x = (pos.x * 0.5 + 0.5) * w,
        y = (0.5 - pos.y * 0.5) * h - 22;
      const hidden =
        (mode === 4 && scale > 12) ||
        x < 10 ||
        x > w - 10 ||
        y < 13 ||
        y > h - 12 ||
        used.some(([u, v]) => Math.abs(u - x) < 25 && Math.abs(v - y) < 28);
      pin.hidden = hidden;
      if (!hidden) used.push([x, y]);
      pin.style.left = x + "px";
      pin.style.top = y + "px";
    }
    canvas.dataset.ready = "true";
    $("output").hidden = true;
  }
  function queue() {
    if (!scheduled) {
      scheduled = true;
      requestAnimationFrame(render);
    }
  }
  function resize() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2, 3200 / w));
    renderer.setSize(w, h, false);
    gap = $("section").offsetWidth ? Math.min(228, w * 0.21) : 0;
    const ratio = controls.getPolarAngle() < 0.015 ? 1 : 0.73;
    const scale = Math.min((w - gap - 92) / 1020, (h * 0.88) / (1000 * ratio));
    span = (w / scale) * (mode >= 3 && camera.zoom <= 1.08 ? 1.055 : 1);
    // OrbitControls triggers resize on pointer-up, immediately before picking.
    // Use the same off-axis frustum here as in the next rendered frame.
    const left = -span / 2 - (gap * span) / (2 * w * camera.zoom);
    Object.assign(camera, {
      left,
      right: left + span,
      top: (h * 0.5) / scale,
      bottom: (-h * 0.5) / scale,
    });
    camera.updateProjectionMatrix();
    queue();
  }
  function pose(x, z, tilt, azimuth, zoom, y = 0) {
    camera.zoom = zoom;
    controls.target.set(x, y, z);
    camera.position
      .setFromSphericalCoords(1950, tilt, azimuth)
      .add(controls.target);
    controls.update();
    resize();
  }
  function highlight(i, fly = true) {
    inspect(null);
    selected = i;
    const p = info.points[i];
    pins.forEach((b, k) => b.classList.toggle("active", i === k));
    stops.forEach((b, k) => b.setAttribute("aria-pressed", String(i === k)));
    if (fly)
      pose(
        p.x,
        p.z,
        controls.getPolarAngle(),
        controls.getAzimuthalAngle(),
        3.4,
      );
    $("#height").textContent = p.label + " · " + fmt(p.height) + " м";
    queue();
  }
  for (const i of [4, 0, 1, 2, 3]) {
    const p = info.points[i],
      num = i === 4 ? "◎" : "0" + (i + 1);
    const b = document.createElement("button");
    b.innerHTML =
      "<b>" + num + "</b>" + p.label + "<small>" + fmt(p.height) + " м</small>";
    b.onclick = () => highlight(i);
    stops[i] = b;
    $("#stops").append(b);
    const pin = document.createElement("button");
    pin.className = "marker";
    pin.innerHTML =
      num + "<span>" + p.label + " · " + fmt(p.height) + " м</span>";
    pin.setAttribute("aria-label", p.label);
    pin.onclick = () => highlight(i);
    pins[i] = pin;
    $("#markers").append(pin);
    if (i !== 4) {
      const row = document.createElement("div");
      row.textContent = p.label + " — около " + fmt(p.offset, 1) + " м";
      $("#accuracy").append(row);
    }
  }
  const object = $("#object");
  function focus(p) {
    if (mode !== 4) layers(4);
    const { front: s, b } = p;
    const h = Math.min(s.a[2], s.d[2]);
    const magnification = p.hero
      ? 61
      : Math.min(
          70,
          Math.max(14, Math.min(980 / Math.max(10, s.length), 450 / h)),
        );
    const t = p.hero ? 0.225 : 0.5;
    const x = s.a[0] + s.u * t * s.length,
      z = s.a[1] + s.w * t * s.length;
    pose(
      x,
      z,
      p.hero ? 1.34 : 1.18,
      Math.atan2(-s.w, s.u) + (p.hero ? -0.32 : 0.26),
      magnification,
      b.ground - base + h * 0.48,
    );
    inspect({ b, peak: p.peak }, true);
    $("#height").textContent = p.hero
      ? "850 Grand Avenue"
      : b.name || "Фасад здания";
  }
  $("#grand").onclick = () => focus(skins.landmark);
  function inspect(hit, focused = false) {
    skins.mark(null);
    object.replaceChildren();
    if (hit) {
      const { b, peak } = hit;
      const title = document.createElement("strong"),
        stats = document.createElement("div"),
        origin = document.createElement("small");
      title.textContent =
        b.name ||
        {
          garage: "Гараж",
          house: "Жилой дом",
          detached: "Жилой дом",
          apartments: "Многоквартирный дом",
          residential: "Жилой дом",
          commercial: "Коммерческое здание",
          retail: "Магазин",
          church: "Церковь",
          school: "Школа",
          roof: "Навес",
          shed: "Сарай",
          fire_station: "Пожарная часть",
        }[b.kind] ||
        "Здание";
      stats.textContent =
        "Высота ≈ " +
        fmt(peak.h, 1) +
        " м · пятно " +
        Math.round(b.area) +
        " м²";
      origin.textContent = {
        lidar: "По точкам LiDAR · 2022",
        levels: "Оценка по этажности OSM",
        estimate: "Оценка по типу постройки",
      }[peak.source];
      if (b.parts.length > 1) origin.textContent += " · верхняя часть";
      object.append(title, stats, origin);
      const p = skins.profiles.get(b.id);
      if (mode === 4) {
        const note = document.createElement("div");
        note.className = "source";
        note.textContent = p.note;
        object.append(note);
        if (!focused) skins.mark(p);
      }
      if (!focused && !p.canopy) {
        const see = document.createElement("button");
        see.className = "view-front";
        see.textContent = "Рассмотреть фасад ↗";
        see.onclick = () => focus(p);
        object.append(see);
      }
    } else {
      model.clear();
      const p = info.points[selected];
      $("#height").textContent = p.label + " · " + fmt(p.height) + " м";
    }
    queue();
  }
  let down;
  canvas.addEventListener("pointerdown", (e) => {
    down = e.button === 0 ? [e.clientX, e.clientY] : null;
  });
  canvas.addEventListener("click", (e) => {
    if (
      walk.enabled ||
      mode < 3 ||
      !down ||
      Math.hypot(down[0] - e.clientX, down[1] - e.clientY) > 4
    )
      return;
    camera.updateMatrixWorld();
    const rect = canvas.getBoundingClientRect();
    inspect(
      model.pick(
        camera,
        new T.Vector2(
          ((e.clientX - rect.left) * 2) / rect.width - 1,
          1 - ((e.clientY - rect.top) * 2) / rect.height,
        ),
      ),
    );
  });
  function layers(i) {
    if (walk.enabled) walk.exit();
    if (i >= 3 && vertical !== 1) $("#vertical").click();
    model.group.visible = i === 3;
    skins.group.visible = i === 4;
    $("main").classList.toggle("facades", i === 4);
    $("main").classList.toggle("massing", i >= 3);
    inspect(null);
    mode = i;
    resize();
    buttons.forEach((b, k) => b.setAttribute("aria-pressed", String(i === k)));
    ground.material.uniforms.mode.value = i;
    const t = info.terrain;
    $("#legend").innerHTML = [
      "Ортофото · 2025<br>USDA NAIP / MnGeo",
      '<i class="swatch"></i>Дороги и проезды<br><i class="swatch foot"></i>Пешеходные пути<br><i class="swatch building"></i>В строительстве',
      'Высота земли · NAVD88<div class="gradient"></div>' +
        fmt(t.min) +
        " м　　 " +
        fmt(t.max) +
        " м",
      `<strong>${volumes.buildings.length.toLocaleString("ru-RU")} объектов</strong> · ${model.lidar.toLocaleString("ru-RU")} по LiDAR<br><i class="swatch estimate"></i>${volumes.buildings.length - model.lidar} с оценочной высотой<br><i class="swatch site"></i>Зона строительства<br>Нажмите на здание`,
      `<strong>Фасады · 500 м</strong><br>Выберите дом для осмотра<br><i class="swatch site"></i>Зона строительства`,
    ][mode];
    queue();
  }
  buttons.forEach((b, i) => (b.onclick = () => layers(i)));
  $("#vertical").onclick = () => {
    vertical = vertical === 1 ? 5 : 1;
    ground.scale.y = vertical;
    ground.material.uniforms.vertical.value = vertical;
    side.geometry.dispose();
    side.geometry = skirt(height, vertical);
    floor.position.y = -23.3 - (vertical - 1) * 5;
    $("#vertical").textContent = "×" + vertical;
    $("#vertical").setAttribute("aria-pressed", String(vertical === 5));
    queue();
  };
  const home = () => {
    highlight(4, false);
    pose(0, 0, 0.817, mode >= 3 ? -0.42 : 0.32, 1);
  };
  $("#reset").onclick = home;
  $("#top").onclick = () =>
    pose(
      controls.target.x,
      controls.target.z,
      controls.getPolarAngle() < 0.015 ? 0.817 : 0.001,
      0,
      camera.zoom,
      controls.target.y,
    );
  $("#compass").onclick = () =>
    pose(
      controls.target.x,
      controls.target.z,
      controls.getPolarAngle(),
      0,
      camera.zoom,
      controls.target.y,
    );
  function zoom(k) {
    camera.zoom = T.MathUtils.clamp(
      camera.zoom * k,
      controls.minZoom,
      controls.maxZoom,
    );
    camera.updateProjectionMatrix();
    queue();
  }
  $("#trees").onclick = () => {
    const v = ground.material.uniforms.showTrees;
    v.value = !v.value;
    $("#trees").setAttribute("aria-pressed", String(v.value));
    queue();
  };
  $("#plus").onclick = () => zoom(1.38);
  $("#minus").onclick = () => zoom(1 / 1.38);
  $("#about").onclick = () => $("dialog").showModal();
  $("#close").onclick = () => $("dialog").close();
  document.addEventListener("keydown", (e) => {
    if ($("dialog").open || e.altKey || e.ctrlKey || e.metaKey) return;
    if (walk.enabled) return;
    if (e.key === "Escape") inspect(null);
    if (e.key === "Home" || e.key === "0") home();
    if (e.key === "+" || e.key === "=") zoom(1.38);
    if (e.key === "-") zoom(1 / 1.38);
  });
  controls.addEventListener("change", () => {
    // Prevent panning the complete disc out of view.
    const t = controls.target,
      limited = t.clone().setY(0).clampLength(0, 520).setY(t.y);
    camera.position.add(limited.clone().sub(t));
    t.copy(limited);
    queue();
  });
  controls.addEventListener("end", resize);
  new ResizeObserver(resize).observe(canvas);
  const walk = streetView({
    canvas,
    scene,
    controls,
    height,
    base,
    volumes,
    queue,
    openMap: () => layers(4),
  });
  layers(4);
  ready = true;
  home();
}
start().catch((e) => {
  console.error(e);
  $("output").textContent =
    "Не удалось загрузить карту. Проверьте WebGL 2 и локальные файлы.";
});
