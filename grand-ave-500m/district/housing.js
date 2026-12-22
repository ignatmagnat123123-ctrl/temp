import * as T from "three";

// Distinct material IDs in the shared facade mesh. Glass is drawn last.
export const PANE = 10,
  LINEN = 11,
  ROOM = 12,
  JOINERY = 13,
  COPPER = 14,
  CLAP = 15;
const STONE = 2,
  SHINGLE = 4;
const ivory = 0xefe8d8,
  iron = 0x353330,
  brass = 0xb89556;
export function isDwelling(p) {
  return (
    p.home ||
    ["house", "detached", "residential", "apartments"].includes(p.b.kind)
  );
}

// Locate the actual entrance bay and find the first existing sidewalk along
// its outward normal. Do not pave through a second building or a tree trunk.
export function approaches(profiles, roads, height, trees) {
  const paths = [],
    segments = [];
  for (const s of roads) {
    if (
      !["footway", "residential", "secondary", "tertiary", "service"].includes(
        s.kind,
      )
    )
      continue;
    for (let i = 1; i < s.points.length; i++)
      segments.push([
        s.points[i - 1],
        s.points[i],
        s.kind === "footway" ? 0 : s.width * 0.5,
      ]);
  }
  for (const p of profiles.values()) {
    for (const ring of p.b.rings)
      ring.forEach((v, i) =>
        segments.push([v, ring[(i + 1) % ring.length], -1]),
      );
  }
  for (const p of profiles.values()) {
    if (!isDwelling(p)) continue;
    const s = p.front;
    if (s.length < 1.6 || !s.exterior) continue;
    const bays = Math.max(
      1,
      Math.round((s.length - 0.4) / (p.home ? 3.15 : 2.86)),
    );
    const t = ((Math.floor((bays - 1) / 2) + 0.5) * s.length) / bays;
    const x = s.a[0] + s.u * t,
      z = s.a[1] + s.w * t;
    const point = (d) => [x - s.w * d, z + s.u * d];
    const above = (d) => height(...point(d)) - p.b.ground;
    p.site = {
      threshold: Math.min(
        0.48,
        Math.max(0.115, above(0) + 0.16, above(1.25) + 0.14),
      ),
      grade: above(1.94),
    };
    let reach = 18,
      sidewalk = false;
    for (const [a, b, width] of segments) {
      const vx = b[0] - a[0],
        vz = b[1] - a[1],
        projected = s.u * vx + s.w * vz;
      if (Math.abs(projected) < 0.0001) continue;
      const fraction = ((x - a[0]) * s.u + (z - a[1]) * s.w) / projected;
      if (fraction < 0 || fraction > 1) continue;
      const d =
        (a[1] + vz * fraction - z) * s.u - (a[0] + vx * fraction - x) * s.w;
      if (d < 0.12 || d >= reach) continue;
      reach = d;
      sidewalk = width === 0;
    }
    if (
      !sidewalk ||
      reach < 1.5 ||
      trees.some(([u, v]) => {
        const along = (v - z) * s.u - (u - x) * s.w;
        return (
          along > 0 &&
          along < reach &&
          Math.abs((u - x) * s.u + (v - z) * s.w) < 0.94
        );
      })
    )
      continue;
    paths.push({
      points: [point(0.68), point(reach)],
      width: p.home ? 1.14 : 1.55,
    });
  }
  return paths;
}

