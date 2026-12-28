import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export type Ease = (t: number) => number;
export const ease = {
  linear: (t: number) => t,
  in: (t: number) => t * t,
  out: (t: number) => 1 - (1 - t) * (1 - t),
  inOut: (t: number) => t * t * (3 - 2 * t),
  back: (t: number) => 1 + 2.7 * Math.pow(t - 1, 3) + 1.7 * Math.pow(t - 1, 2),
  bounce: (t: number) => {
    if (t < 0.6) return (t / 0.6) ** 2;
    const u = (t - 0.6) / 0.4;
    return 1 - 0.09 * 4 * u * (1 - u);
  },
} satisfies Record<string, Ease>;

/** 画面内の矩形 (NDC: 左下 -1,-1 〜 右上 1,1) */
export interface Rect {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** 「この点群を、この角度から、画面のこの矩形に収める」というカメラ指定 */
export interface Shot {
  points: THREE.Vector3[];
  /** 見下ろす角度 (度) */
  pitch: number;
  /** 横に回り込む角度 (度)。正で右から見る */
  yaw?: number;
  rect: (aspect: number, height: number) => Rect;
  /** 縦方向に余ったとき、矩形の上端に揃える */
  alignTop?: boolean;
}

interface Tween {
  t: number;
  dur: number;
  fn: (k: number) => void;
  easing: Ease;
  done: () => void;
}

export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(38, 1, 0.5, 220);
  readonly sun: THREE.DirectionalLight;
  /** スキップ時に早送りする倍率 */
  timeScale = 1;
  time = 0;
  private tweens: Tween[] = [];
  private updaters: ((dt: number, time: number) => void)[] = [];
  private shot: Shot | null = null;
  private cameraMove = 0;
  private lastFrame = 0;
  private maxPixelRatio = 2;
  private slowness = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.32;
    pmrem.dispose();
    this.scene.fog = new THREE.Fog('#8a4a7d', 40, 130);

    this.scene.add(new THREE.HemisphereLight('#b9a6ff', '#6b4a35', 1.0));
    this.sun = new THREE.DirectionalLight('#ffdcae', 2.7);
    this.sun.position.set(-7, 17, 7);
    this.sun.target.position.set(0, 0, -3);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.radius = 4;
    this.sun.shadow.normalBias = 0.03;
    this.sun.shadow.bias = -0.0005;
    const c = this.sun.shadow.camera;
    c.left = -13; c.right = 13; c.top = 15; c.bottom = -13; c.near = 1; c.far = 45;
    this.scene.add(this.sun, this.sun.target);

    window.addEventListener('resize', () => this.resize());
    this.resize();
    this.renderer.setAnimationLoop((ms) => this.frame(ms));
  }

  onUpdate(fn: (dt: number, time: number) => void) {
    this.updaters.push(fn);
  }

  tween(dur: number, fn: (k: number) => void, easing: Ease = ease.inOut): Promise<void> {
    fn(easing(0));
    return new Promise((done) => this.tweens.push({ t: 0, dur, fn, easing, done }));
  }

  wait(dur: number) {
    return this.tween(dur, () => {});
  }

  /** 処理落ちが続く端末では、解像度を段階的に下げて動きの滑らかさを優先する */
  private adaptResolution(frameMs: number) {
    if (frameMs > 250 || this.maxPixelRatio <= 1) return; // タブ復帰直後などは無視
    this.slowness = Math.max(0, this.slowness + (frameMs > 26 ? 1 : -1));
    if (this.slowness < 60) return;
    this.slowness = 0;
    this.maxPixelRatio = Math.max(1, Math.min(this.maxPixelRatio, window.devicePixelRatio) - 0.5);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, this.maxPixelRatio));
  }

  private frame(ms: number) {
    this.adaptResolution(ms - this.lastFrame);
    const dt = Math.min((ms - this.lastFrame) / 1000, 0.1) * this.timeScale;
    this.lastFrame = ms;
    this.time += dt;
    for (const tw of [...this.tweens]) {
      tw.t += dt;
      const k = Math.min(tw.t / tw.dur, 1);
      tw.fn(tw.easing(k));
      if (k >= 1) {
        this.tweens.splice(this.tweens.indexOf(tw), 1);
        tw.done();
      }
    }
    for (const u of this.updaters) u(dt, this.time);
    this.renderer.render(this.scene, this.camera);
  }

  private resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, this.maxPixelRatio));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (this.shot) this.cutTo(this.shot);
  }

  cutTo(shot: Shot) {
    this.cameraMove++;
    this.shot = shot;
    const pose = this.solve(shot);
    this.camera.position.copy(pose.position);
    this.camera.quaternion.copy(pose.quaternion);
    this.camera.updateMatrixWorld();
  }

  moveTo(shot: Shot, dur: number): Promise<void> {
    const id = ++this.cameraMove;
    this.shot = shot;
    const p0 = this.camera.position.clone();
    const q0 = this.camera.quaternion.clone();
    const to = this.solve(shot);
    return this.tween(dur, (k) => {
      if (id !== this.cameraMove) return;
      this.camera.position.lerpVectors(p0, to.position, k);
      this.camera.quaternion.slerpQuaternions(q0, to.quaternion, k);
      this.camera.updateMatrixWorld();
    });
  }

  /** 点群の投影が矩形に収まるまで、距離と平行移動を反復で合わせる */
  private solve(shot: Shot) {
    const rect = shot.rect(this.camera.aspect, window.innerHeight);
    const quaternion = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(-THREE.MathUtils.degToRad(shot.pitch), THREE.MathUtils.degToRad(shot.yaw ?? 0), 0, 'YXZ'),
    );
    const inverse = quaternion.clone().invert();
    const pts = shot.points.map((p) => p.clone().applyQuaternion(inverse));
    const ty = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    const tx = ty * this.camera.aspect;
    const box = new THREE.Box3().setFromPoints(pts);
    const c = box.getCenter(new THREE.Vector3());
    c.z = box.max.z + 30;
    for (let i = 0; i < 60; i++) {
      let l = Infinity, r = -Infinity, b = Infinity, t = -Infinity;
      for (const p of pts) {
        const d = c.z - p.z;
        const x = (p.x - c.x) / (d * tx);
        const y = (p.y - c.y) / (d * ty);
        l = Math.min(l, x); r = Math.max(r, x);
        b = Math.min(b, y); t = Math.max(t, y);
      }
      const depth = c.z - (box.min.z + box.max.z) / 2;
      const scale = Math.max((r - l) / (rect.right - rect.left), (t - b) / (rect.top - rect.bottom));
      c.x += ((l + r) / 2 - (rect.left + rect.right) / 2) * depth * tx * 0.8;
      c.y += (shot.alignTop ? t - rect.top : (t + b) / 2 - (rect.top + rect.bottom) / 2) * depth * ty * 0.8;
      c.z = Math.max(box.max.z + 1, c.z + depth * (scale - 1) * 0.6);
    }
    return { position: c.applyQuaternion(quaternion), quaternion };
  }

  /** ワールド座標 → 画面座標 (CSS px) */
  toScreen(p: THREE.Vector3) {
    const v = p.clone().project(this.camera);
    return {
      x: ((v.x + 1) / 2) * window.innerWidth,
      y: ((1 - v.y) / 2) * window.innerHeight,
    };
  }
}
