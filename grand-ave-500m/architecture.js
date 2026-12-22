import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { paint } from "./materials.js";

export function architecture(scene, m, street = false) {
  let seed = 339758;
  const rand = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const pi = Math.PI;
  const groups = new Map(),
    swatches = new Map();
  function color(c) {
    if (typeof c !== "number") return c;
    if (!swatches.has(c))
      swatches.set(c, new T.MeshStandardMaterial({ color: c }));
    return swatches.get(c);
  }
  function put(g, mat, x, y, z, ry = 0, rx = 0, rz = 0) {
    mat = color(mat);
    if (g.index) g = g.toNonIndexed();
    const metric = mat.userData.metric;
    if (metric) {
      const { normal: n, uv, position: p } = g.attributes;
      const du = rand(),
        dv = rand(),
        tint = 0.92 + rand() * 0.16;
      const c = [];
      for (let j = 0; j < p.count; j++) {
        const side = Math.abs(n.getX(j)) > 0.65,
          top = Math.abs(n.getY(j)) > 0.65;
        const u = side ? -p.getZ(j) : p.getX(j),
          v = top ? -p.getZ(j) * (mat === m.stone ? 0.38 : 1) : p.getY(j);
        uv.setXY(j, u / metric[0] + du, v / metric[1] + dv);
        const ao =
          mat === m.stone
            ? (0.96 + 0.04 * Math.min(1, Math.max(0, p.getY(j) + y - 0.15))) *
              (n.getY(j) < -0.65 ? 0.67 : 1)
            : 1;
        c.push(ao * tint, ao * tint, ao * tint);
      }
      g.setAttribute("color", new T.Float32BufferAttribute(c, 3));
      mat.vertexColors = true;
    }
    g.rotateZ(rz);
    g.rotateX(rx);
    g.rotateY(ry);
    g.translate(x, y, z);
    // Raise the transoms and arch to the proportions of the photograph.
    const positions = g.attributes.position;
    for (let i = 0; i < positions.count; i++) {
      const v = positions.getY(i);
      if (v > 1.7) positions.setY(i, v + 0.31 * Math.min(2.15, v - 1.7));
    }
    if (!groups.has(mat)) groups.set(mat, []);
    groups.get(mat).push(g);
  }
  function box(x, y, z, w, h, d, mat, r = 0, ry = 0, rx = 0, rz = 0) {
    const g = r
      ? new RoundedBoxGeometry(w, h, d, 1, Math.min(w / 2, h / 2, d / 2, r))
      : new T.BoxGeometry(w, h, d);
    put(g, mat, x, y, z, ry, rx, rz);
  }
  function face(x, y, z, w, h, mat, ry = 0, rx = 0, rz = 0) {
    put(new T.PlaneGeometry(w, h), mat, x, y, z, ry, rx, rz);
  }
  function tube(points, r, mat) {
    const curve = new T.CatmullRomCurve3(
      points.map((p) => new T.Vector3(...p)),
    );
    put(new T.TubeGeometry(curve, 24, r, 8), mat, 0, 0, 0);
  }
  function label(msg, fg, bg = null, aspect = 5, font = "bold", opacity = 1) {
    const map = paint(1024, Math.round(1024 / aspect), (ctx, w, h) => {
      if (bg) {
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);
      }
      ctx.fillStyle = fg;
      ctx.textBaseline = "middle";
      ctx.textAlign = "center";
      ctx.font = font + " " + Math.round(h * 0.78) + "px Arial";
      ctx.fillText(msg, w * 0.5, h * 0.54, w * 0.94);
    });
    return new T.MeshBasicMaterial({
      map,
      transparent: true,
      opacity,
      depthWrite: false,
      forceSinglePass: true,
      side: T.DoubleSide,
    });
  }
  const shade = new T.MeshBasicMaterial({
    color: 0x170e09,
    transparent: true,
    opacity: 0.66,
    depthWrite: false,
    map: paint(256, 256, (c, w, h) => {
      const gr = c.createRadialGradient(128, 128, 0, 128, 128, 128);
      gr.addColorStop(0, "#ffffffff");
      gr.addColorStop(0.4, "#ffffff90");
      gr.addColorStop(0.72, "#ffffff35");
      gr.addColorStop(1, "#ffffff00");
      c.fillStyle = gr;
      c.fillRect(0, 0, w, h);
    }),
  });
  const shadow = (x, z, w, d, y = 0.009) =>
    face(x, y, z, w, d, shade, 0, -pi / 2);
  if (!street) {
    // Sidewalk, lowered roadway, separate chamfered kerbs and entry pavers.
    box(0, -0.17, 0.1, 70, 0.29, 6.69, 0x64594d);
    box(0, -0.26, 9.3, 70, 0.2, 12, m.street);
    const roadEdge = new T.MeshBasicMaterial({
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
      map: paint(16, 256, (c, w, h) => {
        const gr = c.createLinearGradient(0, 0, 0, h);
        gr.addColorStop(0, "#2c1e18ee");
        gr.addColorStop(0.21, "#36291f55");
        gr.addColorStop(1, "#36291f00");
        c.fillStyle = gr;
        c.fillRect(0, 0, w, h);
      }),
    });
    face(0, -0.15, 4.234, 54, 1.18, roadEdge, 0, -pi / 2);
    box(-26, 0, 1.67, 10, 0.001, 3.55, m.walk);
    // Further volumes provide context where the original photograph ends.
    for (let i = 0; i < 4; i++) {
      const a = -25.85 - i * 6.5;
      box(a, 3.45, -2.16, 6.5, 6.9, 4, i % 2 ? m.brick : m.walk);
      box(a, 6.8, -0.143, 6.55, 0.18, 0.36, m.base);
      box(a, 3.29, -0.055, 6.55, 0.22, 0.33, m.stone);
      for (let k = -1; k <= 1; k++) {
        box(a + 1.93 * k, 4.87, -0.104, 1.32, 2.1, 0.18, m.frame);
        face(a + 1.93 * k, 4.87, 0.002, 1.22, 1.98, m.glass);
        box(a + 1.93 * k, 1.52, -0.126, 1.73, 2.84, 0.22, m.frame);
        face(a + 1.93 * k, 1.52, 0.012, 1.64, 2.75, m.glass);
      }
    }
    const marking = m.street.clone();
    marking.color.setRGB(3.65, 3.55, 3.1);
    marking.polygonOffset = true;
    marking.polygonOffsetFactor = -1;
    for (let i = -18; i < 12; i++) {
      for (let j = 0; j < 2; j++)
        box(
          i * 1.72,
          -0.064 - rand() * 0.002,
          0.86 + 1.72 * j,
          1.714,
          0.128,
          1.714,
          m.walk,
          0.008,
        );
      box(i * 1.72, -0.094, 3.535, 1.712, 0.19, 0.19, m.walk, 0.013);
      box(i * 1.72, -0.192, 3.82, 1.713, 0.076, 0.375, m.walk, 0.007);
      if (i % 3 === 0) box(i * 1.72, -0.158, 5.86, 2.1, 0.003, 0.088, marking);
    }
  }
  for (let i = 0; i < 14; i++)
    for (let j = 0; j < 6; j++)
      box(
        0.226 + i * 0.45,
        -0.04,
        -0.225 - j * 0.45,
        0.446,
        0.08,
        0.446,
        m.tile,
        0.004,
      );
  if (!street)
    for (let i = 0; i < 650; i++) {
      const x = rand() * 25 - 19,
        z = rand() * 4.1;
      const y = z > 3.64 ? -0.151 : 0.005;
      const size = 0.003 + rand() ** 3 * 0.035;
      box(
        x,
        y,
        z,
        size,
        0.002,
        size * 0.49,
        [0x534c3e, 0x927951, 0xaa8750, 0xc3a361][i % 4],
        0,
        rand() * pi,
      );
    }
  // Cladding courses run around the corner into the recessed vestibule.
  function pier(x, w, depth = 1.1, z = -depth / 2, height = 5.72) {
    box(x, height / 2, z, w - 0.009, height - 0.015, depth - 0.009, 0x92725a);
    box(x, 0.19, z, w, 0.38, depth, m.base, 0.006);
    const n = Math.round((height - 0.38) / 0.398);
    for (let i = 0; i < n; i++) {
      const course = (height - 0.38) / n;
      box(
        x,
        0.38 + (i + 0.5) * course,
        z,
        w,
        course - 0.004,
        depth,
        m.stone,
        0.0035,
      );
    }
    box(x, height + 0.06, z, w + 0.055, 0.125, depth + 0.07, m.stone, 0.008);
    shadow(x, z + depth / 2, 2 * w, 0.46);
  }
  pier(-0.41, 0.82, 0.72);
  pier(-7.71, 0.64);
  if (street) {
    // Close the west jamb and the plinth against the local DEM.
    pier(5.93, 0.74, 2.52);
    box(-0.865, -0.5, -0.17, 14.33, 0.96, 0.34, m.base);
    box(2.78, -0.052, 0.011, 5.56, 0.092, 0.032, m.base, 0.004);
    box(2.78, 5.78, -0.19, 5.56, 0.14, 0.56, m.stone, 0.007);

    box(2.78, 3.994, -2.16, 5.56, 0.13, 0.61, m.stone);
  } else {
    pier(-17.72, 1.02);
    pier(-22.4, 0.74);
  }
  pier(-0.39, 0.78, 0.46, -2.16);
  for (let j = 0; j < 7; j++)
    box(-0.39, 3.077 + j * 0.406, -1.325, 0.78, 0.404, 1.206, m.stone, 0.003);
  // Recessed side door and return.
  box(-1.26, 1.445, -1.325, 0.15, 2.91, 1.31, warmWood(), 0.005);
  function warmWood() {
    return new T.MeshStandardMaterial({ color: 0x80502a, emissive: 0x72411b });
  }
  box(-0.58, 0.015, -1.325, 1.2, 0.03, 1.27, m.tile);
  box(-0.6, 2.85, -1.325, 1.21, 0.06, 1.25, 0xedc580);
  for (let i = 0; i < 4; i++)
    box(-0.974, 0.68 + 0.35 * i, -1.325, 0.38, 0.037, 1.05, 0x654222);
  face(0.08, 1.475, -1.325, 1.08, 2.8, m.glass, pi / 2);
  for (const z of [-0.77, -1.88])
    box(0.074, 1.45, z, 0.14, 2.9, 0.084, m.black, 0.004);
  for (const y of [0.12, 2.1, 2.86])
    box(0.095, y, -1.325, 0.085, y < 1 ? 0.21 : 0.082, 1.12, m.black, 0.004);
  box(0.035, 1.433, -0.731, 0.054, 2.854, 0.071, m.frame);
  const hours = paint(256, 284, (c, w, h) => {
    c.fillStyle = "#cec8b6";
    c.fillRect(0, 0, w, h);
    c.fillStyle = "#302b26";
    c.textAlign = "center";
    c.font = "bold 22px Arial";
    c.fillText("STORE HOURS", 128, 46);
    c.fillRect(29, 69, 198, 2);
    c.font = "15px Arial";
    [
      "MONDAY – FRIDAY",
      "• • •",
      "SATURDAY",
      "• • •",
      "SUNDAY",
      "• • •",
    ].forEach((s, i) => c.fillText(s, 128, 100 + i * 29));
  });
  face(
    0.097,
    1.22,
    -1.015,
    0.21,
    0.23,
    new T.MeshStandardMaterial({ map: hours }),
    pi / 2,
  );
  box(0.15, 1, -1.78, 0.045, 0.58, 0.027, m.chrome, 0.009);
  // Actual geometry behind the main glass, for interior depth and contact shadows.
  const warm = new T.MeshStandardMaterial({
    color: 0xe9c794,
    emissive: 0xffae5b,
    emissiveIntensity: 0.06,
  });
  const strip = new T.MeshBasicMaterial({ color: new T.Color(4, 2.8, 1.8) });
  function retail(left, right, front) {
    const w = right - left,
      x = (right + left) / 2;
    box(x, 2.4, front - 5.3, w, 4.8, 0.12, 0x584336);
    box(x, 0.006, front - 2.65, w, 0.055, 5.3, m.tile);
    box(x, 4.08, front - 2.65, w + 0.05, 0.12, 5.4, 0x887558);
    for (const i of [left + 0.05, right - 0.05]) {
      if (i === right - 0.05 && right === -0.82) continue;
      box(i, 2, front - 2.65, 0.095, 4.21, 5.3, 0x645344);
    }
    for (let i = left + 0.71; i < right - 0.35; i += 1.36) {
      box(i, 2.33, front - 4.9, 1.25, 3.38, 0.22, 0x402f23);
      box(i, 2.13, front - 4.75, 1.17, 2.84, 0.12, warm);
      for (let k = 0; k < 5; k++) {
        box(i, 0.55 + k * 0.57, front - 4.54, 1.2, 0.045, 0.42, 0x996c42);
        for (let l = 0; l < 6; l++) {
          const h = 0.12 + rand() * 0.29;
          box(
            i - 0.48 + l * 0.19,
            0.574 + k * 0.57 + h / 2,
            front - 4.53,
            0.125,
            h,
            0.19,
            [0xefdfca, 0x644d42, 0x33403b, 0xbd8459][Math.floor(rand() * 4)],
            0.012,
          );
        }
      }
      box(i, 3.986, front - 3.75, 0.48, 0.028, 0.058, strip);
    }
    if (left === 0) {
      box(2.89, 1.14, -4.95, 2.7, 2.35, 0.24, 0x423629);
      box(2.91, 1.16, -4.78, 1.23, 2.27, 0.14, 0x1e3634);
      box(2.14, 1.16, -4.72, 0.085, 2.26, 0.096, m.frame);
      box(2.91, 2.25, -4.62, 1.36, 0.063, 0.1, strip);
      return;
    }
    for (let i = left + 1.2; i < right - 0.65; i += 2.05) {
      const z = front - 1.42;
      box(i, 0.27, z, 1.93, 0.36, 0.91, 0x9e8a77, 0.075);
      for (let j = -1; j < 2; j++) {
        box(i + j * 0.635, 0.5, z, 0.63, 0.24, 0.89, 0xe7d9c6, 0.068);
        box(
          i + j * 0.635,
          0.82,
          z - 0.33,
          0.634,
          0.62,
          0.27,
          j === 1 ? 0xc6ab93 : 0xe3d6c6,
          0.08,
          0,
          -0.14,
        );
      }
      box(
        i + 0.5,
        0.86,
        z + 0.04,
        0.46,
        0.49,
        0.17,
        0x997149,
        0.07,
        0.09,
        -0.26,
        -0.21,
      );
    }
  }
  function storefront(l, r, n) {
    const x = (l + r) / 2,
      w = r - l;
    retail(l, r, -0.105);
    box(x, 0.185, -0.2, w, 0.37, 0.31, m.base, 0.005);
    box(x, 4.89, -0.26, w, 1.65, 0.41, m.brick);
    for (const a of [l + 0.093, r - 0.093]) {
      box(a, 4.87, -0.062, 0.186, 1.31, 0.154, m.stone, 0.006);
      box(a, 4.87, 0.022, 0.031, 1.24, 0.032, m.stone, 0.004);
    }
    const half = 0.246;
    box(
      x,
      4.874,
      -0.032,
      half * 1.42,
      half * 1.42,
      0.065,
      m.stone,
      0.006,
      0,
      0,
      pi / 4,
    );
    for (let k = 0; k < 2; k++) {
      box(x, 4.19 + 1.39 * k, -0.177, w, 0.18, 0.38, m.stone, 0.006);
      box(x, 4.09 + 1.39 * k, -0.15, w, 0.038, 0.39, m.stone, 0.006);
    }
    box(x, 5.78, -0.19, w, 0.14, 0.56, m.stone, 0.007);
    for (let i = 0; i <= n; i++) {
      const a = l + (i * w) / n;
      box(a, 2.22, -0.084, 0.066, 3.74, 0.139, m.frame, 0.004);
      if (i < n) {
        face(a + w / (2 * n), 2.21, -0.099, w / n - 0.04, 3.7, m.glass);
        if (i % 2 === 0)
          face(
            a + w / (2 * n),
            3.49,
            -0.072,
            (w / n) * 0.79,
            0.29,
            label("L O V E S A C", "#fffff6", null, 4, "500", 0.84),
          );
      }
    }
    for (const [y, h] of [
      [0.42, 0.09],
      [2.927, 0.26],
      [3.99, 0.11],
    ])
      box(x, y, -0.066, w, h, 0.155, m.frame, 0.005);
    for (const y of [0.46, 2.77, 2.998, 3.064])
      box(x, y, 0.014, w, 0.016, 0.024, m.frame, 0.003);
    box(x, 0.357, -0.12, w, 0.036, 0.34, m.chrome, 0.004);
    face(
      r - w / (2 * n),
      1.64,
      0.009,
      1.25,
      0.25,
      label("L O V E S A C", "#fffef3", null, 5.5, "500", 0.74),
    );
    shadow(x, 0, w * 1.78, 0.51);
  }
  storefront(-7.39, -0.82, 4);
  if (!street) {
    storefront(-17.21, -8.03, 5);
    storefront(-22.03, -18.23, 3);
    box(-12.1, 2.59, 0.48, 4.4, 0.11, 1.63, m.black, 0.01, 0, 0.39);
    box(-12.1, 2.22, 1.21, 4.4, 0.17, 0.082, m.black, 0.01);
    for (const x of [-14.18, -10.02])
      tube(
        [
          [x, 3.21, 0],
          [x, 2.78, 0.6],
          [x, 2.21, 1.21],
        ],
        0.017,
        m.frame,
      );
  }
  // Deep stone canopy with a shallow segmental arch and fitted fanlight.
  retail(0, 6.12, -2.5);
  const front = -2.4;
  const arch = (x) => 3.48 + 0.49 * (1 - ((x - 2.78) / 2.78) ** 2);
  if (street) {
    const glow = new T.MeshBasicMaterial({
      color: new T.Color(3.2, 1.52, 0.47),
    });
    for (const x of [1.32, 4.24]) {
      put(
        new T.CylinderGeometry(0.113, 0.113, 0.054, 24),
        m.frame,
        x,
        arch(x) - 0.02,
        -1.23,
      );
      put(
        new T.CylinderGeometry(0.084, 0.084, 0.013, 24),
        glow,
        x,
        arch(x) - 0.052,
        -1.23,
      );
    }
    for (const x of [2.83, 4.73])
      box(x, 2.025, -2.83, 1.29, 0.033, 0.075, strip);
  }
  const crown = new T.Shape();
  crown.moveTo(0, 5.78);
  crown.lineTo(5.56, 5.78);
  for (let j = 48; j >= 0; j--) {
    const x = (j * 5.56) / 48;
    crown.lineTo(x, arch(x));
  }
  crown.closePath();
  const archGeo = new T.ExtrudeGeometry(crown, {
    depth: 2.41,
    bevelEnabled: false,
  });
  for (const z of [-2.26, -0.182]) {
    const trim = new T.Shape();
    for (let i = 0; i <= 36; i++) {
      const x = (5.56 * i) / 36;
      if (i === 0) trim.moveTo(x, arch(x) - 0.096);
      else trim.lineTo(x, arch(x) - 0.096);
    }
    for (let i = 36; i >= 0; i--) {
      const x = (5.56 * i) / 36;
      trim.lineTo(x, arch(x) + 0.24);
    }
    trim.closePath();
    put(
      new T.ExtrudeGeometry(trim, {
        depth: 0.194,
        bevelThickness: 0.004,
        bevelSize: 0.004,
        bevelSegments: 1,
      }),
      m.stone,
      0,
      0,
      z,
    );
  }
  put(archGeo, m.stone, 0, 0, front - 0.01);
  // Lining seams, recessed weather beads and small hinge plates.
  box(0.003, 3.111, -0.96, 0.004, 0.381, 0.004, 0x947357);
  for (const z of [-0.81, -1.83]) {
    box(0.124, 1.405, z, 0.024, 2.8, 0.021, m.black, 0.004);
  }
  // Seal, reveal and sill behind the glass.
  for (const z of [-0.815, -1.842]) {
    box(0.091, 1.43, z, 0.023, 2.77, 0.018, m.frame, 0.003);
    for (const y of [0.37, 1.77])
      box(0.143, y, z - 0.025, 0.022, 0.09, 0.028, m.chrome, 0.004);
  }
  for (const y of [0.68, 1.03, 1.38, 1.73]) {
    box(-0.84, y + 0.027, -1.325, 0.028, 0.021, 1.02, strip);
    for (let i = 0; i < 4; i++)
      box(
        -0.885,
        y + 0.096,
        -0.98 - 0.221 * i,
        0.166,
        0.152,
        0.184,
        [0x345248, 0xb69961, 0xd3c28e, 0x76513a][i],
        0.008,
      );
  }
  // Display case set back behind the recessed main window.
  box(1.04, 1.07, -2.83, 1.69, 1.82, 0.095, m.frame, 0.014);
  box(1.04, 1.07, -2.77, 1.61, 1.74, 0.043, warm);
  box(0.53, 1.23, -2.729, 0.37, 1.17, 0.029, 0x18433e);
  box(1.04, 0.823, -2.609, 1.61, 0.061, 0.257, m.panel, 0.007);
  for (let i = 0; i < 7; i++) {
    box(
      0.59 + (i % 3) * 0.434,
      0.883 + Math.floor(i / 3) * 0.06,
      -2.606,
      0.414,
      0.063,
      0.21,
      [0xc08852, 0xcaa776, 0x776755][i % 3],
      0.019,
    );
  }
  for (const x of [0.41, 0.84, 1.42, 1.78])
    box(x, 0.51, -2.609, 0.036, 0.57, 0.04, m.frame);
  for (let i = 0; i < 15; i++) {
    const a = rand(),
      x = 0.51 + rand() * 1.08;
    box(
      x,
      0.963 + rand() * 0.04,
      -2.576,
      0.14 + a * 0.07,
      0.069,
      0.104,
      [0x56372b, 0xe7d2ab, 0xab6535, 0xd29736][i % 4],
      0.03,
      rand() * 0.5,
      rand() * 0.08,
      (rand() - 0.5) * 0.41,
    );
  }
  for (const x of [1.01, 1.79, 2.52, 2.88]) {
    box(x, 1.91, -3.15, 0.049, 1.02, 0.067, m.panel, 0.006);
  }
  const shopLiner = new T.MeshStandardMaterial({
    color: 0x634733,
    emissive: 0x9a622c,
    emissiveIntensity: 0.67,
  });
  box(2.66, 1.32, -3.64, 1.63, 1.73, 0.19, shopLiner, 0.014);
  box(
    2.24,
    1.4,
    -3.51,
    0.64,
    1.44,
    0.09,
    new T.MeshStandardMaterial({
      color: 0x183a33,
      emissive: 0x4c6762,
      emissiveIntensity: 0.21,
    }),
    0.004,
  );
  for (let i = 0; i < 5; i++) {
    box(2.99, 1.04 + 0.237 * i, -3.49, 0.74, 0.018, 0.193, m.frame, 0.003);
    for (let k = 0; k < 4; k++)
      box(
        2.751 + 0.16 * k,
        1.143 + 0.237 * i,
        -3.48,
        0.118,
        0.185,
        0.14,
        shopLiner,
        0.005,
      );
  }
  box(2.59, 2.14, -3.66, 1.74, 0.043, 0.228, m.frame);
  box(2.67, 0.544, -3.46, 1.74, 0.92, 0.35, 0x74462d, 0.012);
  box(2.67, 1.029, -3.441, 1.79, 0.075, 0.41, 0x48342a, 0.013);
  box(1.11, 1.87, -2.63, 1.31, 0.025, 0.05, strip);
  const stops = [0, 2.28, 3.2, 4.12, 5.56];
  for (let i = 0; i < 4; i++) {
    const l = stops[i],
      r = stops[i + 1],
      w = r - l,
      x = (l + r) / 2;
    face(x, 1.05, front, w, 2.1, m.glass);
    box(x, 2.6, front + 0.016, w - 0.006, 0.93, 0.143, m.panel, 0.006);
    face(x, 3.51, front, w, 0.9, m.glass);
    box(l, 1.08, front + 0.03, 0.085, 2.16, 0.19, m.frame, 0.006);
    box(
      l,
      3.08 + (arch(l) - 3.08) / 2,
      front + 0.036,
      0.066,
      arch(l) - 3.08,
      0.16,
      m.frame,
      0.004,
    );
    if (i === 1 || i === 2) {
      box(x, 0.84, front + 0.1, w, 0.046, 0.039, m.chrome, 0.002);
      box(x, 0.081, front + 0.068, w, 0.162, 0.09, m.frame, 0.005);
      box(x, 2.068, front + 0.074, w - 0.15, 0.035, 0.038, strip);
      const a = i === 1 ? r - 0.097 : l + 0.097;
      tube(
        [
          [a, 0.9, front + 0.112],
          [a, 0.925, front + 0.175],
          [a, 1.05, front + 0.188],
          [a, 1.19, front + 0.175],
          [a, 1.2, front + 0.112],
        ],
        0.016,
        m.chrome,
      );
    }
  }
  for (const x of stops) {
    for (const dx of [-0.055, 0.055])
      box(x + dx, 1.05, front + 0.011, 0.014, 2.07, 0.049, m.black, 0.002);
    box(x, 2.055, front + 0.122, 0.026, 0.026, 0.021, m.chrome, 0.009);
  }
  for (const y of [0.015, 0.048, 0.077])
    box(2.31, y, front + 0.106, 4.62, 0.017, 0.041, m.frame, 0.003);
  for (const y of [0.035, 2.11, 3.084])
    box(2.78, y, front + 0.04, 5.56, 0.065, 0.185, m.frame, 0.004);
  for (let j = 0; j < 26; j++) {
    const x0 = (j * 5.56) / 26,
      x1 = ((j + 1) * 5.56) / 26;
    box(
      (x0 + x1) / 2,
      (arch(x0) + arch(x1)) / 2 - 0.03,
      front + 0.04,
      0.224,
      0.063,
      0.17,
      m.frame,
      0,
      0,
      0,
      Math.atan2(arch(x1) - arch(x0), x1 - x0),
    );
  }
  box(1.14, 0.88, front + 0.06, 2.21, 0.079, 0.12, m.frame, 0.004);
  face(
    1.78,
    1.645,
    front + 0.066,
    0.55,
    0.227,
    label("850", "#ffe4af", null, 2.4, "500"),
  );
  const caution = new T.MeshBasicMaterial({
    map: paint(256, 256, (c) => {
      c.fillStyle = "#e3bd36";
      c.beginPath();
      c.arc(128, 128, 123, 0, 2 * pi);
      c.fill();
      c.textAlign = "center";
      c.fillStyle = "#322510";
      c.font = "bold 33px Arial";
      c.fillText("CAUTION", 128, 133);
      c.font = "18px Arial";
      c.fillText("AUTOMATIC", 128, 94);
      c.fillText("DOOR", 128, 161);
    }),
    transparent: true,
    depthWrite: false,
  });
  face(2.74, 1.265, front + 0.126, 0.218, 0.218, caution);
  put(
    new T.CylinderGeometry(0.079, 0.079, 0.011, 24),
    m.frame,
    1.12,
    0.89,
    front + 0.131,
    0,
    pi / 2,
  );
  face(
    1.12,
    0.89,
    front + 0.146,
    0.13,
    0.064,
    label("PUSH", "#d3c7b1", null, 2.8, "500"),
  );
  shadow(1.29, -2.34, 4.9, 1.03);
  shadow(1.84, -1.18, 7.26, 3.6);
  shadow(0.06, -1.15, 0.85, 3.61);
  const seal = paint(192, 192, (c) => {
    c.strokeStyle = "#e7e0cf";
    c.lineWidth = 7;
    c.beginPath();
    c.arc(96, 96, 88, 0, 2 * pi);
    c.stroke();
    c.beginPath();
    c.arc(96, 96, 72, 0, 2 * pi);
    c.stroke();
    c.font = "bold 34px Arial";
    c.fillStyle = "#e7e0cf";
    c.textAlign = "center";
    c.fillText("850", 96, 108);
  });
  face(
    2.54,
    1.36,
    front + 0.129,
    0.163,
    0.163,
    new T.MeshBasicMaterial({
      map: seal,
      transparent: true,
      opacity: 0.83,
      depthWrite: false,
    }),
  );
  // Blade signs on wall brackets.
  function sign(x, bottom, h, w, name, col, bg) {
    for (const y of [bottom + 0.13, bottom + h - 0.13]) {
      box(x, y, 0.024, 0.17, 0.15, 0.046, m.chrome, 0.009);
      box(x, y, 0.15, 0.06, 0.053, 0.31, m.chrome, 0.004);
    }
    box(x, bottom + h / 2, 0.22 + w / 2, 0.105, h, w, bg, 0.011);
    face(
      x + 0.056,
      bottom + h / 2,
      0.22 + w / 2,
      h * 0.94,
      w * 0.84,
      label(name, col, null, h / w, "500"),
      pi / 2,
      0,
      pi / 2,
    );
  }
  sign(-7.65, 2.81, 1.17, 0.57, "L O V E S A C", "#f8f6f1", 0x34383b);
  sign(-0.42, 3.015, 1.47, 0.65, "orangetheory", "#d53322", 0x979493);
  face(
    -0.362,
    3.73,
    0.756,
    1.34,
    0.097,
    label("F   I   T   N   E   S   S", "#ede9de", null, 13, "500", 0.86),
    pi / 2,
    0,
    -pi / 2,
  );
  tube(
    [
      [-0.35, 3.015, 0.22],
      [-0.35, 2.89, 0.14],
      [-0.35, 3.01, 0],
    ],
    0.01,
    m.black,
  );
  // Rounded planter with folded, individually oriented leaves in three tiers.
  const px = 0.366,
    pz = -0.127;
  put(new T.CylinderGeometry(0.325, 0.236, 0.53, 48), m.black, px, 0.27, pz);
  put(
    new T.TorusGeometry(0.317, 0.016, 8, 48),
    m.frame,
    px,
    0.52,
    pz,
    0,
    pi / 2,
  );
  shadow(px, pz, 1.35, 1.12);
  shadow(px, pz, 0.97, 0.77);
  shadow(px, pz, 0.84, 0.83);
  // Three contrasting growth patterns: trailing stems, a compact crown and upright blades.
  put(new T.CylinderGeometry(0.306, 0.304, 0.031, 48), 0x2d1f15, px, 0.51, pz);
  // Woody stems and shaded central growth under the outer leaves.
  for (let i = 0; i < 36; i++) {
    const a = (pi * 2 * i) / 36,
      b = Math.sin(i * 7.7);
    const stemRadius = 0.2 + 0.041 * b;
    const thicket = 0x33231a;
    tube(
      [
        [px + Math.cos(a) * stemRadius, 0.507, pz + Math.sin(a) * stemRadius],
        [px + Math.cos(a) * 0.223, 0.614, pz + Math.sin(a) * 0.223],
        [px + Math.cos(a) * 0.298, 0.693 + 0.037 * b, pz + Math.sin(a) * 0.298],
      ],
      0.005,
      thicket,
    );
    if (i % 3 === 0)
      tube(
        [
          [px + Math.cos(a) * 0.06, 0.5, pz + Math.sin(a) * 0.06],
          [px + Math.cos(a) * 0.051, 0.657, pz + Math.sin(a) * 0.051],
          [px + Math.cos(a) * 0.123, 0.832, pz + Math.sin(a) * 0.123],
        ],
        0.008,
        0x391325,
      );
  }
  const greens = new T.MeshStandardMaterial({
    map: m.leaf_diff,
    normalMap: m.leaf_nor_gl,
    normalScale: new T.Vector2(0.47, 0.47),
    alphaMap: m.leaf_alpha,
    alphaTest: 0.49,
    alphaToCoverage: true,
    vertexColors: true,
    side: T.DoubleSide,
    roughness: 0.72,
  });
  const coleus = greens.clone();
  const spike = new T.MeshStandardMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    roughness: 0.5,
  });
  const V = T.Vector3;
  function foliage(kind, mat, count, generate) {
    const verts = [],
      colors = [],
      tex = [],
      ids = [];
    const across = kind === 2 ? 4 : 6,
      along = kind === 2 ? 14 : 7;
    for (let i = 0; i < count; i++) {
      const { x, y, z, theta, length, width, pitch, droop, roll, brightness } =
        generate(i);
      const side = new V(-Math.sin(theta), 0, Math.cos(theta));
      const out = new V(Math.cos(theta), 0, Math.sin(theta));
      const base = verts.length / 3,
        twist = (rand() - 0.5) * 1.32;
      const light = 0.63 + rand() * 0.63;
      const green = new T.Color().setRGB(
        2.29 + rand() * 0.86,
        2.42 + rand() * 0.55,
        0.11,
      );
      const purple = new T.Color().setRGB(0.33 + rand() * 0.28, 0.033, 0.116);
      const dark = new T.Color().setRGB(0.085 + rand() * 0.06, 0.008, 0.024);
      for (let j = 0; j <= along; j++) {
        const t = j / along;
        const angle = pitch - droop * t;
        const mid = new V(x, y, z).addScaledVector(
          out,
          length * t * Math.cos(pitch - 0.5 * droop * t),
        );
        mid.y += length * t * Math.sin(pitch - 0.5 * droop * t);
        const up = new V(
          -Math.cos(theta) * Math.sin(angle),
          Math.cos(angle),
          -Math.sin(theta) * Math.sin(angle),
        );
        const bank = roll + twist * t;
        const lat = side
          .clone()
          .multiplyScalar(Math.cos(bank))
          .addScaledVector(up, Math.sin(bank));
        const lift = up
          .clone()
          .multiplyScalar(Math.cos(bank))
          .addScaledVector(side, -Math.sin(bank));
        for (let l = 0; l <= across; l++) {
          const u = (l / across) * 2 - 1;
          const span =
            kind === 2
              ? width * Math.pow(0.002 + Math.sin(0.19 + t * 2.95), 0.71)
              : width;
          const p = mid.clone().addScaledVector(lat, u * span);
          const fold =
            0.35 * Math.abs(u) + 0.14 * Math.sin(10 * t + u * 1.1) * u * u;
          p.addScaledVector(lift, span * fold);
          verts.push(p.x, p.y, p.z);
          tex.push(
            (345 + u * 147 + 26 * (1 - t)) / 1024,
            1 - (804 - 388 * t) / 1024,
          );
          const c =
            kind === 0
              ? green.clone()
              : kind === 1
                ? purple.clone()
                : dark.clone();
          if (kind === 1)
            c.lerp(
              new T.Color(1.59, 1.23, 0.58),
              Math.pow(Math.abs(u), 2.6) * 1.45,
            );
          if (kind === 2 && l === across / 2) c.multiplyScalar(1.72);
          c.multiplyScalar(light * brightness * (0.32 + 0.8 * t));
          colors.push(c.r, c.g, c.b);
          if (j < along && l < across) {
            const a = base + j * (across + 1) + l,
              b = a + across + 1;
            ids.push(a, a + 1, b, b, a + 1, b + 1);
          }
        }
      }
    }
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(verts, 3));
    g.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
    g.setAttribute("uv", new T.Float32BufferAttribute(tex, 2));
    g.setIndex(ids);
    g.computeVertexNormals();
    put(g, mat, 0, 0, 0);
  }
  const trails = Array.from({ length: 34 }, (_, i) => {
    const a = (pi * 2 * (i + rand() * 0.95)) / 34;
    const drop =
      0.223 + 0.359 * Math.pow(Math.sin(3.2 * a + 1.6), 2) + rand() * 0.09;
    return { a, drop };
  });
  foliage(0, greens, 34 * 14, (i) => {
    const { a, drop } = trails[Math.floor(i / 14)],
      t = (i % 14) / 14;
    const angle = a + 0.12 * Math.sin(4 * t + a * 7);
    const r = 0.304 + 0.093 * Math.sin(t * 2.1) + 0.056 * rand();
    return {
      x: px + Math.cos(angle) * r,
      y: 0.662 - drop * t,
      z: pz + Math.sin(angle) * r,
      theta: angle + (i % 2 ? 0.84 : -0.84) + rand() * 0.74 - 0.37,
      length: 0.083 + rand() * 0.073,
      width: 0.044 + rand() * 0.023,
      pitch: rand() * 0.88 - 0.21 - t * 0.43,
      droop: 0.68 + rand() * 0.88,
      roll: (rand() - 0.5) * 1.6,
      brightness: 0.48 + 0.53 * t,
    };
  });
  foliage(1, coleus, 466, (i) => {
    const a = i * 2.39996,
      r = 0.35 * Math.sqrt(rand());
    return {
      x: px + Math.cos(a) * r,
      y: 0.786 - 0.31 * r + rand() * 0.165,
      z: pz + Math.sin(a) * r,
      theta: a + rand() - 0.5,
      length: 0.155 + rand() * 0.105,
      width: 0.052 + rand() * 0.028,
      pitch: 0.92 - 2.87 * r + rand() * 0.72,
      droop: 0.63 + rand() * 1.14,
      roll: rand() * 1.55 - 0.775,
      brightness: 0.97,
    };
  });
  foliage(2, spike, 94, (i) => {
    const a = i * 2.39996,
      r = rand() * 0.143;
    return {
      x: px + Math.cos(a) * r,
      y: 0.71 + rand() * 0.075,
      z: pz + Math.sin(a) * r,
      theta: a + rand() * 0.41,
      length: 0.265 + rand() * 0.311,
      width: 0.012 + rand() * 0.016,
      pitch: 1.48 + rand() * 0.32 - r * 3.4,
      droop: 0.42 + r * 9,
      roll: (rand() - 0.5) * 1.9,
      brightness: 1.3,
    };
  });
  // Soft, mottled shade from the tree canopy outside the study area.
  const penumbra = paint(1024, 1024, (ctx, w, h) => {
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 115; i++) {
      const x = rand() * w,
        y = rand() * h;
      const r = 20 + rand() * 74;
      for (let j = 0; j < 52; j++) {
        const a = rand() * pi * 2,
          s = Math.sqrt(rand()) * r;
        const u = x + s * Math.cos(a),
          v = y + s * Math.sin(a);
        const q = ctx.createRadialGradient(u, v, 0, u, v, 6 + rand() * 21);
        q.addColorStop(0, "#0000006e");
        q.addColorStop(1, "#00000000");
        ctx.fillStyle = q;
        ctx.fillRect(u - 28, v - 28, 56, 56);
      }
    }
  });
  penumbra.wrapS = penumbra.wrapT = T.RepeatWrapping;
  const shadeStrength = { value: 1 };
  function surfaceShading(mat) {
    const base = mat.onBeforeCompile;
    const cacheKey = mat.customProgramCacheKey();
    mat.customProgramCacheKey = () => cacheKey + "-canopy";
    mat.onBeforeCompile = (s, r) => {
      base.call(mat, s, r);
      s.uniforms.penumbra = { value: penumbra };
      s.uniforms.shadeStrength = shadeStrength;
      s.vertexShader =
        "varying vec3 streetPoint;\n" +
        s.vertexShader.replace(
          "#include <begin_vertex>",
          "#include <begin_vertex>\n streetPoint=position;",
        );
      s.fragmentShader =
        "varying vec3 streetPoint; uniform sampler2D penumbra; uniform float shadeStrength;\n" +
        s.fragmentShader.replace(
          "#include <opaque_fragment>",
          `
          vec2 pos=streetPoint.xy+vec2(.8,-1.5)*streetPoint.z;
          float dapple=1.-texture2D(penumbra,pos*.075+vec2(.61,.33)).r;
          float edge=smoothstep(.35,2.8,streetPoint.z);
          float amt=(.065+.20*edge)*shadeStrength;
          outgoingLight*=vec3(1.)-vec3(1.,.92,.76)*dapple*amt;
          float showroom=1.-smoothstep(-2.2,-.26,streetPoint.z);
          if(streetPoint.x<-.825&&streetPoint.y<4.2)outgoingLight*=1.-showroom*.63;
          if(streetPoint.x>.2&&streetPoint.z< -3.)outgoingLight*=.57;
          float contact=(1.-smoothstep(.0,.32,abs(streetPoint.z)))*(1.-smoothstep(0.,.26,abs(streetPoint.y)));
          outgoingLight*=1.-.39*contact;
          // Occlusion in the entry recess, at its jambs and around the planter.
          float x=streetPoint.x,y=streetPoint.y,z=streetPoint.z;
          if(y>2.21 && z< -2.27 && z> -2.46 && x>.06){
            float reflection=smoothstep(.33,3.6,x)*.9;
            outgoingLight*=.45+.53*reflection;
            outgoingLight+=vec3(.085,.079,.08)*reflection;
          }
          float inset=smoothstep(.03,1.84,-z);
          float angle=exp(-abs(x)*4.)*inset;
          float ceiling=exp(-max(0.,3.84-y)*2.1)*inset;
          float foot=exp(-max(0.,y)*4.);
          float pot=1.-smoothstep(.19,.83,length((streetPoint-vec3(.36,.43,-.13))*vec3(1.,.82,1.)));
          outgoingLight*=1.-.44*pot;
          outgoingLight*=1.-.19*angle-.23*ceiling;
          outgoingLight*=1.-.19*foot*inset;
          outgoingLight*=1.-.22*exp(-abs(y-4.9)*10.)*step(x,-.82);
          #include <opaque_fragment>
        `,
        );
    };
  }
  // Batch by surface to keep the static test scene cheap to redraw.
  for (const [mat, list] of groups) {
    if (mat.isMeshStandardMaterial) surfaceShading(mat);
    const g = mergeGeometries(list);
    const mesh = new T.Mesh(g, mat);
    mesh.castShadow = !mat.transparent;
    mesh.receiveShadow = !mat.transparent;
    mesh.renderOrder = mat === m.glass ? 2 : mat.transparent ? 3 : 0;
    scene.add(mesh);
    for (const source of list) source.dispose();
  }
  return shadeStrength;
}
