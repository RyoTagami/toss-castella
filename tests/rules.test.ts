import { describe, expect, it } from 'vitest';
import {
  COLS, IDEAL_DISTANCE, STUCK_BOOST, TOTAL, burnTimes, calcScore, holeX, plateZ, flickDirection, readFlick, resolveThrow, throwVector, windDrift,
} from '../src/logic/rules';
import { WARNING, Wind } from '../src/logic/wind';

const origin = (i: number) => ({ x: holeX(i % COLS), z: plateZ(Math.floor(i / COLS)) });

describe('readFlick', () => {
  const stroke = (dx: number, dy: number, ms: number) =>
    Array.from({ length: 6 }, (_, i) => ({ x: (dx * i) / 5, y: 500 - (dy * i) / 5, t: (ms * i) / 5 }));

  it('上フリックの速度を読む', () => {
    const f = readFlick(stroke(0, 140, 100), 105)!;
    expect(f.up).toBeCloseTo(1400, 0);
    expect(f.vx).toBeCloseTo(0);
  });
  it('タップ・止めてから離した場合は投げない', () => {
    expect(readFlick([{ x: 0, y: 0, t: 0 }], 10)).toBeNull();
    expect(readFlick(stroke(0, 5, 100), 105)).toBeNull();
    expect(readFlick(stroke(20, 0, 100), 105)).toBeNull();
    expect(readFlick(stroke(0, 140, 100), 300)).toBeNull();
  });
  it('上・横・下を区別する', () => {
    const dir = (dx: number, dy: number) => flickDirection(readFlick(stroke(dx, dy, 100), 105)!);
    expect(dir(0, 140)).toBe('up');
    expect(dir(-90, 100)).toBe('up');
    expect(dir(140, 0)).toBe('side');
    expect(dir(-140, -30)).toBe('side');
    expect(dir(0, -140)).toBe('down');
    expect(dir(60, -140)).toBe('down');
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
    for (let i = 0; i < TOTAL; i++) {
      expect(resolveThrow(origin(i), { x: 0, z: -IDEAL_DISTANCE }).miss).toBeNull();
    }
  });
  it('上型にくっついた分も、普通〜強めのスワイプで届く', () => {
    const hit = (z: number, power: number) =>
      resolveThrow({ x: 0, z }, throwVector({ vx: 0, up: 1400 * power }, 60, STUCK_BOOST)).miss;
    expect(hit(4.6, 1)).toBeNull();
    for (const z of [4.6, 5.6, 6.6]) expect(hit(z, 1.6)).toBeNull();
  });
  it('飛びすぎ・届かず・横それ・ふちを区別する', () => {
    const from = { x: 0, z: 2 };
    expect(resolveThrow(from, { x: 0, z: -8 }).miss).toBe('over');
    expect(resolveThrow(from, { x: 0, z: -1 }).miss).toBe('short');
    expect(resolveThrow(from, { x: 7, z: -4 }).miss).toBe('side');
    expect(resolveThrow(from, { x: 0, z: -6.4 }).miss).toBe('rim');
    expect(resolveThrow(from, { x: 0, z: -2.2 }).miss).toBe('rim');
  });

  it('力加減のばらつきに応じて成功数が変わる (難易度の目安)', () => {
    let seed = 1;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const gauss = () => Math.sqrt(-2 * Math.log(rand())) * Math.cos(2 * Math.PI * rand());
    const average = (speedSd: number, angleSd: number, bias = 1) => {
      let sum = 0;
      for (let n = 0; n < 300; n++) {
        for (let i = 0; i < TOTAL; i++) {
          const speed = 1400 * bias * Math.exp(gauss() * speedSd);
          const a = gauss() * angleSd;
          const v = throwVector({ vx: Math.sin(a) * speed, up: Math.cos(a) * speed }, 60);
          if (!resolveThrow(origin(i), v).miss) sum++;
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

describe('むずかしいモード', () => {
  const blow = (v: { x: number; z: number }, wind: { x: number; z: number }) => {
    const d = windDrift(v, wind);
    return { x: v.x + d.x, z: v.z + d.z };
  };
  const straight = { x: 0, z: -IDEAL_DISTANCE };

  it('風の向きに流され、追い風で伸び、向かい風で縮む', () => {
    expect(windDrift(straight, { x: 3, z: 0 }).x).toBeGreaterThan(1);
    expect(blow(straight, { x: 0, z: -3 }).z).toBeLessThan(straight.z);
    expect(blow(straight, { x: 0, z: 3 }).z).toBeGreaterThan(straight.z);
  });
  it('強い横風では風下の端が外れるが、風上を狙えば入る', () => {
    const from = { x: 4.5, z: 2.3 };
    const wind = { x: 5, z: 0 };
    expect(resolveThrow(from, blow(straight, wind)).miss).not.toBeNull();
    expect(resolveThrow(from, blow({ x: -3, z: straight.z }, wind)).miss).toBeNull();
  });
  it('こげる時刻は1個ずつ違う', () => {
    const t = burnTimes();
    expect(new Set(t).size).toBe(TOTAL);
    expect(Math.min(...t)).toBeGreaterThan(5);
  });
  it('こげた分は半分の点になり、パーフェクトにならない', () => {
    const s = calcScore(TOTAL, 60, 'hard', 4);
    expect(s.total).toBe(2800);
    expect(calcScore(TOTAL, 60, 'hard').total).toBe(4000);
  });
  it('風は合図のあとで変わり、強くなりすぎない', () => {
    let now = 0;
    let warnedAt = -1;
    const wind = new Wind(() => (warnedAt = now));
    let last = { ...wind.current };
    let changes = 0;
    for (; now < 300; now += 0.05) {
      wind.update(0.05);
      expect(wind.speed).toBeLessThanOrEqual(6.01);
      const moved = Math.hypot(wind.current.x - last.x, wind.current.z - last.z);
      if (moved > 0) {
        expect(now - warnedAt).toBeLessThan(WARNING + 1);
        changes++;
      }
      last = { ...wind.current };
    }
    expect(changes).toBeGreaterThan(100);
  });
});
