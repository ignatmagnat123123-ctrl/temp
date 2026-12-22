import * as T from "three";

// Alpha-tested branches are draped over curved, irregular surfaces.
// No camera-facing sprites. The canopy remains volumetric from above.
// The three habits are illustrative. Keep a single leaf silhouette and
// vein pattern per habit across the branch and close-up representations.
const habits = [
  { length: 1.04, width: 1.24, droop: 0.018, density: 0.04, tone: 0xfff1de },
  { length: 1.14, width: 0.61, droop: 0.048, density: 0.47, tone: 0xe6f6ff },
  { length: 0.88, width: 1.02, droop: 0.029, density: 0.18, tone: 0xfffbe6 },
];
function spray(random, leaf, alpha, type) {
  const tile = document.createElement("canvas");
  tile.width = tile.height = 256;
  const pixels = tile.getContext("2d", { willReadFrequently: true });
  // Crop one leaf from the Shrub 01 atlas and transfer its opacity.
  function crop(map) {
    const scale = map.image.width / 640;
    pixels.drawImage(
      map.image,
      276 * scale,
      0,
      172 * scale,
      244 * scale,
      0,
      0,
      256,
      256,
    );
    return pixels.getImageData(0, 0, 256, 256);
  }
  const mask = crop(alpha),
    rgb = crop(leaf);
  const habit = habits[type];
  for (let i = 0; i < rgb.data.length; i += 4) {
    const x = ((i / 4) % 256) / 255 - 0.5,
      y = Math.floor(i / 1024) / 255;
    const edge = Math.abs(x - 0.055 * (y - 0.52));
    const lobes =
      0.92 + 0.08 * Math.sin(29 * y + 1.4) + 0.04 * Math.sin(y * 61);
    const limit =
      type === 0
        ? 0.493 * Math.pow(Math.sin(Math.PI * y), 0.64) * lobes
        : type === 1
          ? 0.43 * Math.pow(Math.sin(Math.PI * y), 0.95)
          : 0.51;
    rgb.data[i + 3] = edge < limit || edge < 0.045 ? mask.data[i] : 0;
  }
  pixels.putImageData(rgb, 0, 0);
  const el = document.createElement("canvas");
  el.width = el.height = 1024;
  const g = el.getContext("2d");
  g.strokeStyle = "#513929";
  const leaves = [];
  function twig(x, y, angle, length, level) {
    const u = x + Math.sin(angle) * length,
      v = y - Math.cos(angle) * length;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(u, v);
    g.lineWidth = level * 1.6 + 1;
    if (level < 3) g.stroke();
    if (level > 0) {
      for (const sign of [-1, 0, 1])
        twig(
          u,
          v,
          angle + sign * (0.39 + random() * 0.62),
          length * (0.6 + random() * 0.26),
          level - 1,
        );
    } else {
      for (let j = 0; j < 12; j++) {
        const d = random() * 71,
          a = angle + (random() - 0.5) * 4.3;
        leaves.push([
          u + Math.sin(a) * d,
          v - Math.cos(a) * d,
          a,
          15 + random() * 24,
        ]);
      }
    }
  }
  for (let i = 0; i < 10; i++)
    twig(512, 512, i * 0.628 + random() * 0.45, 61 + random() * 79, 3);
  for (const [x, y, a, l] of leaves) {
    g.save();
    g.translate(x, y);
    g.rotate(a);
    const len = l * habit.length;
    const w = l * habit.width * (0.29 + random() * 0.51);
    // Leave gaps between overlapping sprays without reseeding the grove.
    if (Math.sin(31 * a + x) < habit.density)
      g.drawImage(tile, -w * 0.5, -len, w, len);
    g.restore();
  }
  g.globalCompositeOperation = "source-atop";
  const falloff = g.createRadialGradient(512, 512, 0, 512, 512, 458);
  falloff.addColorStop(0, "rgba(13,23,11,.61)");
  falloff.addColorStop(0.68, "rgba(16,28,12,.17)");
  falloff.addColorStop(1, "rgba(16,28,12,0)");
  g.fillStyle = falloff;
  g.fillRect(0, 0, 1024, 1024);
  // Slight differences between individual leaves break up the large patches
  // of uniform colour, including the edges visible against the sky.
  for (const [x, y, a, l] of leaves) {
    g.fillStyle =
      random() > 0.36 ? "rgba(16,43,20,.17)" : "rgba(251,218,87,.15)";
    g.beginPath();
    g.ellipse(x, y, l * 0.27, l * 0.58, a, 0, Math.PI * 2);
    g.fill();
  }
  const map = new T.CanvasTexture(el);
  map.anisotropy = 4;
  const leafMap = new T.CanvasTexture(tile);
  leafMap.anisotropy = 4;
  return { map, leafMap };
}

