import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { COLS, TOTAL, holeX, plateZ } from '../logic/rules';
import { ease, type Stage } from './stage';
import { lidTexture, rng } from './textures';

export const HOLE_R = 0.42;
export const HALF_W = 3.15;
export const DEPTH = 7;

export const plateHole = (i: number) =>
  new THREE.Vector3(holeX(i % COLS), 0, plateZ(Math.floor(i / COLS)));

/** 焼き色の付いたベビーカステラ。上下がきつね色、合わせ目が淡い黄色 */
function castellaGeometry() {
  const pts: THREE.Vector2[] = [];
  const N = 30;
  for (let i = 0; i <= N; i++) {
    const a = -Math.PI / 2 + (Math.PI * i) / N;
    const seam = 0.03 * Math.exp(-((a / 0.09) ** 2));
    pts.push(new THREE.Vector2(
      Math.max(0, HOLE_R * 0.97 * Math.pow(Math.max(0, Math.cos(a)), 0.9) + seam),
      HOLE_R * 0.9 * Math.sin(a),
    ));
  }
  const geo = new THREE.LatheGeometry(pts, 28);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const cream = new THREE.Color('#ffe08a');
  const gold = new THREE.Color('#e39a3c');
  const brown = new THREE.Color('#a9581f');
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const h = Math.abs(pos.getY(i)) / (HOLE_R * 0.9);
    const n = 0.09 * Math.sin(pos.getX(i) * 13 + pos.getY(i) * 5) * Math.cos(pos.getZ(i) * 11);
    const k = h + n * Math.min(1, h * 3);
    if (k < 0.5) c.lerpColors(cream, gold, THREE.MathUtils.smoothstep(k, 0.1, 0.5));
    else c.lerpColors(gold, brown, THREE.MathUtils.smoothstep(k, 0.5, 1));
    c.toArray(colors, i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

function rimRect(w: number, d: number, z: number) {
  const s = new THREE.Shape();
  s.moveTo(-w, z);
  s.lineTo(w, z);
  s.lineTo(w, z + d);
  s.lineTo(-w, z + d);
  s.closePath();
  return s;
}

export class Maker {
  readonly castellas: THREE.Mesh[] = [];
  readonly root = new THREE.Group();
  private lid = new THREE.Group();
  private batter: THREE.Mesh[] = [];
  private dispenser = new THREE.Group();
  private stream: THREE.Mesh;

  constructor(private stage: Stage) {
    this.root.add(this.buildHalf(), this.lid);
    const lidBody = this.buildHalf();
    lidBody.rotation.y = Math.PI;
    lidBody.position.y = 0.012;
    this.lid.add(lidBody);

    const steel = new THREE.MeshStandardMaterial({ color: '#c9c3bb', metalness: 0.85, roughness: 0.35 });
    const wood = new THREE.MeshStandardMaterial({ color: '#8a4b24', roughness: 0.6 });
    // 持ち手 (蓋の先端)
    const bar = new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 3, 6, 14), wood);
    bar.rotation.z = Math.PI / 2;
    bar.position.set(0, -0.35, -DEPTH - 0.62);
    bar.castShadow = true;
    this.lid.add(bar);
    for (const x of [-1.5, 1.5]) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.7), steel);
      arm.position.set(x, -0.35, -DEPTH - 0.3);
      this.lid.add(arm);
    }
    // ちょうつがい
    for (const x of [-2.1, 0, 2.1]) {
      const hinge = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 1.1, 16), steel);
      hinge.rotation.z = Math.PI / 2;
      hinge.position.set(x, -0.03, 0);
      hinge.castShadow = true;
      this.root.add(hinge);
    }

    // 蓋の外側のロゴ: 閉じた姿勢で正しく読める向きに貼る
    const decal = new THREE.Mesh(
      new THREE.PlaneGeometry(5.4, 2.7),
      new THREE.MeshStandardMaterial({ map: lidTexture(), transparent: true, roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -2 }),
    );
    decal.rotation.x = -Math.PI / 2;
    decal.position.set(0, 0.935, 3.6);
    this.setLid(1);
    this.root.add(decal);
    this.root.updateMatrixWorld(true);
    this.lid.attach(decal);

    const r = rng(21);
    const geo = castellaGeometry();
    for (let i = 0; i < TOTAL; i++) {
      const tone = 0.9 + r() * 0.16;
      const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
        vertexColors: true, roughness: 0.62, color: new THREE.Color(tone, tone * (0.96 + r() * 0.05), tone * 0.95),
      }));
      m.castShadow = m.receiveShadow = true;
      this.castellas.push(m);
      stage.scene.add(m);
    }

    const batterGeo = new THREE.SphereGeometry(HOLE_R * 0.97, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2);
    batterGeo.scale(1, 0.22, 1);
    const batterMat = new THREE.MeshStandardMaterial({ color: '#ffe9a6', roughness: 0.25 });
    for (let i = 0; i < TOTAL; i++) {
      const b = new THREE.Mesh(batterGeo, batterMat);
      b.receiveShadow = true;
      b.position.copy(plateHole(i));
      this.batter.push(b);
      this.root.add(b);
    }

    // タネ落とし (じょうご)
    const copper = new THREE.MeshStandardMaterial({ color: '#e08a55', metalness: 0.8, roughness: 0.3, side: THREE.DoubleSide });
    const cone = new THREE.Mesh(new THREE.LatheGeometry(
      [[0.1, 0], [0.13, 0.35], [0.95, 1.5], [1, 1.95], [1.06, 2]].map(([x, y]) => new THREE.Vector2(x, y)), 32,
    ), copper);
    cone.castShadow = true;
    const fill = new THREE.Mesh(new THREE.CircleGeometry(0.97, 32), batterMat);
    fill.rotation.x = -Math.PI / 2;
    fill.position.y = 1.72;
    const grip = new THREE.Mesh(new THREE.CapsuleGeometry(0.14, 1.3, 6, 12), wood);
    grip.rotation.z = Math.PI / 2 - 0.25;
    grip.position.set(1.75, 1.75, 0);
    grip.castShadow = true;
    this.stream = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.06, 1, 12), batterMat);
    this.stream.position.y = -0.5;
    this.dispenser.add(cone, fill, grip, this.stream);
    this.dispenser.visible = false;
    this.root.add(this.dispenser);

    stage.scene.add(this.root);
    this.reset();
  }

  /** 片側分の本体。穴の面が y=0 で上を向き、z=0.2〜7 を占める */
  private buildHalf() {
    const g = new THREE.Group();
    const iron = new THREE.MeshStandardMaterial({ color: '#4a4442', metalness: 0.55, roughness: 0.42 });
    const bowlMat = new THREE.MeshStandardMaterial({ color: '#3a3331', metalness: 0.5, roughness: 0.5, side: THREE.BackSide });
    const enamel = new THREE.MeshStandardMaterial({ color: '#c9242f', roughness: 0.32, metalness: 0.1 });

    const face = rimRect(HALF_W, DEPTH - 0.2, 0.2);
    for (let i = 0; i < TOTAL; i++) {
      const h = plateHole(i);
      const path = new THREE.Path();
      path.absarc(h.x, h.z, HOLE_R, 0, Math.PI * 2, true);
      face.holes.push(path);
    }
    const faceGeo = new THREE.ShapeGeometry(face, 28);
    faceGeo.rotateX(Math.PI / 2); // (x, y) → (x, 0, y)。裏返るので面の向きを直す
    const index = faceGeo.index!;
    for (let i = 0; i < index.count; i += 3) {
      const a = index.getX(i);
      index.setX(i, index.getX(i + 1));
      index.setX(i + 1, a);
    }
    faceGeo.computeVertexNormals();
    const plate = new THREE.Mesh(faceGeo, iron);
    plate.receiveShadow = true;
    g.add(plate);

    const bowlGeo = new THREE.SphereGeometry(HOLE_R, 28, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
    const bowls = new THREE.InstancedMesh(bowlGeo, bowlMat, TOTAL);
    const lipGeo = new THREE.TorusGeometry(HOLE_R + 0.015, 0.022, 8, 32);
    lipGeo.rotateX(Math.PI / 2);
    const lips = new THREE.InstancedMesh(lipGeo, new THREE.MeshStandardMaterial({ color: '#7d726c', metalness: 0.7, roughness: 0.35 }), TOTAL);
    const m = new THREE.Matrix4();
    for (let i = 0; i < TOTAL; i++) {
      m.makeTranslation(plateHole(i));
      bowls.setMatrixAt(i, m);
      lips.setMatrixAt(i, m);
    }
    bowls.receiveShadow = true;
    g.add(bowls, lips);

    const wall = (w: number, d: number, x: number, z: number) => {
      const b = new THREE.Mesh(new RoundedBoxGeometry(w, 0.86, d, 3, 0.05), enamel);
      b.position.set(x, -0.42, z);
      b.castShadow = b.receiveShadow = true;
      g.add(b);
    };
    wall(0.16, DEPTH - 0.1, -HALF_W, DEPTH / 2 + 0.1);
    wall(0.16, DEPTH - 0.1, HALF_W, DEPTH / 2 + 0.1);
    wall(HALF_W * 2 + 0.16, 0.16, 0, DEPTH);
    wall(HALF_W * 2 + 0.16, 0.12, 0, 0.2);
    const bottom = new THREE.Mesh(new RoundedBoxGeometry(HALF_W * 2 + 0.16, 0.12, DEPTH, 3, 0.05), enamel);
    bottom.position.set(0, -0.86, DEPTH / 2 + 0.1);
    bottom.castShadow = bottom.receiveShadow = true;
    g.add(bottom);
    return g;
  }

  /** 0 = 全開 (奥に倒れて穴が上向き)、1 = 閉 */
  setLid(k: number) {
    this.lid.rotation.x = Math.PI * k;
  }

  async closeLid() {
    await this.stage.tween(1.0, (k) => this.setLid(k), ease.bounce);
  }

  async openLid() {
    await this.stage.tween(1.1, (k) => this.setLid(1 - k), ease.bounce);
  }

  /** 焼いている間のガタガタ */
  rattle(amount: number) {
    this.lid.rotation.x = Math.PI - Math.abs(amount);
  }

  reset() {
    this.castellas.forEach((c, i) => {
      c.position.copy(plateHole(i));
      c.rotation.set(0, i * 1.7, 0);
      c.scale.setScalar(1);
      c.visible = false;
    });
    this.batter.forEach((b) => (b.visible = false));
  }

  showCastellas() {
    this.batter.forEach((b) => (b.visible = false));
    this.castellas.forEach((c) => (c.visible = true));
  }

  async pour(onStart: (dur: number) => void) {
    const { stage, dispenser: d } = this;
    d.visible = true;
    this.stream.visible = false;
    await stage.tween(0.6, (k) => d.position.set(-2 - 6 * (1 - k), 1.1 + 2 * (1 - k), plateZ(0)));
    this.stream.visible = true;
    const dur = 4.4;
    onStart(dur);
    const order = Array.from({ length: TOTAL }, (_, i) => {
      const row = Math.floor(i / COLS);
      return row * COLS + (row % 2 ? COLS - 1 - (i % COLS) : i % COLS);
    });
    await stage.tween(dur, (k) => {
      const f = k * (TOTAL - 1);
      const n = Math.min(Math.floor(f), TOTAL - 2);
      const u = ease.inOut(ease.inOut(f - n));
      d.position.lerpVectors(plateHole(order[n]), plateHole(order[n + 1]), u).setY(1.1);
      d.rotation.z = Math.sin(f * Math.PI * 2) * 0.05;
      const s = 0.7 + 0.5 * Math.abs(Math.cos(f * Math.PI));
      this.stream.scale.set(s, 1.35, s);
      this.stream.position.y = -0.62;
      order.forEach((hole, i) => {
        const fillK = THREE.MathUtils.clamp((f - i + 0.45) / 0.9, 0, 1);
        const b = this.batter[hole];
        b.visible = fillK > 0;
        b.position.y = -0.36 * (1 - fillK) - 0.03;
        const w = Math.sqrt(Math.max(0.05, 1 - ((0.36 * (1 - fillK)) / HOLE_R) ** 2));
        b.scale.set(w * (0.6 + 0.4 * fillK), 1, w * (0.6 + 0.4 * fillK));
      });
    }, ease.linear);
    this.stream.visible = false;
    const from = d.position.clone();
    await stage.tween(0.5, (k) => d.position.set(from.x + 8 * k, 1.1 + 2 * k, from.z), ease.in);
    d.visible = false;
  }
}
