import * as T from "three";
import { materials } from "./materials.js";
import { architecture } from "./architecture.js";

const canvas = document.querySelector("canvas"),
  status = document.querySelector("output");
const menu = [...document.querySelectorAll("nav button")],
  toggle = document.querySelector("#light");
const dialog = document.querySelector("dialog");
document.querySelector("#info").onclick = () => dialog.showModal();
document.querySelector("#close").onclick = () => dialog.close();
async function start() {
  const gl = new T.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    preserveDrawingBuffer: true,
  });
  gl.toneMapping = T.ACESFilmicToneMapping;
  gl.toneMappingExposure = 1.04;
  const render = photographicOutput(gl);
  gl.shadowMap.enabled = true;
  gl.shadowMap.type = T.PCFShadowMap;
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(45, 1, 0.08, 120);
  // Matched verticals. View coordinates use pixels of the right-hand image on JLL p. 6.
  camera.position.set(6.45, 1.52, 3.27);
  camera.lookAt(6.45 - 0.807, 1.52, 3.27 - 0.591);
  const views = [
    [655, 376, 1300, 738],
    [404, 433, 423, 247],
    [918, 507, 624, 351],
    [246, 115, 146, 83],
    [263, 736, 509, 272],
    [-577, 847, 840, 457],
    [513, 622, 492, 283],
  ];
  const sun = new T.DirectionalLight(0xffeed9, 2.1);
  sun.target.position.set(-4, 1, 0);
  scene.add(sun.target, sun);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, {
    left: -10,
    right: 10,
    top: 8,
    bottom: -8,
    near: 0.1,
    far: 50,
  });
  sun.shadow.radius = 3.2;
  sun.shadow.bias = -0.00015;
  sun.shadow.normalBias = 0.012;
  const hemi = new T.HemisphereLight(0xe1ecff, 0xf3c59d, 0.74);
  scene.add(hemi);
  for (const [x, z] of [
    [-3, -2],
    [-12, -2],
    [1.5, -4],
    [-0.4, -1.23],
  ]) {
    const bulb = new T.PointLight(0xffbb60, x === -0.4 ? 1.95 : 6, 6, 2);
    bulb.position.set(x, x === -0.4 ? 2.16 : 2.56, z);
    scene.add(bulb);
  }
  const m = await materials(
    scene,
    (i, n) => (status.textContent = "Материалы　" + i + " / " + n),
  );
  const shadeStrength = architecture(scene, m);
  let mode = 0,
    alt = false;
  function show() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    const dpr = Math.min(window.devicePixelRatio, 2, 3000 / w);
    gl.setPixelRatio(dpr);
    gl.setSize(w, h, false);
    const [x, targetY, fw, fh] = views[mode];
    // Keep the known edge of the street study out of the picture on wide displays.
    const factor = Math.max(w / 1320, Math.min(w / fw, h / fh));
    const vw = w / factor,
      vh = h / factor;
    const y =
      mode === 0
        ? targetY + Math.min(115, Math.max(0, (fh - vh) / 2))
        : targetY;
    camera.projectionMatrix.makePerspective(
      ((x - vw / 2 - 640) * 0.08) / 1090,
      ((x + vw / 2 - 640) * 0.08) / 1090,
      ((474 - y + vh / 2) * 0.08) / 1090,
      ((474 - y - vh / 2) * 0.08) / 1090,
      0.08,
      120,
    );
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    render(scene, camera);
    status.hidden = true;
    canvas.dataset.view = String(mode);
    canvas.dataset.light = alt ? "side" : "day";
  }
  function light() {
    shadeStrength.value = alt ? 0 : 1;
    sun.position.set(...(alt ? [9, 5, 4] : [-9, 14, 15]));
    sun.intensity = alt ? 2.65 : 0.88;
    sun.color.setHex(alt ? 0xffd0a6 : 0xfff0dc);
    scene.environmentIntensity = alt ? 0.53 : 1.07;
    m.glass.uniforms.strength.value = alt ? 0.72 : 1;
    toggle.textContent = alt ? "◐　Боковой свет" : "☀　Дневной свет";
    toggle.setAttribute("aria-pressed", String(alt));
    show();
  }
  toggle.onclick = () => {
    alt = !alt;
    light();
  };
  menu.forEach(
    (b, i) =>
      (b.onclick = () => {
        menu[mode].setAttribute("aria-pressed", "false");
        mode = i;
        b.setAttribute("aria-pressed", "true");
        show();
      }),
  );
  window.addEventListener("keydown", (e) => {
    if (!dialog.open && !e.ctrlKey && !e.altKey && /^[1-7]$/.test(e.key))
      menu[Number(e.key) - 1].click();
  });
  new ResizeObserver(show).observe(canvas.parentElement);
  light();
}
start().catch((e) => {
  status.hidden = false;
  status.textContent =
    "Сцену не удалось открыть. Проверьте WebGL 2 и локальные файлы.";
  console.error(e);
});

