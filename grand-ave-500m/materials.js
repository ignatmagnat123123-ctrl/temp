import * as T from "three";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";

export function paint(width, height, draw) {
  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  draw(c.getContext("2d"), width, height);
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export async function materials(scene, progress) {
  const loader = new T.TextureLoader();
  const assets = new URL("./assets/", import.meta.url).href;
  let total = 0;
  const tick = () => progress(++total, 22);
  const mats = {};
  async function surface(key, id, meters, scale, normal, roughness) {
    const [map, normalMap, roughnessMap] = await Promise.all(
      [id.includes("brick") ? "diffuse" : "diff", "nor_gl", "rough"].map(
        async (part) => {
          const t = await loader.loadAsync(assets + id + "_" + part + ".jpg");
          t.wrapS = t.wrapT = T.RepeatWrapping;
          t.anisotropy = 8;
          tick();
          return t;
        },
      ),
    );
    map.colorSpace = T.SRGBColorSpace;
    const m = new T.MeshStandardMaterial({
      map,
      normalMap,
      roughnessMap,
      normalScale: new T.Vector2(normal, normal),
      roughness,
    });
    m.color.setRGB(...scale);
    m.userData.metric = meters;
    mats[key] = m;
  }
  await Promise.all([
    surface(
      "stone",
      "travertine005",
      [4.85, 1.41],
      [6.29, 4.88, 3.35],
      0.37,
      0.91,
    ),
    surface(
      "walk",
      "brushed_concrete",
      [3.7, 3.7],
      [1.75, 1.49, 1.26],
      0.32,
      1.12,
    ),
    surface("street", "asphalt_02", [8.3, 7.3], [0.71, 0.68, 0.67], 0.86, 1),
    surface(
      "brick",
      "brick_wall_003",
      [1.47, 1.47],
      [0.46, 0.28, 0.29],
      0.67,
      1,
    ),
    surface(
      "base",
      "granite_tile",
      [0.65, 0.65],
      [1.28, 1.15, 1.09],
      0.65,
      0.85,
    ),
    surface(
      "tile",
      "concrete_floor_02",
      [2.25, 2.25],
      [1.16, 1.21, 1.25],
      0.4,
      0.93,
    ),
    ...["diff", "nor_gl", "alpha"].map(async (part) => {
      const t = await loader.loadAsync(assets + "shrub_" + part + ".jpg");
      if (part === "diff") t.colorSpace = T.SRGBColorSpace;
      t.anisotropy = 4;
      mats["leaf_" + part] = t;
      tick();
    }),
    new HDRLoader().loadAsync(assets + "urban_street_03.hdr").then((t) => {
      t.mapping = T.EquirectangularReflectionMapping;
      scene.environment = t;
      scene.background = paint(16, 512, (c, w, h) => {
        const grad = c.createLinearGradient(0, 0, 0, h);
        grad.addColorStop(0, "#83afd0");
        grad.addColorStop(0.58, "#dae5ed");
        grad.addColorStop(1, "#eee8df");
        c.fillStyle = grad;
        c.fillRect(0, 0, w, h);
      });
      scene.environmentRotation.y = scene.backgroundRotation.y = 1.35;
      scene.backgroundBlurriness = 0;
      scene.environmentIntensity = 0.72;
      tick();
    }),
  ]);
  // Mineral deposits and thin vertical runs beneath the stone reveals.
  mats.stone.onBeforeCompile = (s) => {
    s.uniforms.speckle = { value: mats.walk.map };
    s.fragmentShader =
      "uniform sampler2D speckle;\n" +
      s.fragmentShader.replace(
        "#include <map_fragment>",
        `
      vec3 slab=texture2D(map,vMapUv).rgb;
      float pits=texture2D(speckle,vMapUv*vec2(4.,1.3)).r;
      float wash=texture2D(speckle,vMapUv*vec2(2.4,.15)).g;
      vec3 mixStone=mix(slab,vec3(.129,.092,.068),.33);
      diffuseColor.rgb*=mixStone*(.93+.37*pits+.20*wash);
      diffuseColor.rgb+=smoothstep(.41,.6,pits)*.094;
    `,
      );
  };
  // Break up large-scale repeats across the road. Keep fine aggregate in the normal map.
  mats.street.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <map_fragment>",
      `
      vec2 uv0=vMapUv;
      vec2 uv1=mat2(.8,.6,-.6,.8)*uv0+vec2(.31,.82);
      float blend=smoothstep(-.4,.48,sin(uv0.y*5.2+uv0.x*2.7)+.62*cos(uv0.x*7.8-uv0.y*3.1));
      diffuseColor*=mix(texture2D(map,uv0),texture2D(map,uv1),blend);
      diffuseColor.rgb*=.91+.065*sin(uv0.y*23.)+.04*cos(uv0.y*34.);
    `,
    );
  };
  const metal = (color, metalness = 0.6, roughness = 0.38) =>
    new T.MeshStandardMaterial({ color, metalness, roughness });
  mats.frame = metal(0x4b4949, 0.52, 0.3);
  mats.panel = metal(0x685b58, 0.36, 0.38);
  mats.panel.roughnessMap = mats.walk.roughnessMap.clone();
  mats.panel.roughnessMap.needsUpdate = true;
  mats.panel.roughnessMap.repeat.set(1.38, 0.74);
  mats.panel.normalMap = mats.walk.normalMap.clone();
  mats.panel.normalMap.repeat.set(0.85, 0.45);
  mats.panel.normalMap.needsUpdate = true;
  mats.panel.normalScale.set(0.022, 0.022);
  mats.panel.roughness = 0.57;
  mats.panel.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace(
      "#include <roughnessmap_fragment>",
      `
      #include <roughnessmap_fragment>
      float streak=texture2D(roughnessMap,vRoughnessMapUv*vec2(1.7,.28)).g;
      float drip=texture2D(roughnessMap,vRoughnessMapUv*vec2(3.2,.06)).g;
      diffuseColor.rgb*=.78+.23*streak+.08*drip;
      roughnessFactor+=.09*(drip-.5);
    `,
    );
  };
  mats.black = metal(0x181a1e, 0.27, 0.54);
  mats.chrome = metal(0xc3bdb3, 0.87, 0.19);
  // A separate reflected ray keeps the transparent shopfront readable at grazing angles.
  mats.glass = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    premultipliedAlpha: true,
    uniforms: {
      patina: { value: mats.walk.roughnessMap },
      sky: { value: scene.environment },
      strength: { value: 1 },
      worldToStreet: { value: new T.Matrix4() },
    },
    vertexShader: `
      varying vec3 wp,wn;
      varying vec2 pane;
      void main(){
        pane=uv;
        wp=position;
        wn=normal;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec3 wp,wn;
      varying vec2 pane;
      uniform sampler2D sky,patina;
      uniform float strength;
      uniform mat4 worldToStreet;
      void main(){
        vec3 eye=normalize((worldToStreet*vec4(cameraPosition,1.)).xyz-wp);
        vec2 stp=vec2(dot(wp.xz,vec2(wn.z,-wn.x)),wp.y);
        float dust=texture2D(patina,stp*.46).g;
        vec2 b=pane-.5;
        float edge=min(.5-abs(b.x),.5-abs(b.y));
        vec2 bend=.0032*b-.012*b*exp(-max(edge,0.)*32.)+.00064*sin(stp*13.);
        vec3 n=normalize(wn+vec3(wn.z*bend.x,bend.y,-wn.x*bend.x));
        vec3 ray=reflect(-eye,n);
        // The panorama was shot beside parked cars. Reproject to a wider street.
        float angle=atan(ray.z,ray.x)/6.2831853;
        float u=.384+(angle-.408)*1.79;
        float v=.506+asin(clamp(ray.y,-1.,1.))/3.14159265*2.08;
        if(wp.z< -2.)u+=.099;
        vec2 st=vec2(fract(u),clamp(v,.01,.99));
        // Secondary reflection from the inner pane of an insulating glass unit.
        vec3 env=mix(texture2D(sky,st).rgb,texture2D(sky,st+vec2(.00062,-.00015)).rgb,.13);
        float ndv=clamp(dot(eye,n),0.,1.);
        float fres=.078+.85*pow(1.-ndv,4.4);
        float reveal=smoothstep(.04,.31,edge);
        float grime=(1.-reveal)*.08+.025*pow(abs(dust-.45)*2.,2.);
        float awning=wp.z < -2. && wn.z>.9 ? 1.-.87*smoothstep(3.42,3.92,wp.y):1.;
        float refl=wn.x>.9?.075:1.;
        float paneAlpha=wn.x>.9 ? .16 : clamp(.268+fres*.58+grime+.035*(1.-reveal),.18,.84);
        vec3 energy=env/(1.+1.26*env);
        energy*=mix(vec3(1.),vec3(.64,.89,1.13),smoothstep(.59,.85,v));
        if(wp.z < -2. && wp.y < 3.2){
          energy*=mix(.45,.86,smoothstep(.35,1.72,wp.y));
          paneAlpha*=.92;
        }
        if(wn.z>.9&&wp.z< -2.&&wp.y>3.32){
          float rim=smoothstep(.43,.438,pane.y+.04*wp.x);
          energy=mix(vec3(.44,.55,.64),vec3(.199,.105,.034),rim);
          awning=.76;
        }
        energy*=vec3(.86,.95,1.)*strength*refl*awning*(fres*1.3+.68);
        gl_FragColor=vec4(energy+vec3(.007,.009,.009)*(.32+grime*6.),paneAlpha);
      }`,
  });
  return mats;
}
