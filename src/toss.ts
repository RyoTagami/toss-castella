import * as THREE from 'three';
import { audio } from './audio';
import {
  COLS, TOTAL, holeX, lidZ, readFlick, resolveThrow, throwVector,
  type MissReason, type PointerSample, type ThrowResult,
} from './logic/rules';
import { LAWN_Y } from './scene/festival';
import { HOLE_R, plateHole, type Maker } from './scene/maker';
import { ease, type Stage } from './scene/stage';
import { ui } from './ui';

interface Grab {
  index: number;
  samples: PointerSample[];
}

/** カステラを投げる操作フェーズ。入力の受付から、最後の1個が着地するまで */
export class TossPhase {
  /** 蓋の穴 → 入っているカステラの番号 */
  readonly inLid = new Map<number, number>();
  readonly misses: Record<MissReason, number> = { over: 0, short: 0, side: 0, bump: 0 };
  left = TOTAL;
  private occupied = Array<boolean>(TOTAL).fill(false);
  private onPlate = new Set(Array.from({ length: TOTAL }, (_, i) => i));
  private grabs = new Map<number, Grab>();
  private flights: Promise<void>[] = [];
  private resting: THREE.Vector3[] = [];
  private startedAt = 0;
  private seconds = 0;
  private running = false;
  private finished!: () => void;
  private abort = new AbortController();

  constructor(private stage: Stage, private maker: Maker, private canvas: HTMLCanvasElement) {}

  /** 全部投げ終わるまで待ち、かかった秒数を返す */
  async run(): Promise<number> {
    const { signal } = this.abort;
    const c = this.canvas;
    c.addEventListener('pointerdown', (e) => this.down(e), { signal });
    c.addEventListener('pointermove', (e) => this.move(e), { signal });
    c.addEventListener('pointerup', (e) => this.up(e), { signal });
    c.addEventListener('pointercancel', (e) => this.up(e), { signal });
    this.startedAt = performance.now();
    this.running = true;
    await new Promise<void>((r) => (this.finished = r));
    this.abort.abort();
    return this.seconds;
  }

  async settled() {
    await Promise.all(this.flights);
  }

  /** 毎フレームのHUD更新用 */
  get elapsed() {
    return this.running ? (performance.now() - this.startedAt) / 1000 : this.seconds;
  }

