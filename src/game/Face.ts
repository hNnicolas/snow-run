import { Box3, CanvasTexture, DoubleSide, Matrix4, Mesh, MeshStandardMaterial, PlaneGeometry, Raycaster, SRGBColorSpace, Vector3, type Material, type Object3D, type SkinnedMesh } from 'three';

/** Eyes of a Quaternius head, in model space: both eye boxes and the face front. */
export interface FaceAnchor {
  left: Box3;
  right: Box3;
  center: Vector3;
  /** Eye spacing, the unit for every other feature. */
  span: number;
  front: number;
  bearded: boolean;
}

const v = new Vector3();

function vertices(model: Object3D, test: (mesh: SkinnedMesh, mat: Material) => boolean) {
  model.updateMatrixWorld(true);
  const toModel = new Matrix4().copy(model.matrixWorld).invert();
  const out: Vector3[] = [];
  model.traverse((o) => {
    const mesh = o as SkinnedMesh;
    if (!mesh.isMesh || Array.isArray(mesh.material) || !test(mesh, mesh.material)) return;
    const count = mesh.geometry.getAttribute('position').count;
    for (let i = 0; i < count; i++) out.push(mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld).applyMatrix4(toModel).clone());
  });
  return out;
}

/** The pack's eyes are one small primitive (72 indices) named Eye or Brown. */
export function faceAnchor(model: Object3D): FaceAnchor | null {
  const eyes = vertices(model, (m, mat) => /^(Eye|Brown)$/.test(mat.name) && m.geometry.index?.count === 72);
  if (eyes.length < 4) return null;
  const all = new Box3().setFromPoints(eyes);
  const center = all.getCenter(new Vector3());
  const left = new Box3().setFromPoints(eyes.filter((p) => p.x >= center.x));
  const right = new Box3().setFromPoints(eyes.filter((p) => p.x < center.x));
  const span = left.getCenter(new Vector3()).x - right.getCenter(v).x;
  const hair = vertices(model, (_m, mat) => /Hair/.test(mat.name));
  const bearded = hair.some((p) => Math.abs(p.x - center.x) < span * 0.4 && p.y < center.y - span * 1.1 && p.z > center.z - span);
  return { left, right, center, span, front: all.max.z, bearded };
}

let eyeTex: CanvasTexture | null = null;
let mouthTex: CanvasTexture | null = null;

function texture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** Almond eye: white, dark iris and pupil, a catchlight, an upper lash line. */
function eye() {
  return (eyeTex ??= texture(64, 48, (g) => {
    g.beginPath();
    g.ellipse(32, 26, 26, 16, 0, 0, Math.PI * 2);
    g.fillStyle = '#f7f4ef';
    g.fill();
    g.save();
    g.clip();
    g.fillStyle = '#3a2416';
    g.beginPath();
    g.arc(32, 27, 13, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#0d0a08';
    g.beginPath();
    g.arc(32, 27, 6.5, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(37, 21, 3.5, 0, Math.PI * 2);
    g.fill();
    g.restore();
    g.strokeStyle = '#16100c';
    g.lineWidth = 4;
    g.beginPath();
    g.ellipse(32, 26, 26, 16, 0, Math.PI * 1.05, Math.PI * 1.95);
    g.stroke();
  }));
}

/** Small closed smile. */
function mouth() {
  return (mouthTex ??= texture(64, 32, (g) => {
    g.strokeStyle = '#7a2a2a';
    g.lineWidth = 5;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(12, 11);
    g.quadraticCurveTo(32, 26, 52, 11);
    g.stroke();
  }));
}

function decal(map: CanvasTexture, w: number, h: number) {
  const mat = new MeshStandardMaterial({ map, alphaTest: 0.5, roughness: 0.6, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -1 });
  const m = new Mesh(new PlaneGeometry(w, h), mat);
  m.name = 'face-decal';
  return m;
}

/** Readable eyes and a mouth on the head, attached to the head bone. */
export function addFace(model: Object3D, head: Object3D, f: FaceAnchor) {
  const parts: Mesh[] = [];
  for (const box of [f.left, f.right]) {
    const c = box.getCenter(new Vector3());
    const w = f.span * 0.62;
    const e = decal(eye(), w, w * 0.75);
    e.position.set(c.x, c.y, f.front + f.span * 0.02);
    parts.push(e);
  }
  if (!f.bearded) {
    const y = f.center.y - f.span * 1.05;
    // The chin sits behind the eyes: find the skin under the mouth.
    const skin: Object3D[] = [];
    model.traverse((o) => (o as Mesh).isMesh && ((o as Mesh).material as Material).name === 'Skin' && skin.push(o));
    const ray = new Raycaster(new Vector3(f.center.x, y, f.front + f.span * 2).applyMatrix4(model.matrixWorld), new Vector3(0, 0, -1).transformDirection(model.matrixWorld));
    const hit = ray.intersectObjects(skin, false)[0];
    const z = hit ? hit.point.applyMatrix4(new Matrix4().copy(model.matrixWorld).invert()).z : f.front - f.span * 0.15;
    const m = decal(mouth(), f.span * 0.9, f.span * 0.45);
    m.position.set(f.center.x, y, z + f.span * 0.03);
    parts.push(m);
  }
  for (const p of parts) {
    model.add(p);
    head.attach(p);
  }
}
