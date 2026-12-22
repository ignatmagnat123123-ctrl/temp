import * as T from "three";

function daylight() {
  const dome = new T.Mesh(
    new T.SphereGeometry(246, 36, 22),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      vertexShader: `varying vec3 dir;
   void main(){
     dir=position;
     gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
   }`,
      fragmentShader: `
   varying vec3 dir;
   float hash(vec2 p){
     return fract(sin(dot(mod(p,256.),vec2(23.71,54.29)))*15432.724);
   }
   float noise(vec2 p){
     vec2 a=floor(p),u=fract(p);u=u*u*(3.-2.*u);
     return mix(mix(hash(a),hash(a+vec2(1,0)),u.x),mix(hash(a+vec2(0,1)),hash(a+1.),u.x),u.y);
   }
   void main(){
     vec3 d=normalize(dir);
     float sun=max(0.,dot(d,normalize(vec3(-.68,1.,.46))));
     vec3 c=mix(vec3(.837,.866,.895),vec3(.167,.399,.68),pow(max(d.y,0.),.54));
     vec2 p=d.xz/(max(d.y,.02)+.08)*2.65;
     float f=0.;
     for(int i=0;i<5;i++){
       f+=noise(p)*(.54/exp2(float(i)));p=p*2.15+vec2(28.1,12.4);
     }
     c=mix(c,vec3(.98,.965,.938),smoothstep(.48,.8,f)*smoothstep(.0,.24,d.y)*.87);
     c+=vec3(.94,.8,.54)*(.22*pow(sun,9.)+.36*pow(sun,137.)+.86*pow(sun,2600.));
     gl_FragColor=vec4(c,1.);
   }`,
    }),
  );
  dome.renderOrder = -2;
  dome.visible = false;
  return dome;
}

const places = [
  ["850 Grand · Витрины", -31.8, 97.45, 129, 5],
  ["Grand × Victoria", -69, 92.4, 94, 3],
  ["Summit Avenue", -38, -60, 99, 5],
  ["Lincoln Avenue", 44, 220.6, 269, 2],
  ["Grand × Avon", 122, 98.8, 65, 4],
  ["Goodrich Avenue", 38, 317, 113, 5],
];

