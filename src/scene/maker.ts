import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { COLS, LID, STUCK_CHANCE, TOTAL, holeX, plateZ } from '../logic/rules';
import { ease, type Stage } from './stage';
import { lidTexture, punchedTexture, rng } from './textures';

export const HOLE_R = 0.42;
/** 本体の半分の幅・奥行き・高さ */
export const HALF_W = 6.05;
export const DEPTH = 4.65;
export const HEIGHT = 3.3;
/** 手前に開いた上型の先端 */
export const FRONT_Z = 7.1;

const LID_DEPTH = 1.75;
/** 上型のちょうつがいの位置 */
const MOLD_HINGE_Z = 3.95;
const MOLD_OPEN = -0.2;

export const plateHole = (i: number) =>
  new THREE.Vector3(holeX(i % COLS), 0, plateZ(Math.floor(i / COLS)));

/** 型の面の高さ (手前に開いた上型は、先端が少し持ち上がっている) */
export const deckY = (z: number) => (z > MOLD_HINGE_Z ? 0.03 + (z - MOLD_HINGE_Z) * Math.tan(-MOLD_OPEN) : 0);

/** 開いた蓋の内側の面の高さ */
export function lidSurfaceY(z: number) {
  const c = (LID.front + LID.back) / 2;
  const s = Math.min(1, Math.abs(z - c) / ((LID.front - LID.back) / 2));
  return -LID_DEPTH * Math.pow(1 - Math.pow(s, 2.4), 1 / 2.4);
}

/** 焼き加減の種類。-1 = 浅め、1 = こんがり */
const BAKES = [-1, -0.6, -0.25, 0, 0.3, 0.65, 1];