function bough() {
  // Three smaller sprays radiate on separate axes from the same joint.
  // Keep the serrated silhouette of each leaf instead of clipping the edges.
  const src = new T.PlaneGeometry(1, 1, 3, 3);
  const pos = [],
    uv = [],
    indices = [];
  for (const [rx, ry, rz, scale] of [
    [0.23, 0.1, -0.38, 1.04],
    [1.21, 0.56, 0.47, 0.86],
    [-0.83, -1.03, -0.87, 0.77],
  ]) {
    const rotation = new T.Euler(rx, ry, rz);
    const offset = pos.length / 3;
    const p = src.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        y = p.getY(i);
      const v = new T.Vector3(
        x + 0.039 * Math.sin(10 * y + 4 * x),
        y + 0.041 * Math.cos(8 * x - y) + 0.086,
        0.072 - 0.36 * (x * x + y * y) + 0.044 * Math.sin(11 * y - 5 * x),
      );
      v.multiplyScalar(scale).applyEuler(rotation);
      pos.push(...v);
    }
    uv.push(...src.attributes.uv.array);
    for (const i of src.index.array) indices.push(i + offset);
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

// The root collar and trunk share a single continuous bark surface.
function trunkShape() {
  const g = new T.CylinderGeometry(1, 1, 1, 17, 8);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = p.getY(i) + 0.5,
      x = p.getX(i),
      z = p.getZ(i),
      theta = Math.atan2(z, x);
    const buttress = 0.49 + 0.47 * Math.sin(theta * 7 + t * 4);
    const r =
      1.02 -
      0.36 * t +
      (0.42 + buttress * 0.83) * Math.exp(-t * 10) +
      0.071 * Math.sin(5 * theta - t * 7);
    p.setXYZ(
      i,
      x * r + 0.14 * Math.sin(t * 6),
      t - 0.5,
      z * r + 0.115 * Math.sin(t * 9),
    );
  }
  g.computeVertexNormals();
  return g;
}

// A compound shoot in local metres. The midrib is a ridge, with two
// folded halves on either side. Each petiole starts on its own twig.
function shoot(habit) {
  const blades = [],
    stems = [];
  let seed = 5013;
  const rand = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const point = (x, y, z) => new T.Vector3(x, y, z);
  function stick(a, b, r) {
    const axis = b.clone().sub(a).normalize();
    const side = point(0, 0, 1).cross(axis).normalize();
    const front = side.clone().cross(axis);
    function edge(p, i, radius) {
      const theta = i * Math.PI * 0.5;
      return p
        .clone()
        .addScaledVector(side, Math.cos(theta) * radius)
        .addScaledVector(front, Math.sin(theta) * radius);
    }
    for (let j = 0; j < 4; j++)
      stems.push([
        edge(a, j, r),
        edge(a, j + 1, r),
        edge(b, j + 1, r * 0.43),
        edge(b, j, r * 0.43),
      ]);
  }
  const joint = point(0.034, 0.49, 0.024),
    tip = point(-0.025, 0.94, 0.062);
  stick(point(0, 0, 0), joint, 0.013);
  stick(joint, tip, 0.007);
  for (let i = 0; i < 7; i++) {
    const angle = i * 2.4;
    const a =
      i < 3
        ? joint.clone().multiplyScalar(0.41 + i * 0.24)
        : joint.clone().lerp(tip, (i - 3) * 0.286);
    const length = 0.41 - i * 0.027;
    const b = a
      .clone()
      .add(
        point(
          Math.sin(angle) * length,
          0.21 + rand() * 0.16,
          Math.cos(angle) * length,
        ),
      );
    stick(a, b, 0.005);
    const stem = b.clone().sub(a).normalize();
    for (let j = 0; j < 9; j++) {
      const root = a.clone().lerp(b, 0.18 + 0.102 * j);
      const az = angle + (j % 2 ? 1 : -1) * (0.67 + rand() * 0.95);
      const axis = point(Math.sin(az), rand() * 0.92 - 0.58, Math.cos(az))
        .addScaledVector(stem, 0.45)
        .normalize();
      const side = point(-axis.z, rand() * 0.7 - 0.35, axis.x).normalize();
      const size = (0.09 + rand() * 0.075) * habit.length;
      const end = root.clone().addScaledVector(axis, size);
      end.y -= habit.droop;
      const ridge = root.clone().lerp(end, 0.5);
      ridge.y += size * 0.125;
      const tone = 0.61 + rand() * 0.55;
      for (const sign of [-1, 1]) {
        const margin = side
          .clone()
          .multiplyScalar((size * 0.35 * sign * habit.width) / habit.length);
        const left = root.clone().add(margin),
          right = end.clone().add(margin);
        blades.push([root, left, right, end, ridge, tone, sign]);
      }
    }
  }
  function mesh(items, leaf) {
    const geo = new T.BufferGeometry();
    const pos = [],
      uv = [],
      colors = [],
      index = [];
    for (const [a, b, c, d, mid, tone, sign] of items) {
      const n = pos.length / 3;
      pos.push(...a, ...b, ...c, ...d);
      if (leaf) {
        pos.push(...mid);
        const u = sign > 0 ? 1 : 0;
        uv.push(0.5, 0, u, 0, u, 1, 0.5, 1, 0.5, 0.5);
        for (let j = 0; j < 5; j++) colors.push(tone, tone, tone * 0.94);
        index.push(n, n + 1, n + 4, n + 1, n + 2, n + 4, n + 2, n + 3, n + 4);
      } else {
        uv.push(0, 0, 1, 0, 1, 1, 0, 1);
        index.push(n, n + 1, n + 2, n, n + 2, n + 3);
      }
    }
    geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
    geo.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
    if (leaf)
      geo.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
    geo.setIndex(index);
    geo.computeVertexNormals();
    return geo;
  }
  return [mesh(blades, true), mesh(stems, false)];
}