// Reflect the street once for the dominant nearby window plane. Adjacent
// coplanar panes share its image. The oblique near plane clips the room
// behind the glass, including when a camera approaches at a grazing angle.
export function streetReflection(glass) {
  const target = new T.WebGLRenderTarget(1, 1);
  const mirror = new T.PerspectiveCamera();
  const plane = new T.Plane(),
    clip = new T.Vector4(),
    q = new T.Vector4(),
    direction = new T.Vector3();
  const u = glass.uniforms;
  u.streetImage.value = target.texture;
  const projected = new T.Vector3();
  const distinct = (a, b) =>
    a.plane.normal.dot(b.plane.normal) < 0.996 ||
    Math.abs(a.plane.distanceToPoint(b.bounds.center)) > 0.68;
  return (scene, eye, renderer, tiles, frustum, sky) => {
    let chosen = null,
      best = 0,
      second = 0;
    eye.getWorldDirection(direction);
    for (const tile of tiles) {
      const windows = tile.mesh.geometry.userData.windows;
      if (
        !windows?.length ||
        tile.coarse.boundingSphere.distanceToPoint(eye.position) > 15
      )
        continue;
      for (const window of windows) {
        const p = window.bounds.center,
          d = eye.position.distanceTo(p);
        if (d >= 15 || !frustum.intersectsSphere(window.bounds)) continue;
        const facing = window.plane.distanceToPoint(eye.position);
        if (facing < 0.09) continue;
        const center = direction.dot(p) - direction.dot(eye.position);
        projected.copy(p).project(eye);
        const edge = Math.max(Math.abs(projected.x), Math.abs(projected.y));
        const weight =
          (((facing / d) *
            (0.38 + (0.62 * center) / d) *
            window.bounds.radius) /
            Math.max(1, d)) *
          (1 - T.MathUtils.smoothstep(edge, 0.72, 1.3));
        if (weight > best) {
          if (chosen && distinct(chosen, window)) second = best;
          best = weight;
          chosen = window;
        } else if (chosen && distinct(chosen, window))
          second = Math.max(second, weight);
      }
    }
    // Fade the live component where two competing elevations exchange priority.
    u.reflectionWeight.value = best
      ? T.MathUtils.smoothstep(1 - second / best, 0, 0.26)
      : 0;
    u.streetPlane.value.set(0, 0, 0, 0);
    if (!chosen) return;
    plane.copy(chosen.plane);
    const n = plane.normal;
    u.streetPlane.value.set(n.x, n.y, n.z, plane.constant);
    mirror.position
      .copy(eye.position)
      .addScaledVector(n, -2 * plane.distanceToPoint(eye.position));
    mirror.up.set(0, 1, 0).applyQuaternion(eye.quaternion).reflect(n);
    mirror.lookAt(direction.reflect(n).add(mirror.position));
    mirror.updateMatrixWorld();
    mirror.projectionMatrix.copy(eye.projectionMatrix);
    u.streetProjection.value.multiplyMatrices(
      mirror.projectionMatrix,
      mirror.matrixWorldInverse,
    );
    // The front door glazing can sit 51 mm ahead of the brick sash.
    plane.constant -= 0.086;
    plane.applyMatrix4(mirror.matrixWorldInverse);
    clip.set(n.x, n.y, n.z, plane.constant);
    const m = mirror.projectionMatrix.elements;
    q.set(
      Math.sign(clip.x) / m[0],
      Math.sign(clip.y) / m[5],
      -1,
      (1 + m[10]) / m[14],
    );
    clip.multiplyScalar(2 / clip.dot(q));
    m[2] = clip.x;
    m[6] = clip.y;
    m[10] = clip.z + 1;
    m[14] = clip.w;
    mirror.projectionMatrixInverse.copy(mirror.projectionMatrix).invert();
    const size = u.screenSize.value;
    const width = Math.min(768, Math.round(size.x * 0.56));
    target.setSize(width, Math.round(width / eye.aspect));
    const old = renderer.getRenderTarget();
    try {
      sky.position.copy(mirror.position);
      glass.visible = false;
      // The main view's depth buffer is invalid in the reflection.
      u.projectionInfo.value.z = -eye.near;
      renderer.setRenderTarget(target);
      renderer.render(scene, mirror);
    } finally {
      renderer.setRenderTarget(old);
      u.projectionInfo.value.z = eye.near;
      glass.visible = true;
      sky.position.copy(eye.position);
    }
  };
}

