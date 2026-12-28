import { describe, expect, it } from 'vitest';
import {
  COLS, IDEAL_DISTANCE, TOTAL, calcScore, holeX, plateZ, readFlick, resolveThrow, throwVector,
} from '../src/logic/rules';

const origin = (i: number) => ({ x: holeX(i % COLS), z: plateZ(Math.floor(i / COLS)) });

describe('readFlick', () => {
  const stroke = (dx: number, dy: number, ms: number) =>
    Array.from({ length: 6 }, (_, i) => ({ x: (dx * i) / 5, y: 500 - (dy * i) / 5, t: (ms * i) / 5 }));

  it('上フリックの速度を読む', () => {
    const f = readFlick(stroke(0, 140, 100), 105)!;
    expect(f.up).toBeCloseTo(1400, 0);
    expect(f.vx).toBeCloseTo(0);
  });
  it('タップ・下向き・止めてから離した場合は投げない', () => {
    expect(readFlick([{ x: 0, y: 0, t: 0 }], 10)).toBeNull();
    expect(readFlick(stroke(0, 5, 100), 105)).toBeNull();
    expect(readFlick(stroke(0, -140, 100), 105)).toBeNull();
    expect(readFlick(stroke(0, 140, 100), 300)).toBeNull();
  });
  it('移動イベントが間引かれても読める', () => {
    expect(readFlick([{ x: 0, y: 300, t: 0 }, { x: 0, y: 100, t: 150 }], 155)).not.toBeNull();
  });
});

describe('throwVector', () => {
  it('強く振るほど遠く、右に振れば右へ飛ぶ', () => {
    const weak = throwVector({ vx: 0, up: 500 }, 60);
    const strong = throwVector({ vx: 300, up: 2500 }, 60);
    expect(-strong.z).toBeGreaterThan(-weak.z);
    expect(strong.x).toBeGreaterThan(0);
    expect(-throwVector({ vx: 0, up: 1400 }, 60).z).toBeCloseTo(IDEAL_DISTANCE);
  });
});

describe('resolveThrow', () => {
  it('理想の強さでまっすぐ投げ続ければ全部入る', () => {
    const occupied = Array<boolean>(TOTAL).fill(false);
    for (let i = 0; i < TOTAL; i++) {
      expect(resolveThrow(origin(i), { x: 0, z: -IDEAL_DISTANCE }, occupied).hole).not.toBeNull();
    }
    expect(occupied.every(Boolean)).toBe(true);
  });
  it('飛びすぎ・届かず・横それ・満杯を区別する', () => {
    const free = () => Array<boolean>(TOTAL).fill(false);
    expect(resolveThrow(origin(0), { x: 0, z: -14 }, free()).miss).toBe('over');
    expect(resolveThrow(origin(29), { x: 0, z: -3 }, free()).miss).toBe('short');
    expect(resolveThrow(origin(4), { x: 3, z: -5 }, free()).miss).toBe('side');
    expect(resolveThrow(origin(12), { x: 0, z: -7 }, Array<boolean>(TOTAL).fill(true)).miss).toBe('bump');
  });

  it('力加減のばらつきに応じて成功数が変わる (難易度の目安)', () => {
    let seed = 1;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const gauss = () => Math.sqrt(-2 * Math.log(rand())) * Math.cos(2 * Math.PI * rand());
    const average = (speedSd: number, angleSd: number, bias = 1) => {
      let sum = 0;
      for (let n = 0; n < 300; n++) {
        const occupied = Array<boolean>(TOTAL).fill(false);
        for (let i = TOTAL - 1; i >= 0; i--) {
          const speed = 1400 * bias * Math.exp(gauss() * speedSd);
          const a = gauss() * angleSd;
          const v = throwVector({ vx: Math.sin(a) * speed, up: Math.cos(a) * speed }, 60);
          if (resolveThrow(origin(i), v, occupied).hole !== null) sum++;
        }
      }
      return sum / 300;
    };
    const expert = average(0.1, 0.05);
    const normal = average(0.3, 0.15);
    const rough = average(0.5, 0.3, 1.8);
    expect(expert).toBeGreaterThan(27);
    expect(normal).toBeGreaterThan(18);
    expect(normal).toBeLessThan(expert);
    expect(rough).toBeLessThan(normal);
  });
});

describe('calcScore', () => {
  it('個数と速さの両方で伸び、0個なら0点', () => {
    expect(calcScore(0, 5).total).toBe(0);
    expect(calcScore(20, 20).total).toBeGreaterThan(calcScore(19, 20).total);
    expect(calcScore(20, 20).total).toBeGreaterThan(calcScore(20, 30).total);
    expect(calcScore(30, 20).total).toBe(3000 + 2000 + 1000);
    expect(calcScore(10, 999).timePoints).toBe(0);
  });
});
