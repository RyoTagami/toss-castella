import * as THREE from 'three';
import { audio } from './audio';
import {
  LID, RIM, STUCK_BOOST, TIME_LIMIT, TOTAL, flickDirection, readFlick, resolveThrow, throwVector,
  type Flick, type MissReason, type PointerSample, type ThrowResult, type Vec2,
} from './logic/rules';
import { LAWN_Y } from './scene/festival';
import { FRONT_Z, HOLE_R, deckY, lidSurfaceY, type Maker } from './scene/maker';
import { COUNTER_Y } from './scene/props';
import { ease, type Stage } from './scene/stage';
import { ui } from './ui';

/** 手前のテーブルにある、うちわ (面と柄) と小皿の [x, z, 半径] */
const TABLE_PROPS = [[-2.6, 13.2, 1.75], [-1.2, 15.7, 1.2], [2.7, 13.4, 1.5]] as const;

/** カステラが転がる芝生の、左右の端 */
const LAWN_SIDE = 11;

/** 横へのスワイプで落ちる場所。速いほど遠く、斜め上なら奥、斜め下なら手前になる */
function sideLanding(fromX: number, flick: Flick): Vec2 {
  const speed = Math.hypot(flick.vx, flick.up);
  const far = THREE.MathUtils.clamp(6.5 + speed / 700 + (Math.sign(flick.vx) * fromX) / 4, 7, 10);
  return { x: Math.sign(flick.vx) * far, z: -4 - (flick.up / speed) * 6 };
}

interface Grab {
  index: number;
  samples: PointerSample[];
}

/** カステラを投げる操作フェーズ。入力の受付から、最後の1個が着地するまで */
export class TossPhase {
  /** 蓋に入ったカステラ */
  readonly inLid: { index: number; rest: THREE.Vector3 }[] = [];
  readonly misses: Record<MissReason, number> = { over: 0, short: 0, side: 0, rim: 0, down: 0 };
  left = TOTAL;
  private onPlate = new Set(Array.from({ length: TOTAL }, (_, i) => i));
  private grabs = new Map<number, Grab>();
  private flights: Promise<void>[] = [];
  /** こぼれたカステラの、最後に止まった場所 */
  readonly resting: THREE.Vector3[] = [];
  private startedAt = 0;
  private seconds = 0;
  private running = false;
  private finished!: () => void;
  private abort = new AbortController();

  constructor(private stage: Stage, private maker: Maker, private canvas: HTMLCanvasElement) {}

