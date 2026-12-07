import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

/**
 * Kenney's Car Kit (D470, CC0): everyday cars for the parking lots, and for anyone in the
 * household whose car is a sedan, SUV, hatchback, truck or van. Served by the API from
 * api/data/map/models (built by `npm run map:models`); until they've loaded, or if they aren't
 * there, the cars built in car3d.js stand in.
 *
 * All the kit's cars share one palette image; a car's paint is the block of it its body mostly
 * uses, so a car is repainted by drawing that block in another colour (light at the top, darker
 * at the bottom, like the kit's own). Each car is scaled to its real length, its nose turned to
 * -z like the other cars, its wheels set to roll (about x) and the front two to steer (about y).
 */

const BASE = '/api/map/models/';
export const KENNEY = ['sedan', 'sedan-sports', 'suv', 'suv-luxury', 'hatchback-sports', 'van', 'truck'];
/** A household car's shape → the kit's car (the electric crossover is drawn as the Model Y, D463). */
export const BY_SHAPE = { sedan: 'sedan', suv: 'suv', hatchback: 'hatchback-sports', truck: 'truck', van: 'van' };
const LENGTH = { sedan: 4.7, 'sedan-sports': 4.6, suv: 4.8, 'suv-luxury': 4.9, 'hatchback-sports': 4.2, van: 5.1, truck: 5.3 };

let models = null;
let loading = null;
const waiting = new Set();

/** The loaded models, or null while loading (`then` is called once they are). */
export function kenney(then) {
  if (models) return models;
  if (then) waiting.add(then);
  loading ??= Promise.all(KENNEY.map((n) => new GLTFLoader().loadAsync(`${BASE}${n}.glb`).then((g) => [n, prepare(g.scene)])))
    .then((list) => { models = Object.fromEntries(list); })
    .catch(() => { models = {}; }) // not built: the stand-ins stay
    .finally(() => { for (const f of waiting) f(); waiting.clear(); });
  return null;
}

/** Which block of the palette (8 across, 4 down) is a body's paint: the coloured one it uses most, by area. */
function paintBlock(body) {
  const area = new Map();
  body.traverse((m) => {
    if (!m.isMesh) return;
    const { position: p, uv } = m.geometry.attributes;
    const index = m.geometry.index;
    const n = index ? index.count : p.count;
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    for (let i = 0; i < n; i += 3) {
      const [i0, i1, i2] = index ? [index.getX(i), index.getX(i + 1), index.getX(i + 2)] : [i, i + 1, i + 2];
      a.fromBufferAttribute(p, i0); b.fromBufferAttribute(p, i1); c.fromBufferAttribute(p, i2);
      const size = b.clone().sub(a).cross(c.clone().sub(a)).length();
      const u = (uv.getX(i0) + uv.getX(i1) + uv.getX(i2)) / 3, v = (uv.getY(i0) + uv.getY(i1) + uv.getY(i2)) / 3;
      const k = `${Math.min(7, Math.floor(u * 8))},${Math.min(3, Math.floor(v * 4))}`;
      area.set(k, (area.get(k) ?? 0) + size);
    }
  });
  // Not the trim: the greys and whites (the third row), the glass and the white lights.
  const trim = (k) => k.endsWith(',2') || ['0,0', '1,0', '0,3', '1,3'].includes(k);
  const [best] = [...area.entries()].filter(([k]) => !trim(k)).sort((x, y) => y[1] - x[1])[0] ?? ['6,1'];
  return best.split(',').map(Number);
}

function prepare(scene) {
  const body = scene.getObjectByName('body') ?? scene;
  let material = null;
  scene.traverse((m) => { if (m.isMesh) material ??= m.material; });
  return { scene, block: paintBlock(body), material };
}

const painted = new Map();
/** The palette with one block repainted, kept per block and colour. */
function repaint(material, [col, row], color) {
  const key = `${col},${row},${color}`;
  if (painted.has(key)) return painted.get(key);
  const image = material.map.image;
  const canvas = document.createElement('canvas');
  canvas.width = image.width; canvas.height = image.height;
  const g = canvas.getContext('2d');
  g.drawImage(image, 0, 0);
  const w = canvas.width / 8, h = canvas.height / 4;
  const c = new THREE.Color(color);
  const shade = (k) => `#${c.clone().multiplyScalar(k).getHexString()}`;
  const grad = g.createLinearGradient(0, row * h, 0, (row + 1) * h);
  grad.addColorStop(0, shade(1.12)); grad.addColorStop(1, shade(0.72));
  g.fillStyle = grad;
  g.fillRect(col * w, row * h, w, h);
  const tex = new THREE.CanvasTexture(canvas);
  tex.flipY = false; // glTF's
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  const out = material.clone();
  out.map = tex;
  painted.set(key, out);
  return out;
}

/** A soft shadow under a car (D470): what keeps it on the ground instead of floating. */
let shadowTex = null;
export function shadow(length, width) {
  if (!shadowTex) {
    const canvas = document.createElement('canvas');
    canvas.width = 64; canvas.height = 128;
    const g = canvas.getContext('2d');
    const grad = g.createRadialGradient(32, 64, 4, 32, 64, 62);
    grad.addColorStop(0, 'rgba(0,0,0,0.55)'); grad.addColorStop(0.6, 'rgba(0,0,0,0.3)'); grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 128);
    shadowTex = new THREE.CanvasTexture(canvas);
  }
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width * 1.25, length * 1.15), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }));
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.02;
  mesh.renderOrder = -1;
  return mesh;
}

/**
 * One of the kit's cars, in a colour: nose to -z, real length, on the ground, with its shadow.
 * @returns a holder with userData.wheels (roll about x) and userData.front (steer about y), or null before loading
 */
export function kenneyCar(name, color) {
  const model = models?.[name];
  if (!model) return null;
  const car = model.scene.clone(true);
  const paint = repaint(model.material, model.block, color);
  car.traverse((m) => { if (m.isMesh) m.material = paint; });
  car.rotation.y = Math.PI;
  const box = new THREE.Box3().setFromObject(car);
  const size = box.getSize(new THREE.Vector3());
  const s = (LENGTH[name] ?? 4.7) / size.z;
  car.scale.setScalar(s);
  car.position.y = -box.min.y * s;
  const holder = new THREE.Group();
  holder.add(shadow(size.z * s, size.x * s), car);
  const wheels = [], front = [];
  car.traverse((n) => {
    if (!/^wheel-(front|back)-(left|right)$/.test(n.name)) return;
    n.rotation.order = 'YXZ'; // steer, then roll
    wheels.push(n);
    if (n.name.startsWith('wheel-front')) front.push(n);
  });
  Object.assign(holder.userData, { wheels, front, roll: 'x', rollSign: 1 });
  return holder;
}
