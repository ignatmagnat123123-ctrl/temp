import * as T from "three";

// Static sun projected onto the local building datum. Keep this shadow and
// contact occlusion in a single texture so orbiting needs no shadow pass.
function groundMask({ buildings, site }) {
  const size = 4096,
    surface = () => {
      const el = document.createElement("canvas");
      el.width = el.height = size;
      const c = el.getContext("2d");
      c.translate(size / 2, size / 2);
      c.scale(4, 4);
      return c;
    };
  const ctx = surface(),
    mask = surface();
  function path(rings, project = false) {
    ctx.beginPath();
    for (const ring of rings) {
      ring.forEach(([x, z, h], i) => {
        if (project) {
          x += 0.68 * h;
          z -= 0.46 * h;
        }
        if (i === 0) ctx.moveTo(x, z);
        else ctx.lineTo(x, z);
      });
      ctx.closePath();
    }
  }
  path([site]);
  ctx.fill("evenodd");
  // R = construction site, G = shadow, B = contact darkening.
  mask.fillRect(-512, -512, 1024, 1024);
  mask.globalCompositeOperation = "lighter";
  function bake(color, blur) {
    ctx.globalCompositeOperation = "source-in";
    ctx.fillStyle = color;
    ctx.fillRect(-512, -512, 1024, 1024);
    mask.filter = "blur(" + blur + "px)";
    mask.drawImage(ctx.canvas, -512, -512, 1024, 1024);
    ctx.globalCompositeOperation = "source-over";
  }
  bake("#f00", 0);
  ctx.clearRect(-512, -512, 1024, 1024);
  for (const b of buildings) {
    for (const part of b.parts) {
      for (const face of part.faces) {
        path(face, true);
        ctx.fill("evenodd");
        for (const ring of face)
          ring.forEach(([x, z, h, edge], i) => {
            if (!edge) return;
            const [u, v, k] = ring[(i + 1) % ring.length];
            path([
              [
                [x, z],
                [u, v],
                [u + 0.68 * k, v - 0.46 * k],
                [x + 0.68 * h, z - 0.46 * h],
              ],
            ]);
            ctx.fill();
          });
      }
    }
  }
  bake("#0f0", 1.3);
  ctx.clearRect(-512, -512, 1024, 1024);
  for (const b of buildings) {
    path(b.rings);
    ctx.fill("evenodd");
  }
  bake("#00f", 5);
  const texture = new T.CanvasTexture(mask.canvas);
  texture.anisotropy = 4;
  return texture;
}