export function glazing(material) {
  return new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    forceSinglePass: true,
    uniforms: {
      ...material.uniforms,
      streetImage: { value: null },
      reflectionWeight: { value: 0 },
      streetPlane: { value: new T.Vector4() },
      streetProjection: { value: new T.Matrix4() },
    },
    vertexShader: `
    attribute vec4 info;
    varying vec3 world,N;
    varying vec2 uv0;
    void main(){
      world=position;N=normal;uv0=info.xy;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    }`,
    fragmentShader: `
    uniform sampler2D env,grain,streetImage;
    uniform vec4 streetPlane;
    uniform float reflectionWeight;
    uniform mat4 streetProjection;
    uniform vec3 eye;
    varying vec3 world,N;
    varying vec2 uv0;
    void main(){
      vec3 view=isOrthographic?eye:normalize(cameraPosition-world);
      vec3 n=normalize(N);
      vec2 uv=uv0-.5;
      float edge=.5-max(abs(uv.x),abs(uv.y));
      vec2 tangentUV=vec2(dot(world,vec3(n.z,0.,-n.x)),world.y);
      float dirt=texture2D(grain,tangentUV*.89).r;
      vec2 distortion=uv*(.009-.021*exp(-abs(edge)*26.))+.0012*(dirt-.5);
      n=normalize(n+vec3(n.z*distortion.x,distortion.y,-n.x*distortion.x));
      vec3 ray=reflect(-view,n);
      vec2 lookup=vec2(.735+atan(ray.z,ray.x)*.15915494,.51+asin(clamp(ray.y,-.99,.99))*.31831);
      vec3 hdr=mix(texture2D(env,lookup).rgb,texture2D(env,lookup+vec2(.0009,.00025)).rgb,.13);
      vec3 sky=pow(hdr/(.52+hdr),vec3(.49))*vec3(.92,1.,1.07);
      float fresnel=pow(1.-clamp(abs(dot(view,n)),0.,1.),4.);
      float a=clamp(.36+.51*fresnel+.088*dirt+.06*exp(-abs(edge)*24.),.0,.95);
      if(!isOrthographic){
        float dist=distance(cameraPosition,world);
        // Keep unresolved distant glazing subdued. No unrelated street
        // panorama in nearby residential windows.
        vec3 ambient=mix(vec3(.16,.211,.179),vec3(.69,.768,.833),smoothstep(.0,.48,ray.y));
        sky=mix(ambient,sky,smoothstep(12.,32.,dist));
        float alignment=dot(streetPlane.xyz,normalize(N));
        if(alignment>.996){
          float offset=abs(dot(streetPlane,vec4(world,1.)));
          vec4 p=streetProjection*vec4(world,1.);
          vec2 st=p.xy/p.w*.5+.5+distortion*.42;
          vec3 street=texture2D(streetImage,clamp(st,.002,.998)).rgb;
          float amount=reflectionWeight*(1.-smoothstep(.06,.68,offset))*(1.-smoothstep(10.,15.,dist));
          sky=mix(sky,street*vec3(.89,.961,1.)+.021,amount);
          a=mix(a,.36+.49*fresnel+.073*dirt,amount);
        }
      }
      gl_FragColor=vec4(sky,a);
    }`,
  });
}

