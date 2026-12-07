import * as THREE from 'three';
import { MercatorCoordinate } from 'maplibre-gl';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { kenney, kenneyCar, shadow, BY_SHAPE, KENNEY } from './kenney';

/**
 * A 3D car on the street map (D453), drawn with three.js inside MapLibre as a custom layer, the way
 * MapLibre's own documentation shows (its `defaultProjectionData.mainMatrix` takes 0–1 map units). The car is built here from simple shapes: a crossover's side
 * profile pulled out to its width, tinted glass, four wheels, a light bar at each end. No maker's
 * model or badge: each person's car in their own colour. Real size (4.75 m long), drawn larger so
 * it reads at street level.
 *
 *   const car = carLayer();      map.addLayer(car.layer)
 *   car.set({ lngLat, angle, color, visible })   angle: degrees clockwise from north
 */

const LENGTH = 4.75, WIDTH = 1.92, HEIGHT = 1.62;
// Drawn larger than life by the zoom (D454), so it stays about CAR_PX long on screen at any zoom.
const CAR_PX = 70;
// Closer in than zoom 18.3 it shrinks to its real size by 19.2, to fit a parking space by the parked cars (D465).
const showAt = (zoom, lat) => {
  const big = Math.max(1, ((40075016.686 * Math.cos((lat * Math.PI) / 180)) / (512 * 2 ** zoom)) * CAR_PX / LENGTH); // no cap: pulled back for a highway, it still reads (D456)
  const real = Math.max(0, Math.min(1, (zoom - 18.3) / 0.9));
  return big + (1 - big) * real;
};
const WHEEL_R = 0.38;

/** A built car's holder: its shadow, its wheels (roll about z, front ones steer about y; the nose is -x inside). */
function done(holder, wheels) {
  holder.add(shadow(LENGTH, WIDTH));
  for (const w of wheels) w.rotation.order = 'YXZ';
  Object.assign(holder.userData, { wheels, front: wheels.filter((w) => w.position.x < 0), roll: 'z', rollSign: -1 });
}

/**
 * The car for a shape and colour (D470): the Model Y for the electric crossover; Kenney's car for
 * the rest once loaded; the car built here meanwhile.
 */
function carFor(shape, color, kit) {
  if (shape === 'ev_crossover') return buildModelY(color);
  const name = KENNEY.includes(shape) ? shape : BY_SHAPE[shape] ?? 'suv';
  return (kit && kenneyCar(name, `#${color.getHexString()}`)) ?? build(color);
}