// Keep only local sprigs resident. All endpoints, directions and colours
// depend on the tree, so returning to a street restores the same canopy.
function closeShoots(group, grove, leafMap, habit) {
  const [foliage, wood] = shoot(habit);
  // Bound the visible set by 56 m cells and their eight neighbours.
  const blocks = new Map();
  for (const { x, z, tips } of grove) {
    const key = Math.floor(x / 56) * 64 + Math.floor(z / 56);
    blocks.set(key, (blocks.get(key) || 0) + 4 * tips.length);
  }
  let capacity = 0;
  for (let x = -10; x <= 9; x++)
    for (let z = -10; z <= 9; z++) {
      let count = 0;
      for (let i = -1; i <= 1; i++)
        for (let j = -1; j <= 1; j++)
          count += blocks.get(64 * (x + i) + z + j) || 0;
      capacity = Math.max(capacity, count);
    }
  const leaves = new T.InstancedMesh(
    foliage,
    new T.MeshBasicMaterial({
      map: leafMap,
      alphaTest: 0.39,
      side: T.DoubleSide,
      vertexColors: true,
    }),
    capacity,
  );
  const twigs = new T.InstancedMesh(
    wood,
    new T.MeshBasicMaterial({ color: 0x594432, side: T.DoubleSide }),
    capacity,
  );
  leaves.userData.foliage = true;
  twigs.instanceMatrix = leaves.instanceMatrix;
  leaves.instanceMatrix.setUsage(T.DynamicDrawUsage);
  group.add(leaves, twigs);
  const last = new T.Vector3(Infinity, 0, 0),
    dummy = new T.Object3D(),
    up = new T.Vector3(0, 1, 0),
    color = new T.Color();
  function follow(eye) {
    twigs.visible = leaves.visible = !!eye;
    if (!eye || last.distanceToSquared(eye) < 0.64) return;
    last.copy(eye);
    let count = 0;
    for (const tree of grove) {
      const d = Math.hypot(tree.x - eye.x, tree.z - eye.z);
      if (d > 28) continue;
      const size = 1 - T.MathUtils.smoothstep(d, 11, 28);
      for (const [p, angle, light] of tree.tips) {
        for (let j = 0; j < 4; j++) {
          const a = angle + j * 1.915;
          const drop = Math.sin(a * 7.37);
          const axis = new T.Vector3(
            Math.cos(a),
            drop * 0.92 + 0.09,
            Math.sin(a),
          ).normalize();
          dummy.position.copy(p);
          dummy.quaternion.setFromUnitVectors(up, axis);
          dummy.rotateY(a * 3.48);
          dummy.scale.setScalar(size * (0.88 + 0.29 * Math.sin(a * 5.31)));
          dummy.updateMatrix();
          leaves.setMatrixAt(count, dummy.matrix);
          leaves.setColorAt(
            count++,
            color.copy(tree.tint).multiplyScalar(light * (0.94 + 0.28 * drop)),
          );
        }
      }
    }
    leaves.count = twigs.count = count;
    leaves.instanceMatrix.needsUpdate = true;
    if (leaves.instanceColor) leaves.instanceColor.needsUpdate = true;
    leaves.computeBoundingSphere();
    twigs.boundingSphere = leaves.boundingSphere;
  }
  follow(null);
  return follow;
}

// A taper with a swollen joint and a slight bend in the middle.
function limb() {
  const g = new T.CylinderGeometry(0.39, 1, 1, 7, 5, true);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = p.getY(i) + 0.5;
    const r = 1 + 0.22 * Math.exp(-t * 14) + 0.13 * Math.sin(6.28 * t);
    p.setX(i, p.getX(i) * r + Math.sin(3.14 * t) * 0.81);
    p.setZ(i, p.getZ(i) * r + 0.38 * Math.sin(6.28 * t));
  }
  g.computeVertexNormals();
  return g;
}

