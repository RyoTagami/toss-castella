import type { Vec2 } from './rules';

/** 風が次に変わるまでの時間 (秒) */
const HOLD: [number, number] = [4.5, 7.5];
/** 変わる何秒前に合図を出すか */
export const WARNING = 1.2;
const BLEND = 0.8;
const MAX_SPEED = 6;
const CALM_CHANCE = 0.15;

/**
 * 「むずかしい」モードの風。数秒ごとに向きと強さが変わり、少し前に合図がある。
 * 表示にも飛び方にも同じ current を使い、見えている風と実際の風がずれないようにする。
 */
export class Wind {
  /** カステラが流される向きと風速 (m/s)。x>0 は右へ、z<0 は奥へ (追い風) */
  readonly current: Vec2;
  private from: Vec2;
  private to: Vec2;
  private blend = 1;
  private wait: number;
  private warned = false;

  constructor(private onWarning: () => void = () => {}, private random: () => number = Math.random) {
    // 最初の風は、ほどほどの強さにする
    this.current = this.vector(2 + this.random() * 1.5);
    this.from = this.to = { ...this.current };
    this.wait = this.nextWait();
  }

  get speed() {
    return Math.hypot(this.current.x, this.current.z);
  }

  /** もうすぐ変わる、または変わっている最中 */
  get changing() {
    return this.warned || this.blend < 1;
  }

  update(dt: number) {
    if (this.blend < 1) {
      this.blend = Math.min(1, this.blend + dt / BLEND);
      const k = this.blend * this.blend * (3 - 2 * this.blend);
      this.current.x = this.from.x + (this.to.x - this.from.x) * k;
      this.current.z = this.from.z + (this.to.z - this.from.z) * k;
    }
    this.wait -= dt;
    if (!this.warned && this.wait <= WARNING) {
      this.warned = true;
      this.onWarning();
    }
    if (this.wait <= 0) {
      this.warned = false;
      this.from = { ...this.current };
      this.to = this.next();
      this.blend = 0;
      this.wait = this.nextWait();
    }
  }

  private nextWait() {
    return HOLD[0] + this.random() * (HOLD[1] - HOLD[0]);
  }

  private vector(speed: number): Vec2 {
    const angle = this.random() * Math.PI * 2;
    return { x: Math.cos(angle) * speed, z: Math.sin(angle) * speed };
  }

  /** 変わったことがはっきり分かるよう、今の風と十分に違う風を選ぶ */
  private next(): Vec2 {
    let v = this.vector(0.3);
    if (this.speed > 2.5 && this.random() < CALM_CHANCE) return v;
    for (let i = 0; i < 20; i++) {
      v = this.vector(1.8 + this.random() * (MAX_SPEED - 1.8));
      if (Math.hypot(v.x - this.current.x, v.z - this.current.z) > 3) break;
    }
    return v;
  }
}