function build(color) {
  const car = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial({ color, metalness: 0.2, roughness: 0.38 }); // little metal: there's nothing to reflect
  const glass = new THREE.MeshStandardMaterial({ color: 0x0b0f17, metalness: 0.2, roughness: 0.08, transparent: true, opacity: 0.92 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.9 });
  const rim = new THREE.MeshStandardMaterial({ color: 0x9aa0a8, metalness: 0.8, roughness: 0.3 });

  // The body: a crossover's side profile (nose toward -x), pulled out to the car's width.
  const half = LENGTH / 2;
  const side = new THREE.Shape();
  side.moveTo(-half, 0.32);
  side.lineTo(-half, 0.72);
  side.quadraticCurveTo(-half + 0.05, 0.86, -half + 0.45, 0.9); // the nose
  side.lineTo(-0.95, 1.0); // bonnet
  side.quadraticCurveTo(-0.55, 1.5, 0.05, HEIGHT); // windscreen to roof
  side.lineTo(1.25, HEIGHT - 0.04);
  side.quadraticCurveTo(half - 0.05, 1.42, half, 0.98); // rear window to the tail
  side.lineTo(half, 0.32);
  side.lineTo(-half, 0.32);
  const body = new THREE.Mesh(new THREE.ExtrudeGeometry(side, { depth: WIDTH, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.06, bevelSegments: 3, curveSegments: 10 }), paint);
  body.position.z = -WIDTH / 2;
  car.add(body);

  // The glasshouse: a slightly narrower band along the cabin.
  const cabin = new THREE.Shape();
  cabin.moveTo(-0.9, 1.04);
  cabin.quadraticCurveTo(-0.52, 1.46, 0.06, HEIGHT - 0.04);
  cabin.lineTo(1.22, HEIGHT - 0.08);
  cabin.quadraticCurveTo(half - 0.18, 1.4, half - 0.12, 1.06);
  cabin.lineTo(-0.9, 1.04);
  const windows = new THREE.Mesh(new THREE.ExtrudeGeometry(cabin, { depth: WIDTH + 0.02, bevelEnabled: false }), glass);
  windows.position.z = -(WIDTH + 0.02) / 2;
  car.add(windows);
  // A glass roof, as many electric crossovers have.
  const roof = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.03, WIDTH - 0.3), glass);
  roof.position.set(0.62, HEIGHT + 0.02, 0);
  car.add(roof);

  // Wheels on their axles (they turn as the car drives, D454): tyre, rim, and five spokes so the turning shows.
  const wheels = [];
  for (const [x, z] of [[-1.45, 0.84], [-1.45, -0.84], [1.45, 0.84], [1.45, -0.84]]) {
    const wheel = new THREE.Group();
    wheel.position.set(x, WHEEL_R, z);
    const tyre = new THREE.Mesh(new THREE.CylinderGeometry(WHEEL_R, WHEEL_R, 0.26, 24), rubber);
    tyre.rotation.x = Math.PI / 2;
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.27, 18), rim);
    hub.rotation.x = Math.PI / 2;
    wheel.add(tyre, hub);
    const face = z > 0 ? 0.14 : -0.14;
    for (let k = 0; k < 5; k++) {
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.055, 0.02), rubber);
      spoke.position.z = face;
      spoke.rotation.z = (k * Math.PI * 2) / 5;
      wheel.add(spoke);
    }
    car.add(wheel);
    wheels.push(wheel);
  }

  // A light bar across the front, and one across the back.
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, WIDTH - 0.2), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xeaf4ff, emissiveIntensity: 1.6 }));
  head.position.set(-half - 0.03, 0.82, 0);
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.06, WIDTH - 0.1), new THREE.MeshStandardMaterial({ color: 0xff2a2a, emissive: 0xff1010, emissiveIntensity: 1.4 }));
  tail.position.set(half + 0.03, 0.98, 0);
  car.add(head, tail);

  // Nose toward north (-z in the layer's space).
  car.rotation.y = -Math.PI / 2;
  const holder = new THREE.Group();
  holder.add(car);
  done(holder, wheels);
  return holder;
}

/**
 * An electric crossover in the shape of a Model Y (D463), built in code (no maker's
 * model or badge): its real size (4.79 × 1.92 × 1.62 m, 2.89 m wheelbase), a low nose and long hood,
 * the all-glass roof sweeping in one line from the windscreen down the fastback to a short tail lip,
 * the body narrowing toward nose and tail and drawing in toward the roof (tumblehome), light bars
 * across both ends, black arches and sills, 19-inch aero wheels, and a clear-coated metallic paint
 * that picks up the scene's studio light. Nose toward -x like the other car.
 */
