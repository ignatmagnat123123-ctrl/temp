import * as T from "three";

export async function streetKit(kit, roads, height, base, walks = []) {
  const group = new T.Group();
  const skin = new T.MeshLambertMaterial({ side: T.DoubleSide });
  const exposed = new T.MeshBasicMaterial();
  const pool = new Map();
  const transform = new T.Object3D(),
    pivot = new T.Object3D();
  const box = new T.BoxGeometry(),
    tube = new T.CylinderGeometry(0.5, 0.5, 1, 10);
  const up = new T.Vector3(0, 1, 0);
  const dark = 0x323532,
    steel = 0x807d72;
  const map = document.createElement("canvas");
  map.width = map.height = 4096;
  function paint(ctx, density, x, z) {
    ctx.setTransform(
      density,
      0,
      0,
      density,
      ctx.canvas.width / 2 - x * density,
      ctx.canvas.height / 2 - z * density,
    );
    ctx.globalCompositeOperation = "source-over";
    ctx.setLineDash([]);
    ctx.fillStyle = "#000";
    ctx.fillRect(x - 512, z - 512, 1024, 1024);
    function trace(points) {
      ctx.beginPath();
      for (const [x, z] of points) ctx.lineTo(x, z);
    }
    // Channels encode asphalt, concrete and markings. Draw through junctions
    // before adding paint, so the ground stays continuous during close inspection.
    ctx.lineJoin = ctx.lineCap = "round";
    function stroke(s, width, color) {
      trace(s.points);
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.stroke();
    }
    for (const path of walks) stroke(path, path.width, "#00ff00");
    for (const r of kit.parking) {
      trace(r);
      ctx.fillStyle = "#d00000";
      ctx.fill();
    }
    for (const s of roads) {
      if (s.kind === "footway") stroke(s, 1.8, "#00ff00");
      if (s.kind === "secondary") stroke(s, s.width + 14, "#00ff00");
      if (s.kind === "tertiary") stroke(s, s.width + 5, "#00ff00");
    }
    for (const s of roads)
      if (["service", "secondary", "tertiary", "residential"].includes(s.kind))
        stroke(s, s.width, "#ba0000");
    // A darker gutter and the two polished wheel paths in each main lane.
    for (const s of roads) {
      if (!["service", "secondary", "tertiary", "residential"].includes(s.kind))
        continue;
      stroke(s, s.width - 0.53, "#ff0000");
      if (["secondary", "tertiary"].includes(s.kind)) {
        for (const width of [s.width * 0.49 + 1.6, s.width * 0.49 - 1.6]) {
          stroke(s, width + 0.5, "#ed0000");
          stroke(s, width - 0.5, "#ff0000");
        }
      }
    }
    ctx.lineCap = "butt";
    for (const s of roads)
      if (["secondary", "tertiary"].includes(s.kind)) {
        ctx.setLineDash([3.5, 4.5]);
        stroke(s, 0.157, "#ff00ff");
      }
    // Batch crossings so the large surface needs only two composite passes.
    const crossings = new Path2D();
    for (const s of roads) {
      if (s.kind !== "crossing" || !s.points.length) continue;
      crossings.moveTo(...s.points[0]);
      for (let i = 1; i < s.points.length; i++)
        crossings.lineTo(...s.points[i]);
    }
    ctx.setLineDash([]);
    ctx.globalCompositeOperation = "multiply";
    ctx.strokeStyle = "#ffff00";
    ctx.lineWidth = 3.56;
    ctx.stroke(crossings);
    ctx.globalCompositeOperation = "lighter";
    ctx.setLineDash([0.54, 0.56]);
    ctx.strokeStyle = "#0080ff";
    ctx.lineWidth = 2.85;
    ctx.stroke(crossings);
  }
  paint(map.getContext("2d"), 4, 0, 0);
  // 4 cm/texel near the camera without a district-wide 25k texture.
  const tile = document.createElement("canvas");
  tile.width = tile.height = 2048;
  const local = new T.CanvasTexture(tile);
  local.anisotropy = 8;
  const center = new T.Vector2();
  let active = false;
  function follow({ x, z }) {
    if (active && Math.max(Math.abs(x - center.x), Math.abs(z - center.y)) < 12)
      return;
    center.set(Math.round(x / 4) * 4, Math.round(z / 4) * 4);
    paint(tile.getContext("2d"), 25, center.x, center.y);
    local.needsUpdate = true;
    active = true;
  }
  const mask = new T.CanvasTexture(map);
  mask.anisotropy = 8;
  const [asphalt, concrete, asphaltN, asphaltR, concreteN, concreteR] =
    await Promise.all(
      [
        "asphalt_02_diff",
        "brushed_concrete_diff",
        "asphalt_02_nor_gl",
        "asphalt_02_rough",
        "brushed_concrete_nor_gl",
        "brushed_concrete_rough",
      ].map(async (n) => {
        const t = await new T.TextureLoader().loadAsync(
          "../assets/" + n + ".jpg",
        );
        t.wrapS = t.wrapT = T.RepeatWrapping;
        t.anisotropy = 6;
        return t;
      }),
    );
  const label = (title, color, octagon = false) => {
    const c = document.createElement("canvas");
    c.width = c.height = 256;
    const g = c.getContext("2d");
    g.beginPath();
    if (octagon)
      for (let i = 0; i < 8; i++) {
        const a = ((i + 0.5) * Math.PI) / 4;
        g.lineTo(128 + 135 * Math.sin(a), 128 + 135 * Math.cos(a));
      }
    else g.rect(7, 7, 242, 242);
    g.closePath();
    g.fillStyle = color;
    g.fill();
    g.lineWidth = 9;
    g.strokeStyle = "white";
    g.stroke();
    g.font = "bold 72px Arial";
    g.textAlign = "center";
    g.fillStyle = "white";
    g.fillText(title, 128, 153);
    const tex = new T.CanvasTexture(c);
    tex.colorSpace = T.SRGBColorSpace;
    return new T.MeshBasicMaterial({
      map: tex,
      alphaTest: 0.5,
      side: T.FrontSide,
    });
  };
  const stop = label("STOP", "#b62620", true),
    bus = label("BUS", "#246593"),
    plane = new T.PlaneGeometry();
  function put(geo, mat, color) {
    transform.updateMatrix();
    const key = geo.uuid + mat.uuid;
    if (!pool.has(key)) pool.set(key, { geo, mat, items: [] });
    pool
      .get(key)
      .items.push([
        new T.Matrix4().multiplyMatrices(pivot.matrix, transform.matrix),
        new T.Color(color),
      ]);
  }
  function block(x, y, z, w, h, d, color, geo = box, mat = skin) {
    transform.position.set(x, y, z);
    transform.scale.set(w, h, d);
    transform.rotation.set(0, 0, 0);
    put(geo, mat, color);
  }
  function post(h, d, color, x = 0, z = 0) {
    block(x, (h - 0.16) / 2, z, d, h + 0.16, d, color, tube);
  }
  function bar(a, b, width, h, color, geo = box) {
    const delta = b.clone().sub(a);
    transform.position.copy(a).lerp(b, 0.5);
    transform.quaternion.setFromUnitVectors(up, delta.normalize());
    transform.scale.set(width, a.distanceTo(b) + 0.01, h);
    put(geo, skin, color);
  }
  for (const line of kit.curbs) {
    let last;
    for (const [x, z] of line) {
      const p = new T.Vector3(x, height(x, z) - base - 0.05, z);
      if (last) bar(last, p, 0.18, 0.27, 0xaaa79c);
      last = p;
    }
  }
  for (const [kind, x, z, angle] of kit.objects) {
    pivot.position.set(x, height(x, z) - base, z);
    pivot.rotation.y = angle;
    pivot.updateMatrix();
    if (kind === "lamp") {
      post(5.1, 0.105, dark);
      post(0.67, 0.24, dark);
      post(0.13, 0.35, dark);
      block(0, 5.08, 0.56, 0.11, 0.11, 1.22, dark);
      block(0, 5.02, 1.1, 0.44, 0.17, 0.81, dark);
      block(0, 4.92, 1.1, 0.36, 0.065, 0.66, 0xe0d5af);
    } else if (kind === "signal") {
      post(5.85, 0.19, dark);
      post(0.72, 0.32, dark);
      block(-4.08, 5.55, 0, 8.29, 0.14, 0.15, dark);
      for (const at of [-3.4, -7.94]) {
        block(at, 4.89, 0, 0.49, 1.24, 0.34, 0x362e1b);
        block(at, 4.89, 0.18, 0.41, 1.18, 0.06, 0xc49022);
        for (let i = 0; i < 3; i++) {
          const y = 5.28 - i * 0.39;
          block(at, y, 0.24, 0.31, 0.31, 0.12, 0x282620);
          block(at, y + 0.16, 0.32, 0.32, 0.04, 0.27, dark);
          block(
            at,
            y,
            0.306,
            0.23,
            0.23,
            0.02,
            i === (Math.abs(angle) < 0.8 || Math.abs(angle) > 2.35 ? 0 : 2)
              ? i === 0
                ? 0xff4029
                : 0x50c887
              : 0x322d29,
            box,
            exposed,
          );
        }
      }
    } else if (kind === "stop" || kind === "bus_stop") {
      post(2.43, 0.068, steel);
      block(
        0,
        2.21,
        0.04,
        0.74,
        0.74,
        1,
        0xffffff,
        plane,
        kind === "stop" ? stop : bus,
      );
    } else if (kind === "bench") {
      for (const i of [-0.7, 0.7]) post(0.9, 0.06, dark, i, -0.15);
      for (let j = 0; j < 4; j++) {
        block(0, 0.45, j * 0.123 - 0.15, 1.82, 0.07, 0.104, 0x86593a);
        block(0, 0.57 + j * 0.109, -0.15, 1.82, 0.086, 0.055, 0x845d42);
      }
    } else if (kind === "fire_hydrant") {
      post(0.71, 0.23, 0xa63321);
      block(0, 0.48, 0, 0.42, 0.13, 0.14, 0xc23c21);
      post(0.81, 0.125, 0xc53521);
    } else if (kind === "bicycle_parking") {
      for (const t of [-0.36, 0.36]) post(0.84, 0.055, dark, t);
      block(0, 0.84, 0, 0.78, 0.055, 0.055, dark);
    } else post(0.88, kind === "bollard" ? 0.14 : 0.54, dark);
  }
  for (const { geo, mat, items } of pool.values()) {
    const mesh = new T.InstancedMesh(geo, mat, items.length);
    items.forEach(([m, c], i) => {
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, c);
    });
    group.add(mesh);
  }
  return {
    group,
    mask,
    local,
    center,
    follow,
    asphalt,
    concrete,
    asphaltN,
    asphaltR,
    concreteN,
    concreteR,
  };
}