// Composite after blending the glazing with the interior in linear light.
// Reconstruct short-range contact shadows from neighbouring depth samples.
function photographicOutput(gl) {
  const half = !!gl.extensions.get("EXT_color_buffer_float");
  const rt = new T.WebGLRenderTarget(1, 1, {
    type: half ? T.HalfFloatType : T.UnsignedByteType,
    samples: Math.min(4, gl.capabilities.maxSamples),
    depthTexture: new T.DepthTexture(1, 1, T.UnsignedIntType),
  });
  const scene = new T.Scene(),
    camera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const px = new T.Vector2();
  const pass = new T.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: {
      image: { value: rt.texture },
      depth: { value: rt.depthTexture },
      px: { value: px },
    },
    vertexShader: `varying vec2 coord;
    void main(){coord=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader: `
    varying vec2 coord;
    uniform sampler2D image,depth;
    uniform vec2 px;
    float dist(vec2 uv){return 9.6/(120.-119.92*texture2D(depth,uv).r);}
    float noise(vec2 seed){return fract(52.982*fract(dot(seed,vec2(.06711056,.00583715))));}
    void main(){
      vec3 rgb=texture2D(image,coord).rgb;
      float z=dist(coord);
      float grain=noise(gl_FragCoord.xy);
      float theta=grain*6.283185;
      vec2 dir=vec2(cos(theta),sin(theta));
      vec3 halo=vec3(0.);
      float occ=0.;
      for(int i=0;i<12;i++){
        float r=1.+float(i)*.97;
        vec2 off=px*dir*r;
        float a=z-dist(coord+off);
        float b=z-dist(coord-off);
        float edge=min(abs(a),abs(b));
        float close=smoothstep(.002*r,.016*r,max(a,b))*(1.-smoothstep(.085,.65,max(a,b)));
        occ+=close*smoothstep(.0008,.022,abs(a+b))*(1.-smoothstep(.11,.42,edge));
        halo+=min(texture2D(image,coord+off).rgb,vec3(3.));
        dir=mat2(-.73737,.67549,-.67549,-.73737)*dir;
      }
      rgb*=1.-occ*.052;
      vec3 spread=halo/12.;
      rgb=mix(rgb,spread,.039)+max(spread-.48,0.)*.065;
      vec2 d=coord-.5;
      rgb*=1.025-.21*dot(d,d);
      gl_FragColor=vec4(rgb,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      gl_FragColor.rgb=gl_FragColor.rgb*.973+.019+(grain-.5)*.015;
    }`,
  });
  scene.add(new T.Mesh(new T.PlaneGeometry(2, 2), pass));
  return (stage, lens) => {
    const { width: w, height: h } = gl.domElement;
    rt.setSize(w, h);
    px.set(1 / w, 1 / h);
    gl.setRenderTarget(rt);
    gl.render(stage, lens);
    gl.setRenderTarget(null);
    gl.render(scene, camera);
  };
}