function shape2(points) {
  const sh = new THREE.Shape();
  sh.moveTo(...points[0]);
  for (const p of points.slice(1)) (p.length === 4 ? sh.quadraticCurveTo(...p) : sh.lineTo(...p));
  return sh;
}
/** Extrude a side profile across the width, then round it: narrower toward the ends and the top. */
function hull(profile, width, { bevel = 0.05, ends = 0.16, top = 0, topFrom = 1 } = {}) {
  const geo = new THREE.ExtrudeGeometry(profile, { depth: width, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 4, curveSegments: 24, steps: 1 });
  geo.translate(0, 0, -width / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = Math.abs(pos.getX(i)), y = pos.getY(i);
    let t = 1;
    if (x > 1.5) t -= ends * ((x - 1.5) / 0.95) ** 2;
    if (y > topFrom) t -= top * ((y - topFrom) / 0.65);
    pos.setZ(i, pos.getZ(i) * t);
  }
  geo.computeVertexNormals();
  return geo;
}
function buildModelY(color) {
  const car = new THREE.Group();
  // The map's lights are bright for the other cars' flat colours; a darker base keeps this grey from reading as silver.
  const paint = new THREE.MeshPhysicalMaterial({ color: color.clone().multiplyScalar(0.75), metalness: 0.4, roughness: 0.38, clearcoat: 0.8, clearcoatRoughness: 0.1 });
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x06080b, metalness: 0.2, roughness: 0.12, clearcoat: 1 });
  const black = new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.75 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0x2d3136, metalness: 0.7, roughness: 0.35 });
  const capMat = new THREE.MeshStandardMaterial({ color: 0x8a9097, metalness: 0.8, roughness: 0.3 });

  // The body to the beltline: bumper, a low nose, the hood rising to the windscreen, the deck to a lip.
  const body = shape2([
    [-2.25, 0.34], [-2.42, 0.45], [-2.45, 0.66], [-2.43, 0.86, -2.1, 0.9], [-1.5, 0.98, -0.98, 1.02],
    [1.3, 1.04], [2.0, 1.06, 2.3, 1.12], [2.42, 1.0], [2.44, 0.62], [2.42, 0.4, 2.25, 0.34], [-2.25, 0.34],
  ]);
  car.add(new THREE.Mesh(hull(body, 1.82), paint));
  // The glasshouse: windscreen, the glass roof's crown, the fastback down to a body-colour hatch.
  const roof = shape2([
    [-0.98, 1.0], [-0.4, 1.4, 0.1, 1.6], [0.65, 1.68, 1.15, 1.58], [1.8, 1.38, 2.2, 1.1], [1.3, 1.0], [-0.98, 1.0],
  ]);
  car.add(new THREE.Mesh(hull(roof, 1.66, { bevel: 0.05, ends: 0.1, top: 0.3, topFrom: 0.97 }), glass));
  // A lip on the tail.
  const lip = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.03, 1.5), paint);
  lip.position.set(2.3, 1.14, 0);
  car.add(lip);

  // Light bars across the front and the back; a black intake low in the nose.
  const front = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 1.55), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xeef6ff, emissiveIntensity: 2 }));
  front.position.set(-2.44, 0.84, 0);
  const rear = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.05, 1.62), new THREE.MeshStandardMaterial({ color: 0xff2a2a, emissive: 0xff1010, emissiveIntensity: 1.6 }));
  rear.position.set(2.49, 1.0, 0);
  const intake = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.12, 1.1), black);
  intake.position.set(-2.47, 0.52, 0);
  car.add(front, rear, intake);

  // Black sills, and an arch over each wheel.
  const sill = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.12, 1.96), black);
  sill.position.set(0, 0.4, 0);
  car.add(sill);
  const wheels = [];
  for (const [x, z] of [[-1.445, 0.84], [-1.445, -0.84], [1.445, 0.84], [1.445, -0.84]]) {
    const arch = new THREE.Mesh(new THREE.TorusGeometry(0.43, 0.045, 8, 28, Math.PI), black);
    arch.position.set(x, 0.36, z > 0 ? 0.93 : -0.93);
    car.add(arch);
    // 19-inch aero wheels: tyre, a dark rim, five flat spokes and a cap, so the turning shows.
    const wheel = new THREE.Group();
    wheel.position.set(x, 0.36, z);
    const tyre = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.25, 28), black);
    tyre.rotation.x = Math.PI / 2;
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.27, 0.26, 28), rimMat);
    rim.rotation.x = Math.PI / 2;
    wheel.add(tyre, rim);
    const face = z > 0 ? 0.135 : -0.135;
    for (let k = 0; k < 5; k++) {
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.08, 0.015).translate(0.13, 0, 0), capMat);
      spoke.position.z = face;
      spoke.rotation.z = (k * Math.PI * 2) / 5;
      wheel.add(spoke);
    }
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.27, 16), capMat);
    cap.rotation.x = Math.PI / 2;
    wheel.add(cap);
    car.add(wheel);
    wheels.push(wheel);
  }
  // Mirrors at the foot of the windscreen.
  for (const z of [1.0, -1.0]) {
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.16), paint);
    mirror.position.set(-0.86, 1.1, z);
    car.add(mirror);
  }

  car.rotation.y = -Math.PI / 2;
  const holder = new THREE.Group();
  holder.add(car);
  done(holder, wheels);
  return holder;
}

/**
 * A plane in the car's style (D456): the person's colour all over in the same paint, a dark line
 * of windows and a windscreen like the car's glass, rounded and short so it reads as a toy beside
 * the car rather than an airliner photo. Nose toward -x like the car.
 */
