/**
 * ゲームルール (描画に依存しない純粋なロジック)。
 *
 * 座標系: ワールド座標の1単位 = 穴1マス。ちょうつがいが z=0。
 * 手前のプレートは z>0、奥に開いた蓋は z<0 で、互いに鏡写しになる。
 */
export const COLS = 5;
export const ROWS = 6;
export const TOTAL = COLS * ROWS;

const ROW0 = 1.1;

/** この距離だけまっすぐ投げると、全カステラが蓋の穴にぴったり重なる */
export const IDEAL_DISTANCE = 7.2;

export const holeX = (col: number) => col - (COLS - 1) / 2;
export const plateZ = (row: number) => ROW0 + row;
/** 蓋の穴。row 0 がちょうつがい側 */
export const lidZ = (row: number) => -(ROW0 + row);

export interface PointerSample {
  x: number;
  y: number;
  /** ミリ秒 */
  t: number;
}

export interface Flick {
  /** 右向きの速度 (px/s) */
  vx: number;
  /** 上向きの速度 (px/s) */
  up: number;
}

const SAMPLE_WINDOW_MS = 90;
const HOLD_MS = 80;
const MIN_TRAVEL_PX = 16;
const MIN_UP_SPEED = 170;

/** 指の軌跡からフリックを読み取る。弱すぎる・上向きでない場合は null */
export function readFlick(samples: PointerSample[], releasedAt: number): Flick | null {
  const last = samples[samples.length - 1];
  if (!last || samples.length < 2 || releasedAt - last.t > HOLD_MS) return null;
  let i = samples.length - 1;
  while (i > 0 && last.t - samples[i - 1].t <= SAMPLE_WINDOW_MS) i--;
  if (i === samples.length - 1) i--;
  const first = samples[i];
  const dt = Math.max(last.t - first.t, 8) / 1000;
  const flick = { vx: (last.x - first.x) / dt, up: (first.y - last.y) / dt };
  if (first.y - last.y < MIN_TRAVEL_PX || flick.up < MIN_UP_SPEED) return null;
  return flick;
}

const REFERENCE_SPEED = 1400;
const REFERENCE_CELL_PX = 60;

export interface Vec2 {
  x: number;
  z: number;
}

/**
 * フリック → 飛ぶ量 (マス)。人の力加減のばらつきを吸収するため、
 * 速さは指数で圧縮し、横ずれも弱める。cellPx は画面上の1マスの大きさ。
 */
export function throwVector(flick: Flick, cellPx: number): Vec2 {
  const speed = Math.hypot(flick.vx, flick.up);
  const reference = REFERENCE_SPEED * Math.pow(cellPx / REFERENCE_CELL_PX, 0.35);
  const distance = Math.min(IDEAL_DISTANCE * Math.pow(speed / reference, 0.45), 15);
  const angle = Math.max(-1, Math.min(1, Math.atan2(flick.vx, flick.up) * 0.6));
  return { x: Math.sin(angle) * distance, z: -Math.cos(angle) * distance };
}

export type MissReason = 'over' | 'short' | 'side' | 'bump';

export interface ThrowResult {
  /** 最初に落ちる地点 */
  landing: Vec2;
  /** 収まった穴の番号 (row * COLS + col)。失敗なら null */
  hole: number | null;
  miss: MissReason | null;
}

const EDGE = 0.65;
/** 埋まった穴に落ちたとき、転がって届く空き穴までの距離 */
const ROLL_REACH = 1.2;

/** 着地点を判定する。成功した場合は occupied を更新する */
export function resolveThrow(from: Vec2, v: Vec2, occupied: boolean[]): ThrowResult {
  const landing = { x: from.x + v.x, z: from.z + v.z };
  const miss = (reason: MissReason): ThrowResult => ({ landing, hole: null, miss: reason });

  if (landing.z > lidZ(0) + EDGE) return miss('short');
  if (landing.z < lidZ(ROWS - 1) - EDGE) return miss('over');
  if (Math.abs(landing.x) > holeX(COLS - 1) + EDGE) return miss('side');

  let best = -1;
  let bestDistance = Infinity;
  for (let i = 0; i < TOTAL; i++) {
    if (occupied[i]) continue;
    const d = Math.hypot(
      holeX(i % COLS) - landing.x,
      lidZ(Math.floor(i / COLS)) - landing.z,
    );
    if (d < bestDistance) {
      best = i;
      bestDistance = d;
    }
  }
  if (bestDistance > ROLL_REACH) return miss('bump');
  occupied[best] = true;
  return { landing, hole: best, miss: null };
}

export interface Score {
  success: number;
  seconds: number;
  countPoints: number;
  timePoints: number;
  perfectPoints: number;
  total: number;
  rank: string;
}

const TIME_LIMIT = 60;

export function calcScore(success: number, seconds: number): Score {
  const countPoints = success * 100;
  // 雑に速く投げるだけでは稼げないよう、タイムボーナスは成功率に比例させる
  const timePoints = Math.round(
    Math.max(0, TIME_LIMIT - seconds) * 50 * (success / TOTAL),
  );
  const perfectPoints = success === TOTAL ? 1000 : 0;
  const total = countPoints + timePoints + perfectPoints;
  const rank =
    total >= 5800 ? '伝説のぽいぽい神'
    : total >= 4800 ? 'カステラ名人'
    : total >= 3800 ? '屋台の大将'
    : total >= 2800 ? '一人前の売り子'
    : total >= 1500 ? '見習い店員'
    : 'つまみ食い係';
  return { success, seconds, countPoints, timePoints, perfectPoints, total, rank };
}