// A shallow window box occupies the space behind each real opening. Its
// surfaces, curtains and sill are independently occluded by the outer sash.
export function room(
  { panel, quad, at, box },
  l,
  r,
  h,
  k,
  depth,
  style,
  casing,
  main,
) {
  const w = r - l,
    H = k - h,
    z = -depth,
    mid = (l + r) / 2;
  const back = z - 0.61;
  const wall = [0x615142, 0x443c32, 0x6a6661, 0x3a4346, 0x53463a, 0x384343][
    style % 6
  ];
  const rect = (a, y, b, top, f, c, m) =>
    quad(
      at(a, y, f, 0, 0),
      at(b, y, f, 1, 0),
      at(b, top, f, 1, 1),
      at(a, top, f, 0, 1),
      c,
      m,
    );
  rect(l, h, r, k, back, wall, ROOM);
  for (const x of [l, r])
    quad(
      at(x, h, back),
      at(x, h, z),
      at(x, k, z),
      at(x, k, back),
      0x554539,
      0,
      0.62,
    );
  for (const y of [k, h])
    quad(
      at(l, y, back),
      at(r, y, back),
      at(r, y, z),
      at(l, y, z),
      0x665a4d,
      0,
      0.63,
    );
  const blind = style % 5 === 1 || style % 7 === 0;
  if (blind) {
    const lower = k - H * (0.25 + 0.13 * (style % 6));
    rect(l, lower, r, k, z - 0.134, 0xd3c6b0, LINEN);
    box(l, lower - 0.026, r, lower + 0.009, z - 0.105, z - 0.155, 0x89806d);
  } else {
    const curtain = [0xd4c4ae, 0xaab3b0, 0x937760, 0xb7ad9a, 0xd1c4af][
      style % 5
    ];
    for (const sign of [-1, 1]) {
      const x = sign < 0 ? l : r;
      const edge = x - sign * w * (0.14 + 0.031 * (style % 8));
      const tuck = sign * w * 0.052;
      quad(
        at(x, h, z - 0.17, 0, 0),
        at(edge, h, z - 0.243, 1, 0),
        at(edge + tuck, k, z - 0.146, 1, 1),
        at(x, k, z - 0.17, 0, 1),
        curtain,
        LINEN,
      );
    }
    if (main && style % 3 !== 0) {
      const x = mid + w * (style % 2 ? 0.103 : -0.113);
      const y = h + H * 0.29;
      box(x - 0.018, h, x + 0.018, y, z - 0.32, z - 0.346, brass, COPPER);
      box(x - 0.109, h, x + 0.109, h + 0.027, z - 0.24, z - 0.398, iron);
      quad(
        at(x - 0.166, y - 0.02, z - 0.305, 0, 0),
        at(x + 0.166, y - 0.02, z - 0.305, 1, 0),
        at(x + 0.095, y + 0.182, z - 0.305, 1, 1),
        at(x - 0.095, y + 0.182, z - 0.305, 0, 1),
        style % 4 === 0 ? 0xffcd83 : 0xbcae9b,
        ROOM,
      );
    }
  }
  rect(l, h, r, k, z, 0xffffff, PANE);
  // Rebate, rubber gasket, meeting rail and projecting drip edge.
  const rail = h + H * (style % 3 === 0 ? 0.62 : 0.5);
  for (const x of [l + 0.039, r - 0.039])
    box(x - 0.022, h, x + 0.022, k, z + 0.039, z - 0.008, 0x322d27);
  for (const y of [h + 0.052, k - 0.052, rail])
    box(l, y - 0.019, r, y + 0.019, z + 0.041, z - 0.01, 0x423e37);
  box(l, rail - 0.024, r, rail + 0.029, z + 0.069, z + 0.04, casing);
  box(l - 0.115, h - 0.118, r + 0.115, h + 0.005, 0.128, z, 0xb6a793, STONE);
  box(
    l - 0.144,
    h - 0.039,
    r + 0.144,
    h + 0.019,
    0.166,
    0.062,
    casing,
    JOINERY,
  );
  if (style % 3 === 1) {
    for (const x of [mid - w * 0.165, mid + w * 0.165])
      box(x - 0.013, rail, x + 0.013, k, z + 0.027, z - 0.006, casing);
  } else if (w > 1.28)
    box(mid - 0.024, h, mid + 0.024, k, z + 0.047, z - 0.004, casing);
  if (main) {
    box(
      l - 0.138,
      k + 0.104,
      r + 0.138,
      k + 0.161,
      0.117,
      0.034,
      casing,
      JOINERY,
    );
    box(l - 0.088, h - 0.188, r + 0.088, h - 0.11, 0.058, 0.001, casing);
  }
}