  private cellPx(i: number) {
    const p = plateHole(i);
    const a = this.stage.toScreen(p);
    const b = this.stage.toScreen(p.setX(p.x + 1));
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  private pick(x: number, y: number) {
    let best = -1;
    let bestDistance = Infinity;
    for (const i of this.onPlate) {
      const s = this.stage.toScreen(plateHole(i));
      const d = Math.hypot(s.x - x, s.y - y) / this.cellPx(i);
      if (d < bestDistance) {
        best = i;
        bestDistance = d;
      }
    }
    return bestDistance < 0.85 ? best : -1;
  }

  private down(e: PointerEvent) {
    if (!this.running || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const index = this.pick(e.clientX, e.clientY);
    if (index < 0) return;
    this.canvas.setPointerCapture(e.pointerId);
    this.onPlate.delete(index);
    this.grabs.set(e.pointerId, { index, samples: [{ x: e.clientX, y: e.clientY, t: e.timeStamp }] });
    this.maker.castellas[index].position.y = 0.4;
    audio.grab();
  }

  private move(e: PointerEvent) {
    const g = this.grabs.get(e.pointerId);
    if (!g) return;
    // 1フレームにまとめられた途中の動きも使い、処理落ちしても速さを正しく読む
    const events = e.getCoalescedEvents?.() ?? [];
    for (const c of events.length ? events : [e]) {
      g.samples.push({ x: c.clientX, y: c.clientY, t: c.timeStamp });
    }
    if (g.samples.length > 60) g.samples.splice(1, g.samples.length - 60);
    // 指に少しだけついてくる
    const cell = this.cellPx(g.index);
    const first = g.samples[0];
    const home = plateHole(g.index);
    const dx = THREE.MathUtils.clamp((e.clientX - first.x) / cell, -0.6, 0.6);
    const dz = THREE.MathUtils.clamp((e.clientY - first.y) / cell, -1.2, 0.5);
    this.maker.castellas[g.index].position.set(home.x + dx, 0.5 - dz * 0.3, home.z + dz);
  }

  private up(e: PointerEvent) {
    const g = this.grabs.get(e.pointerId);
    if (!g) return;
    this.grabs.delete(e.pointerId);
    const last = g.samples[g.samples.length - 1];
    if (e.type === 'pointerup' && (last.x !== e.clientX || last.y !== e.clientY)) {
      g.samples.push({ x: e.clientX, y: e.clientY, t: e.timeStamp });
    }
    const flick = readFlick(g.samples, e.timeStamp);
    const at = this.stage.toScreen(this.maker.castellas[g.index].position);
    if (!flick) {
      audio.fizzle();
      ui.popText('上へシュッ！', at.x, at.y, true);
      const mesh = this.maker.castellas[g.index];
      const from = mesh.position.clone();
      const home = plateHole(g.index);
      this.onPlate.add(g.index);
      void this.stage.tween(0.16, (k) => {
        // すぐつかみ直されたら、戻る動きは打ち切る
        if (this.onPlate.has(g.index)) mesh.position.lerpVectors(from, home, k);
      });
      return;
    }

    const home = plateHole(g.index);
    const v = throwVector(flick, this.cellPx(g.index));
    const result = resolveThrow(home, v, this.occupied);
    if (result.hole !== null) this.inLid.set(result.hole, g.index);
    if (result.miss) this.misses[result.miss]++;
    audio.toss(TOTAL - this.left);
    ui.popText('ぽいっ', at.x, at.y);
    this.flights.push(this.fly(g.index, result));

    if (--this.left === 0) {
      this.seconds = this.elapsed;
      this.running = false;
      this.finished();
    }
  }

  private async arc(mesh: THREE.Mesh, to: THREE.Vector3, height: number, dur: number, spins: number) {
    const from = mesh.position.clone();
    const q0 = mesh.quaternion.clone();
    const dir = to.clone().sub(from).setY(0).normalize();
    const axis = new THREE.Vector3(dir.z, 0, -dir.x);
    const q = new THREE.Quaternion();
    await this.stage.tween(dur, (k) => {
      mesh.position.lerpVectors(from, to, k);
      mesh.position.y += 4 * height * k * (1 - k);
      mesh.quaternion.copy(q.setFromAxisAngle(axis, spins * Math.PI * 2 * k)).multiply(q0);
    }, ease.linear);
  }

  private async fly(index: number, r: ThrowResult) {
    const mesh = this.maker.castellas[index];
    const land = new THREE.Vector3(r.landing.x, 0.35, r.landing.z);

    if (r.hole !== null) {
      const hole = new THREE.Vector3(holeX(r.hole % COLS), 0, lidZ(Math.floor(r.hole / COLS)));
      await this.arc(mesh, land, 3, 0.55, 2);
      await this.arc(mesh, hole, 0.35, 0.2, 0.5);
      mesh.rotation.set(0, index, 0);
      return;
    }
    const rest = this.restingPlace(r.landing);
    if (r.miss === 'over' || r.miss === 'side') {
      await this.arc(mesh, rest, 3.6, 0.8, 3);
    } else {
      // ちょうつがいや先客に当たって、大きくはねる
      if (r.miss === 'bump') land.y = 0.75;
      await this.arc(mesh, land, 2.4, 0.45, 1.5);
      await this.arc(mesh, rest, 3.4, 0.75, 2.5);
    }
    const roll = rest.clone().add(new THREE.Vector3(0, 0, -0.45));
    await this.arc(mesh, roll, 0.45, 0.25, 0.4);
  }

  /** 失敗したカステラは、必ず蓋の後ろの芝生に転がる */
  private restingPlace(landing: { x: number; z: number }) {
    const p = new THREE.Vector3();
    for (let tries = 0; tries < 40; tries++) {
      p.set(
        THREE.MathUtils.clamp(landing.x * 1.1, -3.6, 3.6) + (Math.random() - 0.5) * 2.4,
        LAWN_Y + HOLE_R * 0.92,
        THREE.MathUtils.clamp(landing.z - 1.5, -12.6, -10.9) + (Math.random() - 0.5) * 1.8,
      );
      if (this.resting.every((o) => o.distanceTo(p) > 0.95)) break;
    }
    this.resting.push(p);
    return p.clone();
  }
}