export function streetView({
  canvas,
  scene,
  controls,
  height,
  base,
  volumes,
  queue,
  openMap,
}) {
  const camera = new T.PerspectiveCamera(59, 1, 0.08, 260);
  const sky = daylight();
  scene.add(sky);
  const main = document.querySelector("main");
  const menu = document.querySelector("#place");
  const toggle = document.querySelector("#walk");
  const tip = document.querySelector("footer span");
  const original = tip.textContent;
  const keys = new Set();
  const bounds = volumes.buildings
    .filter((b) => b.kind !== "roof")
    .map((b) => {
      const points = b.rings[0];
      const box = new T.Box2().setFromPoints(
        points.map(([x, z]) => new T.Vector2(x, z)),
      );
      return { box, rings: b.rings };
    });
  function blocked(x, z) {
    if (Math.hypot(x, z) > 493) return true;
    const p = new T.Vector2(x, z);
    for (const { box, rings } of bounds) {
      if (!box.containsPoint(p)) continue;
      let inside = false;
      for (const pts of rings) {
        let [u, v] = pts.at(-1);
        for (const [a, b] of pts) {
          if (b > z !== v > z && x < ((u - a) * (z - b)) / (v - b) + a)
            inside = !inside;
          u = a;
          v = b;
        }
      }
      if (inside) return true;
    }
    return false;
  }
  let yaw = 0,
    pitch = 0,
    drag = null,
    prev = 0;
  function setPose(index) {
    const [, x, z, az, el] = places[index];
    if (blocked(x, z)) throw Error("Позиция камеры внутри здания: " + index);
    menu.selectedIndex = index;
    camera.position.set(x, 0, z);
    yaw = T.MathUtils.degToRad(az);
    pitch = T.MathUtils.degToRad(el);
    camera.fov = 59;
    keys.clear();
    queue();
  }
  places.forEach(([label], i) => menu.add(new Option(label, String(i))));
  menu.onchange = () => {
    setPose(menu.selectedIndex);
    menu.blur();
  };
  function active(on) {
    controls.enabled = !on;
    sky.visible = on;
    main.classList.toggle("walking", on);
    canvas.dataset.walk = String(on);
    toggle.setAttribute("aria-pressed", String(on));
    tip.textContent = on
      ? "WASD или стрелки · Тяните для обзора · Shift ускоряет · Esc к карте"
      : original;
    scene.fog = on ? new T.Fog(0xd5dde4, 72, 233) : null;
    keys.clear();
    drag = null;
    if (on) setPose(0);
    queue();
  }
  toggle.onclick = () => {
    if (sky.visible) openMap();
    else {
      openMap();
      document
        .querySelectorAll("nav [data-mode]")
        .forEach((b) => b.setAttribute("aria-pressed", "false"));
      active(true);
    }
    toggle.blur();
  };
  document.querySelector("#leave").onclick = openMap;
  document.querySelector("#origin").onclick = () => setPose(menu.selectedIndex);
  const motion = [
    "KeyW",
    "KeyS",
    "KeyA",
    "KeyD",
    "ArrowUp",
    "ArrowDown",
    "ArrowLeft",
    "ArrowRight",
    "ShiftLeft",
    "ShiftRight",
  ];
  document.addEventListener("keydown", (e) => {
    if (
      !sky.visible ||
      e.ctrlKey ||
      e.altKey ||
      e.metaKey ||
      document.querySelector("dialog").open
    )
      return;
    if (e.code === "Escape" || e.code === "Home") {
      openMap();
      return;
    }
    if (e.target === menu) return;
    if (/^Digit[1-6]$/.test(e.code)) setPose(+e.code.slice(-1) - 1);
    if (!motion.includes(e.code)) return;
    e.preventDefault();
    if (!keys.size) prev = performance.now() - 16;
    keys.add(e.code);
    queue();
  });
  document.addEventListener("keyup", (e) => keys.delete(e.code));
  window.addEventListener("blur", () => {
    keys.clear();
    drag = null;
  });
  for (const b of document.querySelectorAll("[data-move]")) {
    b.onpointerdown = (e) => {
      b.setPointerCapture(e.pointerId);
      prev = performance.now() - 16;
      keys.add(b.dataset.move);
      queue();
    };
    b.onlostpointercapture = () => keys.delete(b.dataset.move);
  }
  canvas.addEventListener("pointerdown", (e) => {
    if (!sky.visible) return;
    drag = { x: e.clientX, y: e.clientY, id: e.pointerId };
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!drag || drag.id !== e.pointerId) return;
    yaw -= (e.clientX - drag.x) * 0.004;
    pitch = T.MathUtils.clamp(
      pitch + (e.clientY - drag.y) * 0.003,
      -1.26,
      1.35,
    );
    drag.x = e.clientX;
    drag.y = e.clientY;
    queue();
  });
  canvas.addEventListener("lostpointercapture", () => {
    drag = null;
  });
  canvas.addEventListener(
    "wheel",
    (e) => {
      if (!sky.visible) return;
      e.preventDefault();
      camera.fov = T.MathUtils.clamp(camera.fov + e.deltaY * 0.034, 32, 82);
      queue();
    },
    { passive: false },
  );
  function update() {
    const now = performance.now(),
      dt = Math.min(0.09, (now - prev) / 1000);
    prev = now;
    const pressed = (k) => Number(keys.has(k));
    const fw =
      pressed("KeyW") +
      pressed("ArrowUp") -
      pressed("KeyS") -
      pressed("ArrowDown");
    const side = pressed("KeyD") - pressed("KeyA");
    yaw += dt * (pressed("ArrowRight") - pressed("ArrowLeft")) * 1.52;
    const m =
      (dt * (keys.has("ShiftLeft") || keys.has("ShiftRight") ? 7 : 2.9)) /
      Math.max(1, Math.hypot(fw, side));
    const { position: p } = camera;
    if (fw || side) {
      const x = p.x + (Math.sin(yaw) * fw + Math.cos(yaw) * side) * m;
      const z = p.z + (-Math.cos(yaw) * fw + Math.sin(yaw) * side) * m;
      if (!blocked(x, p.z)) p.x = x;
      if (!blocked(p.x, z)) p.z = z;
    }
    if (keys.size > 0 && !document.querySelector("dialog").open) queue();
    p.y = height(p.x, p.z) - base + 1.65;
    camera.rotation.set(pitch, -yaw, 0, "YXZ");
    camera.aspect = canvas.clientWidth / canvas.clientHeight;
    camera.updateProjectionMatrix();
    sky.position.copy(p);
    canvas.dataset.position = [p.x, p.z, yaw]
      .map((v) => v.toFixed(3))
      .join(",");
    return camera;
  }
  return {
    get enabled() {
      return sky.visible;
    },
    sky,
    exit: () => active(false),
    update,
  };
}
