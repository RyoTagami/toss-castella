import * as THREE from 'three';
import type { Vec2 } from '../logic/rules';
import type { Stage } from './stage';

const COUNT = 26;
const AREA = { x: 7.5, near: 10, far: -1.5 };
const COLORS = ['#fff3d6', '#ff6b5e', '#ffc44d'];

/** 焼き型の上を風に乗って飛んでいく紙吹雪。風向きと強さが、手元を見ていても分かる */
export class Confetti {
  private mesh: THREE.InstancedMesh;
  private bits = Array.from({ length: COUNT }, () => ({
    p: new THREE.Vector3(
      (Math.random() * 2 - 1) * AREA.x,
      1.2 + Math.random() * 1.8,
      THREE.MathUtils.lerp(AREA.far, AREA.near, Math.random()),
    ),
    spin: 2 + Math.random() * 4,
    phase: Math.random() * 6,
  }));
  private dummy = new THREE.Object3D();
  private size = 0;
  private wind: Vec2 | null = null;

  constructor(stage: Stage) {
    this.mesh = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(0.27, 0.18),
      new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }),
      COUNT,
    );
    for (let i = 0; i < COUNT; i++) this.mesh.setColorAt(i, new THREE.Color(COLORS[i % COLORS.length]));
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    stage.scene.add(this.mesh);
    stage.onUpdate((dt, t) => this.update(dt, t));
  }

  /** null で止めて消す。渡した風は、毎フレーム読み直す */
  setWind(wind: Vec2 | null) {
    this.wind = wind;
  }

  private update(dt: number, t: number) {
    this.size = THREE.MathUtils.clamp(this.size + (this.wind ? dt : -dt) * 2, 0, 1);
    this.mesh.visible = this.size > 0;
    if (!this.mesh.visible) return;
    const { x, near, far } = AREA;
    const wx = (this.wind?.x ?? 0) * 1.5;
    const wz = (this.wind?.z ?? 0) * 1.5;
    this.bits.forEach(({ p, spin, phase }, i) => {
      p.x += wx * dt;
      p.z += wz * dt;
      // 端まで飛んだら、風上から入り直す
      if (p.x > x) p.x -= x * 2;
      else if (p.x < -x) p.x += x * 2;
      if (p.z > near) p.z -= near - far;
      else if (p.z < far) p.z += near - far;
      this.dummy.position.set(p.x, p.y + Math.sin(t * 2 + phase) * 0.2, p.z);
      this.dummy.rotation.set(t * spin * 0.6 + phase, phase, t * spin * 0.3);
      this.dummy.scale.setScalar(this.size);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