/** 焼き色の付いたベビーカステラ。上下がきつね色、合わせ目が淡い黄色。bake と seed で、濃さと焼きムラが変わる */
function castellaGeometry(bake: number, seed: number) {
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
  const dark = new THREE.Color('#6f3412');
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const h = Math.abs(pos.getY(i)) / (HOLE_R * 0.9);
    const n = 0.09 * Math.sin(pos.getX(i) * 13 + pos.getY(i) * 5 + seed) * Math.cos(pos.getZ(i) * 11 + seed * 2);
    // 片側だけ、少し濃く焼ける
    const lean = 0.16 * Math.sin(pos.getX(i) * 3.2 + seed * 3) * h;
    const k = h + (n + lean) * Math.min(1, h * 3) + bake * 0.26 * h;
    if (k < 0.5) c.lerpColors(cream, gold, THREE.MathUtils.smoothstep(k, 0.1, 0.5));
    else if (k < 1) c.lerpColors(gold, brown, THREE.MathUtils.smoothstep(k, 0.5, 1));
    else c.lerpColors(brown, dark, Math.min(1, (k - 1) * 1.6));
    c.toArray(colors, i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

export class Maker {
  readonly castellas: THREE.Mesh[] = [];
  readonly root = new THREE.Group();
  /** 上型のほうにくっついたカステラの番号 */
  readonly stuck = new Set<number>();
  private lid = new THREE.Group();
  private mold = new THREE.Group();
  private crank = new THREE.Group();
  private batter: THREE.Mesh[] = [];
  private dispenser = new THREE.Group();
  private stream: THREE.Mesh;
  private black = new THREE.MeshStandardMaterial({ color: '#25211f', roughness: 0.5, metalness: 0.35 });
  private steel: THREE.MeshStandardMaterial;

  constructor(private stage: Stage) {
    this.steel = new THREE.MeshStandardMaterial({
      color: '#d3d0cb', metalness: 0.9, roughness: 0.2, side: THREE.DoubleSide,
      envMap: stage.scene.environment, envMapIntensity: 0.95,
    });
    this.buildBody();
    this.root.add(this.buildMold());

    // 手前に開く上型
    this.mold.position.set(0, 0.03, MOLD_HINGE_Z);
    const upper = this.buildMold();
    upper.position.z = MOLD_HINGE_Z;
    upper.rotation.y = Math.PI;
    this.mold.add(upper);
    this.root.add(this.mold);

    this.buildLid();
    this.root.add(this.lid);

    const r = rng(21);
    const bakes = BAKES.map((b, i) => castellaGeometry(b, i * 1.9));
    for (let i = 0; i < TOTAL; i++) {
      const tone = 0.9 + r() * 0.16;
      const m = new THREE.Mesh(bakes[Math.floor(r() * bakes.length)], new THREE.MeshStandardMaterial({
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
    const wood = new THREE.MeshStandardMaterial({ color: '#8a4b24', roughness: 0.6 });
    const funnel = new THREE.MeshStandardMaterial({ color: '#dcd8d2', metalness: 0.8, roughness: 0.28, side: THREE.DoubleSide });
    const cone = new THREE.Mesh(new THREE.LatheGeometry(
      [[0.1, 0], [0.13, 0.35], [0.95, 1.5], [1, 1.95], [1.06, 2]].map(([x, y]) => new THREE.Vector2(x, y)), 32,
    ), funnel);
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

  private part(parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = m.receiveShadow = true;
    parent.add(m);
    return m;
  }

  /** 黒い鉄枠に鏡面パネルをはめた本体と、ガス管・ハンドル */
  private buildBody() {
    const { black, steel, root } = this;
    const bar = (w: number, h: number, d: number, x: number, y: number, z: number) =>
      this.part(root, new RoundedBoxGeometry(w, h, d, 2, 0.03), black, x, y, z);
    const T = 0.26;
    const panelBottom = -HEIGHT + 0.65;
    // 手前の枠は、開いた上型の穴がつかえないよう一段低い
    for (const [z, top] of [[T / 2, 0], [DEPTH - T / 2, -0.4]]) {
      const panelTop = top - 0.2;
      bar(HALF_W * 2, T, T, 0, top - 0.13, z);
      bar(HALF_W * 2, T, T, 0, panelBottom, z);
      for (let i = 0; i <= 4; i++) {
        const end = i % 4 === 0;
        const h = end ? HEIGHT : panelTop - panelBottom;
        bar(T, h, T, -HALF_W + T / 2 + (i * (HALF_W * 2 - T)) / 4, end ? -HEIGHT / 2 : (panelTop + panelBottom) / 2, z);
      }
      this.part(root, new THREE.BoxGeometry(HALF_W * 2 - 0.3, panelTop - panelBottom, 0.05), steel, 0, (panelTop + panelBottom) / 2, z);
    }
    const panelTop = -0.2;
    for (const x of [-HALF_W + T / 2, HALF_W - T / 2]) {
      bar(T, T, DEPTH, x, -0.13, DEPTH / 2);
      bar(T, T, DEPTH, x, panelBottom, DEPTH / 2);
      this.part(root, new THREE.BoxGeometry(0.05, panelTop - panelBottom, DEPTH - 0.3), steel, x, (panelTop + panelBottom) / 2, DEPTH / 2);
    }
    // 型のまわりのすき間からのぞく、暗い炉の中
    const pit = this.part(root, new THREE.PlaneGeometry(HALF_W * 2 - 0.4, DEPTH - 0.4), new THREE.MeshStandardMaterial({ color: '#1a1210', roughness: 1 }), 0, -0.75, DEPTH / 2);
    pit.rotation.x = -Math.PI / 2;
    for (const z of [0.55, 4.15]) {
      const burner = this.part(root, new THREE.CylinderGeometry(0.13, 0.13, HALF_W * 2 - 0.5, 14), steel, 0, -0.55, z);
      burner.rotation.z = Math.PI / 2;
    }

    // 左の側面: ガス管とバルブ
    const brass = new THREE.MeshStandardMaterial({ color: '#c9a45a', metalness: 0.8, roughness: 0.3 });
    const pipe = this.part(root, new THREE.CylinderGeometry(0.2, 0.2, 0.9, 16), steel, -HALF_W - 0.4, -1.5, 2.3);
    pipe.rotation.z = Math.PI / 2;
    this.part(root, new THREE.CylinderGeometry(0.34, 0.34, 0.3, 18), brass, -HALF_W - 0.9, -1.5, 2.3).rotation.z = Math.PI / 2;
    this.part(root, new THREE.CylinderGeometry(0.1, 0.1, 0.7, 12), brass, -HALF_W - 0.9, -1.95, 2.3);
    const hose = new THREE.CatmullRomCurve3([[-0.9, -2.2, 2.3], [-1, -3, 2.4], [-1.9, -3.18, 3], [-3.4, -3.18, 2.2], [-7, -3.18, 1.4],
      [-8.6, -3.12, 1.1], [-9.5, -2.7, 0.9], [-10.2, -1.2, 0.8], [-10.9, -0.45, 0.8]]
      .map(([x, y, z]) => new THREE.Vector3(x - HALF_W, y, z)));
    this.part(root, new THREE.TubeGeometry(hose, 80, 0.11, 10), new THREE.MeshStandardMaterial({ color: '#d9682a', roughness: 0.6 }), 0, 0, 0);

    // テーブルの脇の芝生に立てた、ガスボンベ
    const tank = new THREE.Group();
    const grey = new THREE.MeshStandardMaterial({ color: '#b9bec2', metalness: 0.35, roughness: 0.45 });
    this.part(tank, new THREE.CapsuleGeometry(0.95, 1.5, 10, 28), grey, 0, 1.85, 0);
    this.part(tank, new THREE.CylinderGeometry(0.8, 0.8, 0.4, 28, 1, true), grey, 0, 0.75, 0);
    this.part(tank, new THREE.CylinderGeometry(0.965, 0.965, 0.3, 28), new THREE.MeshStandardMaterial({ color: '#c3202b', roughness: 0.5 }), 0, 1.9, 0);
    this.part(tank, new THREE.CylinderGeometry(0.17, 0.2, 0.6, 14), brass, 0, 3.6, 0);
    this.part(tank, new THREE.CylinderGeometry(0.3, 0.3, 0.14, 18), new THREE.MeshStandardMaterial({ color: '#2f6e42', roughness: 0.5 }), 0, 3.95, 0);
    this.part(tank, new THREE.CylinderGeometry(0.13, 0.13, 0.45, 12), brass, 0.3, 3.7, 0).rotation.z = Math.PI / 2;
    tank.position.set(-HALF_W - 11.4, -4.2, 0.8);
    root.add(tank);

    // 右の側面: 型を回すハンドル
    this.crank.position.set(HALF_W + 0.1, -0.1, 2.3);
    const axle = this.part(this.crank, new THREE.CylinderGeometry(0.16, 0.16, 0.8, 14), steel, 0.2, 0, 0);
    axle.rotation.z = Math.PI / 2;
    this.part(this.crank, new THREE.CylinderGeometry(0.42, 0.42, 0.18, 20), black, 0.05, 0, 0).rotation.z = Math.PI / 2;
    this.part(this.crank, new RoundedBoxGeometry(0.14, 1.5, 0.26, 2, 0.04), black, 0.55, 0.65, 0);
    this.part(this.crank, new THREE.CapsuleGeometry(0.15, 0.7, 6, 12), black, 1, 1.25, 0).rotation.z = Math.PI / 2;
    this.crank.rotation.x = 0.7;
    root.add(this.crank);
  }

  /** 銅の焼き型 (片面)。穴の面が y=0 で上を向く */
  private buildMold() {
    const g = new THREE.Group();
    const envMap = this.stage.scene.environment;
    const copper = new THREE.MeshStandardMaterial({ color: '#d47a50', metalness: 0.65, roughness: 0.38, side: THREE.DoubleSide, envMap, envMapIntensity: 0.55 });
    const inside = new THREE.MeshStandardMaterial({ color: '#a95433', metalness: 0.6, roughness: 0.42, side: THREE.DoubleSide, envMap, envMapIntensity: 0.4 });
    const lipMat = new THREE.MeshStandardMaterial({ color: '#f0a57c', metalness: 0.7, roughness: 0.3, envMap, envMapIntensity: 0.6 });
    const W = 5.4;
    const z0 = 0.72;
    const z1 = 3.88;

    const face = new THREE.Shape([[-W, z0], [W, z0], [W, z1], [-W, z1]].map(([x, z]) => new THREE.Vector2(x, z)));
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
    this.part(g, faceGeo, copper, 0, 0, 0);

    const bowlGeo = new THREE.SphereGeometry(HOLE_R, 28, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
    const bowls = new THREE.InstancedMesh(bowlGeo, inside, TOTAL);
    const lipGeo = new THREE.TorusGeometry(HOLE_R + 0.012, 0.02, 8, 32);
    lipGeo.rotateX(Math.PI / 2);
    const lips = new THREE.InstancedMesh(lipGeo, lipMat, TOTAL);
    const m = new THREE.Matrix4();
    for (let i = 0; i < TOTAL; i++) {
      m.makeTranslation(plateHole(i));
      bowls.setMatrixAt(i, m);
      lips.setMatrixAt(i, m);
    }
    bowls.receiveShadow = bowls.castShadow = true;
    g.add(bowls, lips);

    // 板のふち
    for (const z of [z0, z1]) this.part(g, new THREE.BoxGeometry(W * 2, 0.1, 0.06), copper, 0, -0.045, z);
    for (const x of [-W, W]) this.part(g, new THREE.BoxGeometry(0.06, 0.1, z1 - z0), copper, x, -0.045, (z0 + z1) / 2);
    for (const x of [-W - 0.14, W + 0.14]) {
      this.part(g, new RoundedBoxGeometry(0.26, 0.2, z1 - z0 + 0.1, 2, 0.03), this.black, x, -0.05, (z0 + z1) / 2);
    }
    return g;
  }

  /** 穴のない、カーブしたステンレスの蓋。奥に開いた姿勢 (くぼみが上) で組む */
  private buildLid() {
    const { lid, black, steel } = this;
    const W = LID.halfWidth + 0.12;
    const { front, back } = LID;
    const NZ = 40;
    const NX = 24;
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    // ふちほど細かく刻んで、立ち上がりをなめらかにする
    const zAt = (j: number) => (front + back) / 2 + ((front - back) / 2) * Math.cos((Math.PI * j) / NZ);
    for (let j = 0; j <= NZ; j++) {
      const z = zAt(j);
      for (let i = 0; i <= NX; i++) {
        pos.push(-W + (2 * W * i) / NX, lidSurfaceY(z), z);
        uv.push(i / NX, j / NZ);
      }
    }
    for (let j = 0; j < NZ; j++) {
      for (let i = 0; i < NX; i++) {
        const a = j * (NX + 1) + i;
        idx.push(a, a + 1, a + NX + 1, a + 1, a + NX + 2, a + NX + 1);
      }
    }
    const shell = new THREE.BufferGeometry();
    shell.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    shell.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    shell.setIndex(idx);
    shell.computeVertexNormals();
    const punched = steel.clone();
    punched.alphaMap = punchedTexture();
    punched.alphaTest = 0.5;
    this.part(lid, shell, punched, 0, 0, 0);

    // 両端の、丸い空気穴があいた側板
    const cap = new THREE.Shape();
    cap.moveTo(front, 0);
    for (let j = 1; j <= NZ; j++) cap.lineTo(zAt(j), lidSurfaceY(zAt(j)));
    cap.closePath();
    const c = (front + back) / 2;
    for (const [n, y] of [[6, -0.42], [5, -0.88], [4, -1.32]]) {
      for (let k = 0; k < n; k++) {
        const hole = new THREE.Path();
        hole.absarc(c + (k - (n - 1) / 2) * 0.62, y, 0.15, 0, Math.PI * 2, true);
        cap.holes.push(hole);
      }
    }
    const capGeo = new THREE.ShapeGeometry(cap, 14);
    for (const x of [-W, W]) this.part(lid, capGeo, steel, x, 0, 0).rotation.y = -Math.PI / 2;

    // 黒いふち枠と、先端の取っ手
    const bar = (w: number, d: number, x: number, z: number) =>
      this.part(lid, new RoundedBoxGeometry(w, 0.2, d, 2, 0.03), black, x, 0, z);
    bar(W * 2 + 0.3, 0.2, 0, back - 0.06);
    bar(W * 2 + 0.3, 0.16, 0, front + 0.06);
    for (const x of [-W - 0.05, W + 0.05]) bar(0.2, front - back + 0.3, x, c);
    const grip = new THREE.CatmullRomCurve3([[-1.2, 0], [-1.15, -0.5], [-0.85, -0.68], [0.85, -0.68], [1.15, -0.5], [1.2, 0]]
      .map(([x, z]) => new THREE.Vector3(x, -0.05, back - 0.1 + z)));
    this.part(lid, new THREE.TubeGeometry(grip, 40, 0.09, 10), steel, 0, 0, 0);
    for (const x of [-4.4, 0, 4.4]) {
      this.part(this.root, new THREE.CylinderGeometry(0.11, 0.11, 0.9, 14), steel, x, 0.02, 0).rotation.z = Math.PI / 2;
    }

    // 蓋の外側のロゴ: 閉じたときに正しく読める向きで、カーブに沿わせて貼る
    const decalGeo = new THREE.PlaneGeometry(4.9, 2.45, 1, 20);
    decalGeo.rotateX(-Math.PI / 2);
    const p = decalGeo.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, -lidSurfaceY(c + 0.7 + p.getZ(i)) + 0.02);
    decalGeo.computeVertexNormals();
    const decal = new THREE.Mesh(decalGeo, new THREE.MeshStandardMaterial({
      map: lidTexture(), transparent: true, roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -2,
    }));
    decal.position.z = -c + 0.7;
    this.setLid(1);
    this.root.add(decal);
    this.root.updateMatrixWorld(true);
    lid.attach(decal);
  }

  /** 0 = 全開 (奥に倒れてくぼみが上向き)、1 = 閉 */
  setLid(k: number) {
    this.lid.rotation.x = Math.PI * k;
  }

  /** 上型。0 = 手前に全開、1 = 閉 */
  setMold(k: number) {
    this.mold.rotation.x = MOLD_OPEN + (-Math.PI - MOLD_OPEN) * k;
  }

  async closeMold() {
    await this.stage.tween(0.7, (k) => this.setMold(k), ease.bounce);
  }

  async openMold() {
    for (let i = 0; i < TOTAL; i++) {
      if (Math.random() >= STUCK_CHANCE) continue;
      this.stuck.add(i);
      this.mold.attach(this.castellas[i]);
    }
    await this.stage.tween(0.7, (k) => this.setMold(1 - k), ease.bounce);
    for (const i of this.stuck) this.stage.scene.attach(this.castellas[i]);
  }

  /** 投げる前のカステラの位置 */
  home(i: number) {
    const p = plateHole(i);
    if (!this.stuck.has(i)) return p;
    const r = MOLD_HINGE_Z - p.z;
    return p.set(p.x, 0.03 + r * Math.sin(-MOLD_OPEN), MOLD_HINGE_Z + r * Math.cos(MOLD_OPEN));
  }

  turnCrank(angle: number) {
    this.crank.rotation.x = 0.7 + angle;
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
    this.stuck.clear();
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
    await stage.tween(0.6, (k) => d.position.set(holeX(0) - 6 * (1 - k), 1.1 + 2 * (1 - k), plateZ(0)));
    this.stream.visible = true;
    const dur = 4.4;
    onStart(dur);
    const order = Array.from({ length: TOTAL }, (_, i) => {
      const row = Math.floor(i / COLS);
      return row * COLS + (row % 2 ? COLS - 1 - (i % COLS) : i % COLS);
    });
    await stage.tween(dur, (k) => {
      // 最後の穴の上でも、満タンになるまで注ぎきる
      const f = k * (TOTAL - 0.5);
      const n = Math.min(Math.floor(f), TOTAL - 2);
      const u = ease.inOut(ease.inOut(Math.min(1, f - n)));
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