const PLANE_LEN = 30;
function buildPlane(color) {
  const plane = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial({ color, metalness: 0.2, roughness: 0.38 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x0b0f17, metalness: 0.2, roughness: 0.1 });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(2.4, 20, 8, 20), paint);
  body.rotation.z = Math.PI / 2;
  const windscreen = new THREE.Mesh(new THREE.SphereGeometry(2.42, 20, 12, Math.PI * 0.62, Math.PI * 0.76, Math.PI * 0.18, Math.PI * 0.26), glass);
  windscreen.position.x = -11.2;
  windscreen.rotation.y = -Math.PI / 2;
  const windows = new THREE.Mesh(new THREE.CylinderGeometry(2.43, 2.43, 15, 20, 1, true, Math.PI * 0.38, Math.PI * 0.24), glass);
  windows.rotation.z = Math.PI / 2;
  windows.scale.set(1, 1, 1);
  // Wings, swept and thick enough to read from above; a tail fin and its little wings.
  const wing = new THREE.Shape();
  wing.moveTo(-2.5, 0); wing.lineTo(3.5, 13); wing.lineTo(6.5, 13); wing.lineTo(5.5, 0); wing.lineTo(-2.5, 0);
  const wingGeo = new THREE.ExtrudeGeometry(wing, { depth: 0.7, bevelEnabled: true, bevelThickness: 0.25, bevelSize: 0.25, bevelSegments: 2 });
  const right = new THREE.Mesh(wingGeo, paint); right.rotation.x = -Math.PI / 2; right.position.set(0, -0.9, 0);
  const left = new THREE.Mesh(wingGeo, paint); left.rotation.x = Math.PI / 2; left.position.set(0, -0.2, 0);
  const fin = new THREE.Shape();
  fin.moveTo(0, 0); fin.lineTo(3.5, 6); fin.lineTo(6, 6); fin.lineTo(5.6, 0); fin.lineTo(0, 0);
  const tail = new THREE.Mesh(new THREE.ExtrudeGeometry(fin, { depth: 0.5, bevelEnabled: true, bevelThickness: 0.15, bevelSize: 0.15, bevelSegments: 2 }), paint);
  tail.position.set(8.5, 1.6, -0.25);
  const stab = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.5, 9), paint);
  stab.position.set(11.5, 0.8, 0);
  const lights = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 1.2 });
  for (const z of [13.2, -13.2]) { const tip = new THREE.Mesh(new THREE.SphereGeometry(0.45, 10, 8), lights); tip.position.set(5.5, -0.5, z); plane.add(tip); }
  plane.add(body, windscreen, windows, right, left, tail, stab);
  plane.position.y = 2.4;
  plane.rotation.y = -Math.PI / 2;
  // Its nose lifts on the take-off roll and the climb, dips on the descent (D462).
  const tilt = new THREE.Group();
  tilt.add(plane);
  const holder = new THREE.Group();
  holder.add(tilt);
  holder.userData.wheels = [];
  holder.userData.tilt = tilt;
  return holder;
}

/** A three.js scene drawn into the map's own canvas, lit like a bright day. */
function stage(map, gl) {
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x50505c, 2.4));
  const sun = new THREE.DirectionalLight(0xffffff, 2.2);
  sun.position.set(-30, 80, -40);
  scene.add(sun);
  const renderer = new THREE.WebGLRenderer({ canvas: map.getCanvas(), context: gl, antialias: true });
  renderer.autoClear = false;
  // A soft studio room for the paint and glass to reflect (D463).
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.3; // on top of the lights above, a little goes a long way
  return { scene, renderer };
}

/**
 * Cars parked around a home (D465), at their real size in their spaces, drawn only close in
 * (they'd be specks further out).
 *   const parked = parkedLayer();   map.addLayer(parked.layer);   parked.set([{ lngLat, angle, color, shape }])
 */
export function parkedLayer(id = 'cf-parked-3d') {
  let renderer, scene, camera, map, group = null, origin = null, cars = [], dirty = false;
  const layer = {
    id,
    type: 'custom',
    renderingMode: '3d',
    onAdd(m, gl) {
      map = m;
      camera = new THREE.Camera();
      ({ scene, renderer } = stage(map, gl));
    },
    render(gl, args) {
      if (!cars.length || map.getZoom() < 16) return;
      const kit = kenney(() => { dirty = true; map.triggerRepaint(); });
      if (dirty) {
        if (group) scene.remove(group);
        group = new THREE.Group();
        origin = cars[0].lngLat;
        // Each car where the map itself puts its spot (D475), in metres at the origin: by hand
        // (111,320 m a degree) it drifted from its space a few metres for every few km from the
        // origin, the map's earth being a little smaller, so a store's cars sat off their spaces.
        const o = MercatorCoordinate.fromLngLat(origin, 0), unit = o.meterInMercatorCoordinateUnits();
        for (const car of cars) {
          const model = carFor(car.shape, new THREE.Color(car.color), kit);
          const c = MercatorCoordinate.fromLngLat(car.lngLat, 0);
          model.position.set((c.x - o.x) / unit, 0, (c.y - o.y) / unit);
          model.rotation.y = (-car.angle * Math.PI) / 180;
          group.add(model);
        }
        scene.add(group);
        dirty = false;
      }
      const at = MercatorCoordinate.fromLngLat(origin, 0);
      const s = at.meterInMercatorCoordinateUnits();
      const place = new THREE.Matrix4().makeTranslation(at.x, at.y, at.z).scale(new THREE.Vector3(s, -s, s)).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2));
      camera.projectionMatrix = new THREE.Matrix4().fromArray(args.defaultProjectionData.mainMatrix).multiply(place);
      renderer.resetState();
      renderer.render(scene, camera);
    },
    onRemove() {
      renderer?.dispose();
    },
  };
  return {
    layer,
    set(next) {
      if (JSON.stringify(next) === JSON.stringify(cars)) return;
      cars = next;
      dirty = true;
      map?.triggerRepaint();
    },
  };
}