export async function grove(trees, height, base, street) {
  let seed = 93251;
  const random = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const group = new T.Group();
  const loader = new T.TextureLoader();
  const [leaf, alpha, bark, barkN, grass, grassN] = await Promise.all(
    [
      "shrub_diff",
      "shrub_alpha",
      "bark_brown_02_diff",
      "bark_brown_02_nor_gl",
      "leafy_grass_diff",
      "leafy_grass_nor_gl",
    ].map((name) => loader.loadAsync("../assets/" + name + ".jpg")),
  );
  for (const tex of [bark, barkN, grass, grassN]) {
    tex.wrapS = tex.wrapT = T.RepeatWrapping;
    tex.anisotropy = 8;
  }
  bark.colorSpace = T.SRGBColorSpace;
  bark.repeat.set(1, 2.4);
  barkN.repeat.copy(bark.repeat);
  const layers = habits.map((habit, type) => {
    // Extra textures must not change the seed sequence for later trees.
    const saved = seed;
    const { map, leafMap } = spray(random, leaf, alpha, type);
    if (type > 0) seed = saved;
    const material = new T.MeshBasicMaterial({
      map,
      side: T.DoubleSide,
      alphaTest: 0.47,
    });
    return { material, leafMap, trees: [] };
  });
  leaf.dispose();
  alpha.dispose();
  const crowns = new T.InstancedMesh(
    bough(),
    layers[0].material,
    trees.length * 62,
  );
  const wood = new T.InstancedMesh(
    limb(),
    new T.MeshLambertMaterial({
      map: bark,
      normalMap: barkN,
      normalScale: new T.Vector2(0.92, 0.92),
    }),
    trees.length * 67,
  );
  const trunks = new T.InstancedMesh(trunkShape(), wood.material, trees.length);
  const up = new T.Vector3(0, 1, 0),
    dummy = new T.Object3D();
  const shadow = document.createElement("canvas");
  shadow.width = shadow.height = 2048;
  // Use the same 25 cm pavement mask as the street, without reading it
  // back from the GPU. Roots disappear under concrete at its edge.
  const paving = (await street).mask.image;
  const sample = document.createElement("canvas");
  sample.width = sample.height = 2048;
  const surface = sample.getContext("2d");
  surface.drawImage(paving, 0, 0, 2048, 2048);
  const pixels = surface.getImageData(0, 0, 2048, 2048).data;
  function paved(x, z) {
    const k = 4 * (Math.floor(1024 + 2 * x) + 2048 * Math.floor(1024 + 2 * z));
    return pixels[k] > 21 || pixels[k + 1] > 21;
  }
  const ctx = shadow.getContext("2d");
  ctx.scale(2, 2);
  ctx.translate(512, 512);
  ctx.fillStyle = "#fff";
  ctx.fillRect(-512, -512, 1024, 1024);
  let ci = 0,
    wi = 0,
    ti = 0;
  function branch(from, to, r, main = false) {
    const delta = to.clone().sub(from);
    dummy.position.copy(from).lerp(to, 0.5);
    dummy.scale.set(r, delta.length() + 0.045, r);
    dummy.quaternion.setFromUnitVectors(up, delta.normalize());
    if (!main) dummy.rotateY(from.x * 1.13 + to.z * 2.39);
    dummy.updateMatrix();
    if (main) {
      trunks.setMatrixAt(ti, dummy.matrix);
      trunks.setColorAt(
        ti++,
        new T.Color(0xe4ddcd).multiplyScalar(0.69 + random() * 0.33),
      );
      return;
    }
    wood.setMatrixAt(wi, dummy.matrix);
    wood.setColorAt(
      wi++,
      new T.Color(0xede4dc).multiplyScalar(0.68 + random() * 0.41),
    );
  }
  function shade(x, z, r, alpha) {
    const gradient = ctx.createRadialGradient(x, z, 0, x, z, r);
    gradient.addColorStop(0, "rgba(0,0,0," + alpha + ")");
    gradient.addColorStop(0.68, "rgba(0,0,0," + alpha * 0.71 + ")");
    gradient.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = gradient;
    ctx.fillRect(x - r, z - r, 2 * r, 2 * r);
  }
  for (const [x, z, h, r] of trees) {
    const y = height(x, z) - base;
    const foot = new T.Vector3(x, y - 0.35, z),
      fork = new T.Vector3(
        x + (random() - 0.5) * 0.49,
        y + h * (0.215 + random() * 0.139),
        z + (random() - 0.5) * 0.49,
      );
    const habit = ti % 3;
    const thickness = Math.min(0.46, (0.013 + random() * 0.008) * h);
    branch(foot, fork, thickness, true);
    branch(fork, new T.Vector3(x, y + h * 0.81, z), thickness * 0.68);
    const leader = dummy.matrix.clone();
    const along = (m, t) =>
      new T.Vector3(
        Math.sin(3.14 * t) * 0.81,
        t - 0.5,
        0.38 * Math.sin(6.28 * t),
      ).applyMatrix4(m);
    for (let i = 0; i < 6; i++) {
      const a = i * 1.047 + random() * 0.49;
      const end = foot
        .clone()
        .add(
          new T.Vector3(Math.sin(a), 0, Math.cos(a)).multiplyScalar(
            thickness * (2.19 + random() * 2.19),
          ),
        );
      for (let f = 0.25; f <= 1; f += 0.125) {
        if (!paved(x + (end.x - x) * f, z + (end.z - z) * f)) continue;
        end.lerp(foot, 1 - f);
        break;
      }
      end.y = height(end.x, end.z) - base - 0.149;
      branch(
        new T.Vector3(x, y + thickness * (0.36 + random() * 0.43), z),
        end,
        thickness * 0.473,
      );
    }
    const tint = new T.Color(
      [
        0xb8b597, 0x85a174, 0xb9ba94, 0x849272, 0x919c82, 0xb6b777, 0x959b6f,
        0xadc27d,
      ][Math.floor(random() * 8)],
    );
    const phase = random() * Math.PI * 2;
    const tips = [];
    tint.multiply(new T.Color(habits[habit].tone));
    layers[habit].trees.push({ x, z, tint, tips });
    const width = [1.09, 0.82, 0.99][habit];
    const lean = Math.sin(phase) * 0.137 * r;
    shade(x, z, r * 1.14, 0.28);
    shade(x, z, 1.56, 0.75);
    shade(x, z, 0.81, 0.76);
    for (let i = 0; i < 8; i++) {
      const theta = i * 2.4 + phase + 0.24 * Math.cos(i * 13.4 + phase * 1.72);
      const radial =
        r *
        width *
        (i < 5 ? 0.63 : 0.38) *
        (0.94 + 0.136 * Math.sin(phase + i * 3.79));
      const dx = Math.cos(theta) * radial,
        dz = Math.sin(theta) * radial;
      const center = new T.Vector3(
        x + dx + lean,
        y + h * ((habit === 2 ? 0.46 : 0.51) + i * 0.041 + random() * 0.11),
        z + dz,
      );
      const start = along(leader, i * [0.064, 0.098, 0.072][habit]);
      const bend = start.clone().lerp(center, 0.55);
      bend.y +=
        h * (habit === 1 ? 0.048 : habit === 0 ? -0.029 : -0.046) +
        r * 0.049 * Math.sin(theta);
      bend.x += r * (random() - 0.5) * 0.24;
      branch(start, bend, thickness * 0.51);
      branch(bend, center, thickness * 0.32);
      const arm = dummy.matrix.clone();
      const tip = center.clone();
      tip.x -= dz * 0.61;
      tip.z += dx * 0.61;
      tip.y += h * [0.025, 0.077, 0.046][habit];
      branch(bend, tip, thickness * 0.21);
      tips.push(
        [tip, theta, 0.71 + i * 0.058],
        [center, theta + phase, 0.63 + i * 0.068],
        [along(arm, 0.48), theta + 1.6, 0.59 + i * 0.05],
      );
      for (const sign of [-1, 1]) {
        const start = along(arm, 0.75);
        const outer = center.clone();
        outer.x += dx * 0.37 + dz * sign * 0.32;
        outer.z += dz * 0.37 - dx * sign * 0.32;
        outer.y += h * (random() * 0.11 - [0.048, 0.005, 0.035][habit]);
        branch(start, outer, thickness * 0.125);
        tips.push(
          [outer, theta + sign, 0.82 + i * 0.05],
          [along(dummy.matrix, 0.58), theta - sign * 1.63, 0.66 + i * 0.054],
        );
        dummy.position.copy(outer);
        dummy.rotation.set(theta, phase + sign, i + sign * 0.6);
        dummy.scale.set(r * 0.405, r * 0.383, r * 0.41);
        dummy.updateMatrix();
        crowns.setMatrixAt(ci, dummy.matrix);
        crowns.setColorAt(
          ci++,
          tint.clone().multiplyScalar(0.52 + i * 0.07 + sign * 0.11),
        );
      }
      shade(center.x + h * 0.43, center.z - h * 0.29, r * 0.82, 0.23);
    }
    const crownBase = [0.365, 0.315, 0.411][habit] + random() * 0.108;
    const spread = width * (0.88 + random() * 0.22);
    const fullness = 0.55 + random() * 0.54;
    const lower = [];
    for (let i = 0; i < 46; i++) {
      const n = (i + 0.5) / 46,
        a = phase + i * 2.4;
      const radial =
        r *
        spread *
        Math.pow(Math.sin(n * Math.PI), fullness * (habit === 1 ? 0.59 : 1)) *
        (0.38 + random() * 0.61) *
        (0.96 + 0.16 * Math.cos(a * 3 + phase));
      const dx = radial * Math.sin(a),
        dz = radial * Math.cos(a);
      dummy.position.set(
        x + dx + lean * n * 1.62,
        y + h * (crownBase + (0.91 - crownBase) * n + (random() - 0.5) * 0.1),
        z + dz,
      );
      dummy.rotation.set(
        random() * Math.PI,
        random() * Math.PI * 2,
        random() * Math.PI,
      );
      dummy.scale.set(
        r * (0.51 + random() * 0.56),
        r * (0.52 + random() * 0.47),
        r * (0.46 + random() * 0.47),
      );
      if (i < 18) {
        lower.push(dummy.position.clone());
        dummy.scale.multiplyScalar([0.68, 0.78, 0.62][habit] + i * 0.011);
      }
      dummy.updateMatrix();
      crowns.setMatrixAt(ci, dummy.matrix);
      const outside = radial / r;
      const light =
        0.225 +
        0.64 * n +
        0.36 * outside +
        (0.36 * (dz - dx)) / r +
        random() * 0.26;
      crowns.setColorAt(
        ci++,
        tint.clone().multiplyScalar(Math.max(0.175, light)),
      );
    }
    // Connect low sprays to the nearest scaffold limb. Add three-dimensional
    // shoots below the card, in particular where daylight passes through.
    const joints = [fork, ...tips.map((t) => t[0])];
    for (const p of lower) {
      let parent = fork;
      for (const v of joints)
        if (v.distanceToSquared(p) < parent.distanceToSquared(p)) parent = v;
      branch(parent, p, thickness * 0.084);
      tips.push([p, p.x + phase, 0.79]);
      joints.push(p);
    }
  }
  // Red stores occlusion. Blue minus red isolates bare soil close to roots.
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (const [x, z, h] of trees) {
    const r = Math.min(1.63, 0.085 * h + 0.33);
    const dirt = ctx.createRadialGradient(x, z, 0, x, z, r);
    dirt.addColorStop(0, "#0000ff");
    dirt.addColorStop(0.4, "#0000ffdc");
    dirt.addColorStop(1, "#0000ff00");
    ctx.fillStyle = dirt;
    ctx.fillRect(x - r, z - r, 2 * r, 2 * r);
  }
  ctx.restore();
  group.add(new T.HemisphereLight(0xfff9f0, 0xb7c0b9, 1.85));
  const sun = new T.DirectionalLight(0xfff1d2, 2.1);
  sun.position.set(-0.68, 1, 0.46);
  group.add(sun);
  crowns.userData.foliage = true;
  wood.count = wi;
  // Limit each shadow and street draw to intersecting blocks, without
  // changing any of the seeded matrices or the individual tree positions.
  for (const src of [trunks, wood, crowns]) {
    const cells = new Map();
    const matrix = src.instanceMatrix.array,
      colour = src.instanceColor.array;
    for (let i = 0; i < src.count; i++) {
      const block =
        Math.floor(matrix[i * 16 + 12] / 128) * 32 +
        Math.floor(matrix[i * 16 + 14] / 128);
      const index = block * 3 + (src === crowns ? Math.floor(i / 62) % 3 : 0);
      if (!cells.has(index)) cells.set(index, []);
      cells.get(index).push(i);
    }
    for (const [index, entries] of cells) {
      const mesh = new T.InstancedMesh(
        src.geometry,
        src === crowns ? layers[((index % 3) + 3) % 3].material : src.material,
        entries.length,
      );
      mesh.userData.foliage = src.userData.foliage;
      mesh.instanceColor = new T.InstancedBufferAttribute(
        new Float32Array(entries.length * 3),
        3,
      );
      entries.forEach((i, j) => {
        mesh.instanceMatrix.array.set(
          matrix.subarray(i * 16, i * 16 + 16),
          j * 16,
        );
        mesh.instanceColor.array.set(colour.subarray(i * 3, i * 3 + 3), j * 3);
      });
      group.add(mesh);
    }
  }
  const local = layers.map(({ trees, leafMap }, type) =>
    closeShoots(group, trees, leafMap, habits[type]),
  );
  return {
    group,
    follow(eye) {
      for (const update of local) update(eye);
    },
    grass,
    grassN,
    shade: new T.CanvasTexture(shadow),
    crowns: { geometry: crowns.geometry, material: crowns.material },
  };
}