export function porch(
  { box, at, quad, panel },
  p,
  l,
  r,
  h,
  k,
  bottom,
  L,
  faceHeight,
  casing,
) {
  const mid = (l + r) / 2;
  const { seed, home } = p;
  const wide = home && seed % 3 === 2 && Math.min(mid, L - mid) > 2.4;
  const gable = home && !wide && faceHeight > 3.64 && seed % 3 !== 1;
  const half = Math.min(
    mid - 0.015,
    L - mid - 0.015,
    wide ? Math.min(3.49, L * 0.425) : Math.max(1.11, (r - l) * 0.5 + 0.47),
  );
  const deck = wide ? 1.72 : home ? 1.32 : 1.04;
  const roof = Math.min(k + 0.28, faceHeight - 0.21);
  const wood = home ? casing : 0x534a41;
  const trim = home ? ivory : 0x9b8669;
  const stone = seed % 2 === 0 ? 0x9a8b7c : 0x8c8275;
  const cap = seed % 3 === 0 ? 0x424848 : 0x514339;
  const ground = p.site?.grade ?? -0.12;
  const steps = T.MathUtils.clamp(Math.round((h - ground) / 0.163), 1, 6);
  const rise = Math.max(0.083, (h - ground) / steps);
  const foundation = Math.min(bottom, ground - 0.21);
  box(mid - half, foundation, mid + half, h - 0.065, deck, -0.08, stone, STONE);
  box(
    mid - half - 0.026,
    h - 0.065,
    mid + half + 0.026,
    h + 0.009,
    deck + 0.038,
    -0.18,
    home ? 0x978673 : 0xc2b7a3,
    home ? JOINERY : STONE,
  );
  for (let i = 1; i < steps; i++) {
    const y = h - i * rise,
      d = deck + i * 0.286;
    box(l - 0.26, foundation, r + 0.26, y, d, d - 0.29, stone, STONE);
    box(
      l - 0.282,
      y - 0.044,
      r + 0.282,
      y + 0.007,
      d + 0.034,
      d - 0.276,
      0xc0b29f,
      STONE,
    );
  }
  // Soffit, fascia and a standing seam or a pitched pediment.
  box(
    mid - half - 0.077,
    roof - 0.164,
    mid + half + 0.077,
    roof,
    deck + 0.105,
    -0.027,
    wood,
    JOINERY,
  );
  box(
    mid - half - 0.108,
    roof - 0.032,
    mid + half + 0.108,
    roof + 0.047,
    deck + 0.135,
    -0.056,
    trim,
  );
  if (gable) {
    const peak = Math.min(faceHeight - 0.05, roof + 0.646);
    const d = deck + 0.081;
    quad(
      at(mid - half, roof, d),
      at(mid + half, roof, d),
      at(mid + 0.009, peak, d),
      at(mid - 0.009, peak, d),
      wood,
      CLAP,
    );
    for (const sign of [-1, 1]) {
      const x = mid + sign * (half + 0.169);
      quad(
        at(x, roof - 0.021, d + 0.119),
        at(mid, peak, d + 0.119),
        at(mid, peak, -0.03),
        at(x, roof - 0.021, -0.03),
        cap,
        SHINGLE,
      );
      quad(
        at(x, roof - 0.108, d + 0.12),
        at(mid, peak - 0.083, d + 0.12),
        at(mid, peak, d + 0.12),
        at(x, roof - 0.021, d + 0.12),
        trim,
      );
    }
    for (let i = 0; i < 4; i++)
      box(
        mid - 0.129,
        roof + 0.17 + i * 0.041,
        mid + 0.129,
        roof + 0.196 + i * 0.041,
        d + 0.026,
        d,
        cap,
      );
  } else {
    const nose = deck + 0.188;
    const slope = home ? 0.332 : 0.08;
    quad(
      at(mid - half - 0.13, roof + 0.05, nose),
      at(mid + half + 0.13, roof + 0.05, nose),
      at(mid + half + 0.13, roof + slope, 0),
      at(mid - half - 0.13, roof + slope, 0),
      cap,
      SHINGLE,
    );
    box(
      mid - half - 0.135,
      roof + 0.025,
      mid + half + 0.135,
      roof + 0.084,
      nose,
      0.003,
      cap,
    );
    for (const x of [mid - half - 0.125, mid + half + 0.125])
      quad(
        at(x, roof + 0.035, 0),
        at(x, roof + 0.035, nose),
        at(x, roof + 0.05, nose),
        at(x, roof + slope, 0),
        wood,
      );
  }
  function post(x) {
    const d = deck - 0.15;
    box(x - 0.138, h, x + 0.138, h + 0.46, d + 0.14, d - 0.14, stone, STONE);
    box(
      x - 0.08,
      h + 0.418,
      x + 0.08,
      roof - 0.09,
      d + 0.08,
      d - 0.08,
      wood,
      JOINERY,
    );
    for (const y of [h + 0.41, h + 0.496, roof - 0.294, roof - 0.227]) {
      const size = y < h + 0.5 ? 0.156 : 0.123;
      box(x - size, y, x + size, y + 0.066, d + size, d - size, trim);
    }
  }
  for (const sign of [-1, 1]) {
    const x = mid + (half - 0.145) * sign,
      d = deck - 0.15;
    if (home) {
      post(x);
      for (const y of [h + 0.195, h + 0.896])
        box(x - 0.045, y, x + 0.045, y + 0.067, d, -0.01, wood, JOINERY);
      for (let j = 0.136; j < d - 0.1; j += 0.129)
        box(
          x - 0.022,
          h + 0.23,
          x + 0.022,
          h + 0.9,
          j + 0.021,
          j - 0.021,
          trim,
        );
      if (wide) {
        const edge = mid + sign * ((r - l) * 0.5 + 0.26);
        post(edge);
        const a = Math.min(edge, x),
          b = Math.max(edge, x);
        for (const y of [h + 0.172, h + 0.875])
          box(a, y, b, y + 0.072, d + 0.051, d - 0.051, wood, JOINERY);
        for (let v = a + 0.147; v < b - 0.1; v += 0.137)
          box(
            v - 0.019,
            h + 0.218,
            v + 0.019,
            h + 0.895,
            d + 0.019,
            d - 0.019,
            trim,
          );
      }
    }
    if (!home || sign > 0) {
      const lantern = mid + sign * ((r - l) * 0.5 + 0.273);
      box(lantern - 0.083, 1.52, lantern + 0.083, 1.98, 0.088, 0, iron);
      box(
        lantern - 0.069,
        1.582,
        lantern + 0.069,
        1.914,
        0.207,
        0.08,
        0xffdd9b,
        ROOM,
      );
      for (const x of [lantern - 0.074, lantern + 0.074])
        box(x - 0.009, 1.581, x + 0.009, 1.92, 0.221, 0.067, iron);
      for (const y of [1.543, 1.907])
        box(lantern - 0.11, y, lantern + 0.11, y + 0.048, 0.244, 0.045, iron);
    }
  }
  if (home && seed % 5 !== 0) {
    box(mid - 0.426, h + 0.009, mid + 0.426, h + 0.025, 0.59, 0.082, iron);
    box(
      mid - 0.402,
      h + 0.025,
      mid + 0.402,
      h + 0.031,
      0.566,
      0.106,
      0x846141,
      JOINERY,
    );
  }
  // Lockset, letter slot, strike plate, reveals and door sill.
  box(l - 0.068, h, r + 0.068, h + 0.049, 0.032, -0.21, 0xad977a, COPPER);
  box(r - 0.183, h + 0.788, r - 0.077, h + 1.062, -0.079, -0.162, iron);
  box(r - 0.18, h + 0.904, r - 0.11, h + 0.984, -0.031, -0.088, brass, COPPER);
  box(r - 0.25, h + 0.926, r - 0.119, h + 0.965, -0.01, -0.046, brass, COPPER);
  if (home) {
    box(
      mid - 0.135,
      h + 0.718,
      mid + 0.135,
      h + 0.787,
      -0.121,
      -0.173,
      brass,
      COPPER,
    );
    panel(mid - 0.106, h + 0.742, mid + 0.106, h + 0.768, -0.116, iron);
  } else {
    box(l - 0.32, 1.04, l - 0.141, 1.398, 0.088, 0, iron);
    for (let j = 0; j < 4; j++)
      panel(
        l - 0.295,
        1.079 + j * 0.071,
        l - 0.169,
        1.11 + j * 0.071,
        0.091,
        0xc1b4a1,
      );
  }
}