export function massing(info, base) {
  const pos = [],
    rgb = [],
    ranges = [];
  const point = ([x, z], y) => [x, y, z];
  const vec = ([x, z]) => new T.Vector2(x, z);
  function tri(a, b, c, color, lo = 1, mid = 1, hi = 1) {
    pos.push(...a, ...b, ...c);
    for (const k of [lo, mid, hi])
      rgb.push(color.r * k, color.g * k, color.b * k);
  }
  function wall(a, b, c, d, material, shade) {
    tri(a, b, c, material, shade, 1, 1);
    tri(a, c, d, material, shade, 1, shade);
  }
  function cap(rings, material, level) {
    const verts = rings.flat().map((p) => point(p, level(p)));
    const triangles = T.ShapeUtils.triangulateShape(
      rings[0].map(vec),
      rings.slice(1).map((r) => r.map(vec)),
    );
    // Earcut returns CCW in XY. In XZ, reverse for upward normals.
    for (const [a, b, c] of triangles)
      tri(verts[a], verts[c], verts[b], material);
  }
  for (const b of info.buildings) {
    const start = pos.length / 3,
      datum = b.ground - base;
    const seed = Number(b.id.slice(1)) % 7;
    const side = new T.Color(
      [0xfff5df, 0xf5e2c9, 0xedded2, 0xf9f4e3, 0xeccaaa, 0xf7edd9, 0xf3dbbf][
        seed
      ],
    );
    const peak = b.parts.reduce((a, b) => (a.h > b.h ? a : b));
    // Continue the display plinth directly under uncut perimeter buildings.
    if (b.rings[0].some(([x, z]) => Math.hypot(x, z) > info.radius)) {
      const foundation = new T.Color(0x958975);
      for (const ring of b.rings)
        ring.forEach((p, i) => {
          const q = ring[(i + 1) % ring.length],
            y = b.bottom - base;
          wall(
            point(p, -23),
            point(p, y),
            point(q, y),
            point(q, -23),
            foundation,
            0.67,
          );
        });
    }
    for (const part of b.parts) {
      const flat = part.roof === "flat";
      const top = new T.Color(
        flat
          ? 0xd4cdbc
          : [
              0x928982, 0xb29c86, 0x8e8880, 0xa1988b, 0x978d7c, 0x938989,
              0xa59c8d,
            ][seed],
      );
      if (part.source !== "lidar") top.setHex(0xc87b4a);
      const trim = flat ? side : top.clone().multiplyScalar(0.69);
      const floor = b.kind === "roof" ? datum + part.h - 0.35 : b.bottom - base;
      if (b.kind === "roof") {
        // Simple schematic supports for freestanding canopies.
        cap(b.rings, side, () => floor);
        for (const [x, z] of b.rings[0]) {
          const corners = [
            [-0.09, -0.09],
            [0.09, -0.09],
            [0.09, 0.09],
            [-0.09, 0.09],
          ].map(([u, v]) => [x + u, z + v]);
          corners.forEach((p, i) => {
            const q = corners[(i + 1) % 4];
            wall(
              point(p, b.bottom - base),
              point(p, floor),
              point(q, floor),
              point(q, b.bottom - base),
              trim,
              0.6,
            );
          });
        }
      }
      for (const face of part.faces) {
        cap(face, top, (p) => datum + p[2]);
        face.forEach((r, j) => {
          const reverse = T.ShapeUtils.isClockWise(r.map(vec)) !== (j === 0);
          r.forEach((p, i) => {
            if (!p[3]) return;
            const q = r[(i + 1) % r.length];
            const [a, d] = reverse ? [q, p] : [p, q];
            const b1 = point(a, datum + a[2]),
              c1 = point(d, datum + d[2]);
            const b2 = point(a, b1[1] - 0.19),
              c2 = point(d, c1[1] - 0.19);
            wall(point(a, floor), b2, c2, point(d, floor), side, 0.51);
            wall(b2, b1, c1, c2, trim, 0.85);
            if (flat) {
              const lip = point(a, b1[1] + 0.24),
                end = point(d, c1[1] + 0.24);
              wall(b1, lip, end, c1, side, 0.88);
            }
          });
        });
      }
    }
    ranges.push({ start, end: pos.length / 3, b, peak });
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  const color = new T.Float32BufferAttribute(rgb, 3);
  geo.setAttribute("color", color);
  geo.computeVertexNormals();
  const mesh = new T.Mesh(
    geo,
    new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }),
  );
  const sun = new T.DirectionalLight(0xfff4e3, 2.71);
  sun.position.set(-0.68, 1, 0.46);
  const group = new T.Group();
  group.add(mesh, sun, new T.HemisphereLight(0xe1ecff, 0xcebb9b, 1.34));
  const ray = new T.Raycaster();
  let active;
  function select(hit) {
    if (active)
      color.array.set(
        rgb.slice(active.start * 3, active.end * 3),
        active.start * 3,
      );
    active = hit;
    if (active) {
      for (let i = hit.start; i < hit.end; i++) color.setXYZ(i, 1, 0.19, 0.035);
    }
    color.needsUpdate = true;
    return hit;
  }
  function pick(camera, mouse) {
    ray.setFromCamera(mouse, camera);
    const [hit] = ray.intersectObject(mesh, false);
    return select(hit && ranges.find((r) => r.end > hit.faceIndex * 3));
  }
  return {
    group,
    mask: groundMask(info),
    pick,
    clear: () => select(null),
    lidar: ranges.filter((r) => r.peak.source === "lidar").length,
  };
}