  /** 全部投げ終わるか、制限時間が来るまで待ち、かかった秒数を返す */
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
    return this.running ? Math.min(TIME_LIMIT, (performance.now() - this.startedAt) / 1000) : this.seconds;
  }

  /** 制限時間が来ていたら、そこで終わりにする。つかんでいたカステラは型に戻す */
  checkTime() {
    if (!this.running || this.elapsed < TIME_LIMIT) return;
    this.seconds = TIME_LIMIT;
    this.running = false;
    for (const { index } of this.grabs.values()) this.putBack(index);
    this.grabs.clear();
    this.finished();
  }

  private putBack(index: number) {
    const mesh = this.maker.castellas[index];
    const from = mesh.position.clone();
    const home = this.maker.home(index);
    this.onPlate.add(index);
    void this.stage.tween(0.16, (k) => {
      // すぐつかみ直されたら、戻る動きは打ち切る
      if (this.onPlate.has(index)) mesh.position.lerpVectors(from, home, k);
    });
  }

  /** 投げ残して、まだ型にあるカステラの場所 */
  leftovers() {
    return [...this.onPlate].map((i) => this.maker.home(i));
  }

  private cellPx(i: number) {
    const p = this.maker.home(i);
    const a = this.stage.toScreen(p);
    const b = this.stage.toScreen(p.setX(p.x + 1));
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  private pick(x: number, y: number) {
    let best = -1;
    let bestDistance = Infinity;
    for (const i of this.onPlate) {
      const s = this.stage.toScreen(this.maker.home(i));
      const d = Math.hypot(s.x - x, s.y - y) / this.cellPx(i);
      if (d < bestDistance) {
        best = i;
        bestDistance = d;
      }
    }
    return bestDistance < 1.1 ? best : -1;
  }

  private down(e: PointerEvent) {
    if (!this.running || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const index = this.pick(e.clientX, e.clientY);
    if (index < 0) return;
    this.canvas.setPointerCapture(e.pointerId);
    this.onPlate.delete(index);
    this.grabs.set(e.pointerId, { index, samples: [{ x: e.clientX, y: e.clientY, t: e.timeStamp }] });
    this.maker.castellas[index].position.y += 0.4;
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
    const home = this.maker.home(g.index);
    const dx = THREE.MathUtils.clamp((e.clientX - first.x) / cell, -0.6, 0.6);
    const dz = THREE.MathUtils.clamp((e.clientY - first.y) / cell, -1.2, 1);
    this.maker.castellas[g.index].position.set(home.x + dx, home.y + 0.5 + Math.abs(dz) * 0.3, home.z + dz);
  }

  private up(e: PointerEvent) {
    this.checkTime();
    const g = this.grabs.get(e.pointerId);
    if (!g) return;
    this.grabs.delete(e.pointerId);
    const last = g.samples[g.samples.length - 1];
    if (e.type === 'pointerup' && (last.x !== e.clientX || last.y !== e.clientY)) {
      g.samples.push({ x: e.clientX, y: e.clientY, t: e.timeStamp });
    }
    // OSの操作などで中断された場合は、投げずに元へ戻す
    const flick = e.type === 'pointerup' ? readFlick(g.samples, e.timeStamp) : null;
    const at = this.stage.toScreen(this.maker.castellas[g.index].position);
    if (!flick) {
      audio.fizzle();
      ui.popText('上へシュッ！', at.x, at.y, true);
      this.putBack(g.index);
      return;
    }

    const home = this.maker.home(g.index);
    const direction = flickDirection(flick);
    const sign = Math.sign(flick.vx) || 1;
    const result: ThrowResult =
      direction === 'up' ? resolveThrow(home, throwVector(flick, this.cellPx(g.index), this.maker.stuck.has(g.index) ? STUCK_BOOST : 1))
      : direction === 'side' ? { landing: sideLanding(home.x, flick), miss: 'side' }
      : { landing: { x: home.x + (flick.vx / Math.abs(flick.up)) * 4, z: 9 }, miss: 'down' };
    if (result.miss) this.misses[result.miss]++;
    audio.toss(TOTAL - this.left);
    ui.popText(direction === 'down' ? 'ぽろっ' : 'ぽいっ', at.x, at.y);
    this.flights.push(direction === 'side' ? this.flySideways(g.index, result, sign) : this.fly(g.index, result));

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

    if (!r.miss) {
      land.y = lidSurfaceY(land.z) + HOLE_R;
      const rest = this.lidPlace(land);
      this.inLid.push({ index, rest });
      await this.arc(mesh, land, 3, 0.55, 2);
      await this.arc(mesh, rest, 0.4, 0.28, 0.35);
      return;
    }
    if (r.miss === 'down') {
      if (mesh.position.z < 5) {
        await this.arc(mesh, this.onDeck(r.landing.x, 5.4), 1.1, 0.36, 0.9);
        audio.bump(true);
      }
      await this.dropOnTable(mesh, r.landing.x);
      return;
    }
    if (r.miss === 'short') {
      await this.bounceBack(mesh, r.landing);
      return;
    }
    const rest = this.lawnPlace(r.landing);
    if (r.miss === 'over' || r.miss === 'side') {
      await this.arc(mesh, rest, 3.6, 0.8, 3);
    } else {
      // 蓋のふちに当たって、大きくはねる
      await this.arc(mesh, land, 2.4, 0.45, 1.5);
      await this.arc(mesh, rest, 3.4, 0.75, 2.5);
    }
    await this.rollOnLawn(mesh, rest);
  }

  private async rollOnLawn(mesh: THREE.Mesh, rest: THREE.Vector3) {
    // 飛んできた勢いのまま、外側へ少し転がる
    const outward = new THREE.Vector3(rest.x, 0, rest.z).normalize();
    const roll = rest.clone().addScaledVector(outward, 0.45);
    await this.arc(mesh, roll, 0.45, 0.25, 0.4);
  }

  /** 横へのスワイプ: 真横へ飛び出し、弧を描いて芝生へ落ちる */
  private async flySideways(index: number, r: ThrowResult, sign: number) {
    const mesh = this.maker.castellas[index];
    const from = mesh.position.clone();
    const rest = this.lawnPlace(r.landing);
    const curve = new THREE.CubicBezierCurve3(
      from,
      new THREE.Vector3(from.x + sign * 5, 4, from.z - 0.5),
      new THREE.Vector3(rest.x, 4.5, rest.z + 1),
      rest,
    );
    const q0 = mesh.quaternion.clone();
    const q = new THREE.Quaternion();
    const axis = new THREE.Vector3(0, 0, -sign);
    await this.stage.tween(1, (k) => {
      curve.getPoint(k, mesh.position);
      mesh.quaternion.copy(q.setFromAxisAngle(axis, k * Math.PI * 7)).multiply(q0);
    }, ease.linear);
    await this.rollOnLawn(mesh, rest);
  }

  /** 届かなかった: ちょうつがいにコツンと当たって手前へはね返り、テーブルに転がり落ちる */
  private async bounceBack(mesh: THREE.Mesh, landing: { x: number; z: number }) {
    const x = THREE.MathUtils.clamp(landing.x, -5, 5);
    if (landing.z > 1) {
      // かなり弱いときは、型の上で一度はずむ
      await this.arc(mesh, this.onDeck(x, landing.z), 1.3, 0.32, 0.8);
      audio.bump(true);
    }
    if (landing.z < 2.5) {
      await this.arc(mesh, new THREE.Vector3(x, 0.5, 0.45), landing.z > 1 ? 0.7 : 1.9, landing.z > 1 ? 0.24 : 0.42, 1);
      audio.bump(true);
    }
    const drift = (Math.random() - 0.5) * 1.2;
    if (mesh.position.z < 5) {
      // 開いた上型の上で、もう一度はずむ
      await this.arc(mesh, this.onDeck(x + drift * 0.6, 5.6), 1.6, 0.46, 1.1);
      audio.bump(true);
    }
    await this.dropOnTable(mesh, x + drift);
  }

  /** 型の上に乗る位置。まだ残っているカステラの頭にめりこまない高さにする */
  private onDeck(x: number, z: number) {
    const crowded = [...this.onPlate].some((i) => {
      const h = this.maker.home(i);
      return Math.hypot(h.x - x, h.z - z) < HOLE_R * 2;
    });
    return new THREE.Vector3(THREE.MathUtils.clamp(x, -5, 5), deckY(z) + HOLE_R + (crowded ? 0.36 : 0), z);
  }

  /** 上型の先端を越えて、テーブルに落ちる */
  private async dropOnTable(mesh: THREE.Mesh, x: number) {
    const rest = this.tablePlace(x);
    const hit = rest.clone().setZ(rest.z - 0.7);
    const from = mesh.position;
    // 先端の真上で、カステラの下側が型に触れない高さになる放物線を求める
    const edgeZ = FRONT_Z + HOLE_R * 0.6;
    const k = (edgeZ - from.z) / (hit.z - from.z);
    const clearance = deckY(FRONT_Z) + HOLE_R + 0.12;
    const height = Math.max(0.9, (clearance - (from.y + (hit.y - from.y) * k)) / (4 * k * (1 - k)));
    await this.arc(mesh, hit, height, 0.36 * Math.sqrt(height) + 0.08, 1.4);
    audio.bump(false);
    await this.arc(mesh, rest, 0.45, 0.24, 0.4);
  }

  /** テーブル上の、小物や先客と重ならない場所 */
  private tablePlace(x: number) {
    const p = new THREE.Vector3();
    for (let tries = 0; tries < 60; tries++) {
      const spread = 1 + tries * 0.12; // 混んできたら、探す範囲を広げる
      p.set(
        THREE.MathUtils.clamp(x + (Math.random() - 0.5) * 2 * spread, -5, 5),
        COUNTER_Y + HOLE_R * 0.95,
        9.5 + Math.random() * Math.min(5, 1.2 * spread),
      );
      const clear = TABLE_PROPS.every(([px, pz, r]) => Math.hypot(p.x - px, p.z - pz) > r + HOLE_R);
      if (clear && this.resting.every((o) => o.distanceTo(p) > 0.95)) break;
    }
    this.resting.push(p);
    return p.clone();
  }

  /** 蓋のくぼみの底へ転がり、先客と重ならない所に落ち着く */
  private lidPlace(land: THREE.Vector3) {
    const center = (LID.front + LID.back) / 2;
    const at = new THREE.Vector3();
    for (let layer = 0; ; layer++) {
      const best = new THREE.Vector3();
      let bestCost = Infinity;
      for (let x = -5.1; x <= 5.1; x += 0.17) {
        for (let dz = -1.25; dz <= 1.25; dz += 0.25) {
          at.set(x, lidSurfaceY(center + dz) + HOLE_R * 0.95 + layer * 0.62, center + dz);
          const cost = Math.abs(x - land.x) + 0.45 * Math.abs(center + dz - land.z) + 0.3 * dz * dz;
          if (cost < bestCost && this.inLid.every((o) => o.rest.distanceTo(at) > HOLE_R * 1.95)) {
            best.copy(at);
            bestCost = cost;
          }
        }
      }
      if (bestCost < 4 || layer > 3) return best;
    }
  }

  /** 芝生の、先客と重ならない場所。落ちた向きに合わせて、メーカーの奥か左右になる */
  private lawnPlace(landing: Vec2) {
    // 本体の脇に落ちたものは横の芝生へ、それ以外は、蓋の陰に隠れない奥の芝生へ
    const beside = Math.abs(landing.x) > LID.halfWidth - RIM && landing.z > LID.back - 3;
    const x = beside
      ? Math.sign(landing.x) * THREE.MathUtils.clamp(Math.abs(landing.x) * 1.15, 8, LAWN_SIDE)
      : THREE.MathUtils.clamp(landing.x * 1.1, -LAWN_SIDE, LAWN_SIDE);
    const z = beside
      ? THREE.MathUtils.clamp(landing.z - 2, -9.5, -3)
      : THREE.MathUtils.clamp(landing.z - 4, -14, -11);
    const p = new THREE.Vector3();
    for (let tries = 0; tries < 60; tries++) {
      const spread = 1 + tries * 0.03; // 混んできたら、探す範囲を少し広げる
      p.set(
        x + (Math.random() - 0.5) * (beside ? 1.2 : 2.2) * spread,
        LAWN_Y + HOLE_R * 1.9, // 草の上にのる高さ
        z + (Math.random() - 0.5) * 1.8 * spread,
      );
      if (this.resting.every((o) => o.distanceTo(p) > 0.95)) break;
    }
    this.resting.push(p);
    return p.clone();
  }
}