export function carLayer(id = 'cf-car-3d') {
  const state = { lngLat: null, angle: 0, color: '#0a84ff', visible: false, built: null, spin: 0, show: 3, kind: 'car', alt: 0, shape: 'suv' };
  let renderer, scene, camera, map, holder;

  const layer = {
    id,
    type: 'custom',
    renderingMode: '3d',
    onAdd(m, gl) {
      map = m;
      camera = new THREE.Camera();
      ({ scene, renderer } = stage(map, gl));
    },
    render(gl, args) {
      if (!state.visible || !state.lngLat) return;
      const kit = kenney(() => { state.built = null; map.triggerRepaint(); });
      const want = `${state.kind}|${state.color}|${state.shape}|${Boolean(kit)}`;
      if (state.built !== want) {
        if (holder) scene.remove(holder);
        const c = new THREE.Color(state.color);
        holder = state.kind === 'plane' ? buildPlane(c) : carFor(state.shape, c, kit);
        scene.add(holder);
        state.built = want;
      }
      holder.rotation.y = (-state.angle * Math.PI) / 180;
      // Wheels roll by the ground covered; the front two turn with the road (D470).
      const { roll = 'z', rollSign = -1, front = [] } = holder.userData;
      for (const w of holder.userData.wheels) w.rotation[roll] = rollSign * state.spin;
      for (const w of front) w.rotation.y = state.steer ?? 0;
      if (holder.userData.tilt) holder.userData.tilt.rotation.x = ((state.nose ?? 0) * Math.PI) / 180;
      // Metres one screen pixel covers here: the car keeps ~70 px; the plane ~78 px (D456), and
      // climbs to ~60 px above the ground at the top of a flight, whatever the zoom.
      const mpp = (40075016.686 * Math.cos((state.lngLat[1] * Math.PI) / 180)) / (512 * 2 ** map.getZoom());
      // In a lot the car is its real size whatever the zoom, beside the parked ones (D470), easing
      // to and from it over about a second so it doesn't pop as it reaches the road.
      const now = performance.now(), dt = state.at ? Math.min(0.1, (now - state.at) / 1000) : 0;
      state.at = now;
      state.real = (state.real ?? 0) + ((state.lot ? 1 : 0) - (state.real ?? 0)) * (1 - Math.exp(-dt * 3));
      const big = showAt(map.getZoom(), state.lngLat[1]);
      state.show = state.kind === 'plane' ? (mpp * 78) / PLANE_LEN : big + (1 - big) * state.real;
      const at = MercatorCoordinate.fromLngLat(state.lngLat, state.kind === 'plane' ? state.alt * 60 * mpp : 0);
      const s = at.meterInMercatorCoordinateUnits() * state.show;
      const place = new THREE.Matrix4().makeTranslation(at.x, at.y, at.z)
        .scale(new THREE.Vector3(s, -s, s))
        .multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2));
      camera.projectionMatrix = new THREE.Matrix4().fromArray(args.defaultProjectionData.mainMatrix).multiply(place);
      renderer.resetState();
      renderer.render(scene, camera);
    },
    onRemove() {
      renderer?.dispose();
    },
  };

  return {
    layer,
    set(next) {
      // The wheels turn by the ground covered, as wide as they're drawn, never faster than a
      // blur-free half turn a frame (the map's drives are far faster than a real car).
      if (next.lngLat && state.lngLat) {
        const [x1, y1] = state.lngLat, [x2, y2] = next.lngLat;
        const m = Math.hypot((x2 - x1) * Math.cos((y1 * Math.PI) / 180), y2 - y1) * 111_320;
        state.spin += (next.reverse ? -1 : 1) * Math.min(m / (WHEEL_R * state.show), Math.PI * 0.45); // backwards when reversing (D469)
      }
      Object.assign(state, next);
      map?.triggerRepaint();
    },
  };
}