// Foundation planting is illustrative. Leave the entrance clear and reject
// any bed overlapping a street, sidewalk or parking space.
export function gardens(forest, profiles, roadMask, height, base) {
  const mask = document.createElement("canvas");
  mask.width = mask.height = 1024;
  const ctx = mask.getContext("2d");
  ctx.drawImage(roadMask.image, 0, 0, 1024, 1024);
  const pixels = ctx.getImageData(0, 0, 1024, 1024).data;
  function clear(x, z) {
    const id = 4 * ((Math.floor(z) + 512) * 1024 + Math.floor(x) + 512);
    return pixels[id] < 18 && pixels[id + 1] < 18;
  }
  const plants = [];
  for (const { home, front: s, seed } of profiles.values()) {
    if (!home || s.length < 4 || seed % 7 === 0) continue;
    const bays = Math.max(1, Math.round((s.length - 0.4) / 3.15));
    const door = ((Math.floor((bays - 1) / 2) + 0.5) * s.length) / bays;
    for (let i = 0, t = 0.86; t < s.length - 0.62; t += 0.78, i++) {
      const clearance =
        seed % 3 === 2 && Math.min(door, s.length - door) > 2.4
          ? Math.min(3.49, s.length * 0.425) + 0.91
          : 2.06;
      if (Math.abs(t - door) < clearance || (seed + i * 3) % 13 === 0) continue;
      const d = 0.77 + 0.14 * Math.cos(seed + i);
      const x = s.a[0] + s.u * t - s.w * d,
        z = s.a[1] + s.w * t + s.u * d;
      if (
        Math.hypot(x, z) > 498 ||
        !clear(x, z) ||
        !clear(x - s.w * 0.6, z + s.u * 0.6)
      )
        continue;
      plants.push([x, height(x, z) - base, z, seed]);
    }
  }
  const batch = new T.InstancedMesh(
    forest.crowns.geometry,
    forest.crowns.material,
    plants.length * 11,
  );
  const dummy = new T.Object3D();
  const c = forest.shade.image.getContext("2d");
  let j = 0;
  for (const [x, y, z, seed] of plants) {
    const r = 0.42 + 0.123 * Math.sin(x * 5 + z * 2);
    const tint = new T.Color(
      [0x6a8447, 0x93aa81, 0xa3a05a, 0x889765, 0x97b579][seed % 5],
    );
    const occlusion = c.createRadialGradient(x, z, 0, x, z, 1.15);
    occlusion.addColorStop(0, "#000d");
    occlusion.addColorStop(1, "#0000");
    c.fillStyle = occlusion;
    c.fillRect(x - 1.15, z - 1.15, 2.3, 2.3);
    for (let i = 0; i < 11; i++) {
      const a = i * 2.4 + x,
        n = i / 11;
      const dx = Math.cos(a) * r * (0.78 - 0.38 * n),
        dz = Math.sin(a) * r * (0.78 - 0.38 * n);
      dummy.position.set(x + dx, y + r * (0.29 + 1.05 * n), z + dz);
      dummy.rotation.set(-n * 1.35, -a + 1.57, i * 1.4);
      dummy.scale.setScalar(r * 1.84);
      dummy.updateMatrix();
      batch.setMatrixAt(j, dummy.matrix);
      batch.setColorAt(j++, tint.clone().multiplyScalar(0.3 + n * 0.79));
    }
  }
  batch.userData.foliage = true;
  forest.group.add(batch);
  // A coarse CPU rejection mask also keeps blades outside recessed thresholds.
  // Paved edges get an additional 4 cm check in the vertex shader.
  ctx.setTransform(1, 0, 0, 1, 512, 512);
  ctx.fillStyle = ctx.strokeStyle = "#fff";
  ctx.lineWidth = 0.48;
  for (const { b } of profiles.values()) {
    const path = new Path2D();
    for (const ring of b.rings) {
      ring.forEach(([x, z], i) => (i ? path.lineTo(x, z) : path.moveTo(x, z)));
      path.closePath();
    }
    ctx.fill(path, "evenodd");
    ctx.stroke(path);
  }
  forest.exclusion = ctx.getImageData(0, 0, 1024, 1024).data;
}

// Sample the actual triangles used to draw the terrain. The tuft positions
// remain fixed in world space even as the patch moves past the viewer.
export function lawn(ground, sunShader, exclusion) {
  const p = ground.geometry.attributes.position.array;
  const ids = ground.geometry.index.array,
    bins = new Map();
  const key = (x, z) => Math.floor(x / 8) + Math.floor(z / 8) * 256;
  for (let i = 0; i < ids.length; i += 3) {
    const a = 3 * ids[i],
      b = 3 * ids[i + 1],
      c = 3 * ids[i + 2];
    const id = key(
      (p[a] + p[b] + p[c]) / 3,
      (p[a + 2] + p[b + 2] + p[c + 2]) / 3,
    );
    if (!bins.has(id)) bins.set(id, []);
    bins.get(id).push(i);
  }
  const geo = new T.InstancedBufferGeometry();
  const tufts = new T.InstancedBufferAttribute(new Float32Array(139000 * 4), 4);
  tufts.setUsage(T.DynamicDrawUsage);
  geo.setAttribute("root", tufts);
  // Three slightly leaning, tapered grass blades per clump.
  geo.setAttribute(
    "position",
    new T.Float32BufferAttribute(
      [
        -0.007, 0, 0, 0.007, 0, 0, 0.024, 0.094, 0.014, 0.01, 0, -0.004, 0.01,
        0, 0.007, -0.009, 0.081, 0.028, -0.014, 0, -0.013, -0.009, 0, -0.022,
        -0.042, 0.072, -0.021,
      ],
      3,
    ),
  );
  const mat = new T.ShaderMaterial({
    side: T.DoubleSide,
    uniforms: ground.material.uniforms,
    vertexShader: `
    attribute vec4 root;
    uniform sampler2D nearMask,mask,crownShade;
    uniform vec2 maskCenter;
    varying vec3 world;
    varying float shade;
    void main(){
      float dist=length(cameraPosition.xz-root.xz);
      vec2 uv=vec2(.5)+(root.xz-maskCenter)*vec2(1.,-1.)/81.92;
      vec2 lane=textureLod(nearMask,uv,0.).rg;
      vec2 plan=vec2(.5)+root.xz*vec2(1.,-1.)/1024.;
      float site=textureLod(mask,plan,0.).r;
      vec3 soil=textureLod(crownShade,plan,0.).rgb;
      if(soil.b-soil.r>.4*root.w+.17)site=1.;
      if(max(lane.x,lane.y)>.26||site>.2||dist>12.){gl_Position=vec4(2.,2.,2.,1.);return;}
      float a=root.w*31.4;
      vec3 blade=position;
      blade.xz=mat2(cos(a),sin(a),-sin(a),cos(a))*blade.xz;
      blade*=vec3(.69,.33+root.w*.58,.69)*(1.-smoothstep(6.,12.,dist));
      world=root.xyz+blade;
      shade=.68+position.y*5.7+root.w*.17;
      gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
    }`,
    fragmentShader: `
      ${sunShader}
      varying vec3 world;
      varying float shade;
      uniform sampler2D grass,crownShade;
      void main(){
        float light=visibility(vec3(0.,1.,0.),world);
        vec3 lawn=texture2D(grass,world.xz/3.65).rgb;
        float contact=texture2D(crownShade,vec2(.5)+world.xz*vec2(1.,-1.)/1024.).r;
        vec3 colour=(lawn*vec3(.39,.55,.31)+vec3(.207,.23,.093))*shade;
        colour*=mix(vec3(.58,.68,.78),vec3(1.09,1.06,.97),light)*(.62+.38*contact);
        gl_FragColor=vec4(colour,1.);
      }`,
  });
  const mesh = new T.Mesh(geo, mat);
  mesh.frustumCulled = false;
  const center = new T.Vector2(Infinity, Infinity);
  function follow({ x, z }) {
    if (Math.hypot(x - center.x, z - center.y) < 3) return;
    center.set(x, z);
    let count = 0;
    const origin = key(x, z);
    for (let k = -3; k <= 3; k++)
      for (let j = -3; j <= 3; j++) {
        const list = bins.get(origin + j + 256 * k);
        if (!list) continue;
        for (const i of list) {
          const a = 3 * ids[i],
            b = 3 * ids[i + 1],
            c = 3 * ids[i + 2];
          if ((p[a] - x) ** 2 + (p[a + 2] - z) ** 2 > 19 * 19) continue;
          let seed = (i + 1) * 19373;
          const random = () =>
            (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
          const area =
            Math.abs(
              (p[b] - p[a]) * (p[c + 2] - p[a + 2]) -
                (p[c] - p[a]) * (p[b + 2] - p[a + 2]),
            ) * 0.5;
          const total = Math.floor(area * 185 + random());
          for (let l = 0; l < total; l++) {
            const t = Math.sqrt(random()),
              u = t * random(),
              v = t - u,
              w = 1 - t;
            const px = w * p[a] + u * p[b] + v * p[c],
              pz = w * p[a + 2] + u * p[b + 2] + v * p[c + 2],
              size = random();
            if (
              (px - x) ** 2 + (pz - z) ** 2 > 15.1 * 15.1 ||
              count >= tufts.count
            )
              continue;
            const idx =
              ((Math.floor(pz) + 512) * 1024 + Math.floor(px) + 512) * 4;
            if (exclusion[idx] > 50 && exclusion[idx + 1] > 50) continue;
            tufts.setXYZW(
              count++,
              px,
              w * p[a + 1] + u * p[b + 1] + v * p[c + 1] - 0.006,
              pz,
              size,
            );
          }
        }
      }
    geo.instanceCount = count;
    tufts.clearUpdateRanges();
    tufts.addUpdateRange(0, count * 4);
    tufts.needsUpdate = true;
  }
  return { mesh, follow };
}
