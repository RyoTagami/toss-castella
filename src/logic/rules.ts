/**
 * ゲームルール (描画に依存しない純粋なロジック)。
 *
 * 座標系: ワールド座標の1単位 = 穴1マス。蓋のちょうつがいが z=0。
 * 焼き型は z>0、奥に開いた蓋 (穴のない、カーブしたステンレスの受け) は z<0。
 */
export const COLS = 10;
export const ROWS = 3;
export const TOTAL = COLS * ROWS;

export const holeX = (col: number) => col - (COLS - 1) / 2;
/** 焼き型の穴。row 0 がちょうつがい側 */
export const plateZ = (row: number) => 1.3 + row;

export type Mode = 'easy' | 'hard';

/** 型を開いたとき、カステラが上型のほうにくっついてくる確率 (1個ごと) */
export const STUCK_CHANCE: Record<Mode, number> = { easy: 0.1, hard: 0.3 };
/** 上型は蓋から遠いので、同じ強さでも少し遠くまで飛ぶようにする */
export const STUCK_BOOST = 1.35;

/** 開いた蓋の内側の範囲 */
export const LID = { front: -0.15, back: -4.45, halfWidth: 5.6 };

/** この距離だけまっすぐ投げると、まん中の列が蓋の中央に落ちる */
export const IDEAL_DISTANCE = 4.6;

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
/** 横や下は、指がすべっただけで失敗にならないよう少し厳しめにする */
const MIN_STRAY_TRAVEL_PX = 24;
const MIN_SPEED = 170;

/** 指の軌跡からフリックを読み取る。動きが小さい・止めてから離した場合は null */
export function readFlick(samples: PointerSample[], releasedAt: number): Flick | null {
  const last = samples[samples.length - 1];
  if (!last || samples.length < 2 || releasedAt - last.t > HOLD_MS) return null;
  let i = samples.length - 1;
  while (i > 0 && last.t - samples[i - 1].t <= SAMPLE_WINDOW_MS) i--;
  if (i === samples.length - 1) i--;
  const first = samples[i];
  const dt = Math.max(last.t - first.t, 8) / 1000;
  const flick = { vx: (last.x - first.x) / dt, up: (first.y - last.y) / dt };
  const minTravel = flickDirection(flick) === 'up' ? MIN_TRAVEL_PX : MIN_STRAY_TRAVEL_PX;
  if (Math.hypot(last.x - first.x, last.y - first.y) < minTravel) return null;
  if (Math.hypot(flick.vx, flick.up) < MIN_SPEED) return null;
  return flick;
}

/** 真上から左右60度までが「上」、120度より先が「下」、その間が「横」 */
export function flickDirection(flick: Flick): 'up' | 'side' | 'down' {
  const angle = Math.abs(Math.atan2(flick.vx, flick.up));
  return angle <= Math.PI / 3 ? 'up' : angle <= (Math.PI * 2) / 3 ? 'side' : 'down';
}

const REFERENCE_SPEED = 1400;
const REFERENCE_CELL_PX = 60;

export interface Vec2 {
  x: number;
  z: number;
}

/**
 * 上向きのフリック → 飛ぶ量 (マス)。人の力加減のばらつきを吸収するため、
 * 速さは指数で圧縮し、横ずれも弱める。cellPx は画面上の1マスの大きさ。
 */
export function throwVector(flick: Flick, cellPx: number, boost = 1): Vec2 {
  const speed = Math.hypot(flick.vx, flick.up);
  const reference = REFERENCE_SPEED * Math.pow(cellPx / REFERENCE_CELL_PX, 0.35);
  const distance = Math.min(IDEAL_DISTANCE * boost * Math.pow(speed / reference, 0.6), 13);
  const angle = Math.max(-1, Math.min(1, Math.atan2(flick.vx, flick.up) * 0.8));
  return { x: Math.sin(angle) * distance, z: -Math.cos(angle) * distance };
}

/** 風速1m/sで、標準の距離を飛ぶ間に流される量 (マス) */
const DRIFT = { x: 0.55, z: 0.35 };

/** 風に流される量。遠くまで飛ぶほど長く風を受ける */
export function windDrift(v: Vec2, wind: Vec2): Vec2 {
  const airtime = Math.max(0.6, Math.min(1.8, Math.hypot(v.x, v.z) / IDEAL_DISTANCE));
  return { x: wind.x * DRIFT.x * airtime, z: wind.z * DRIFT.z * airtime };
}

/** 最初の1個と最後の1個がこげる時刻 (秒) */
const BURN = { first: 9, last: 34 };
/** こげる何秒前から色が濃くなり始めるか */
export const BROWNING = 7;

/** 「むずかしい」モードで、カステラが1個ずつこげる時刻。順番はばらばら */
export function burnTimes(random: () => number = Math.random): number[] {
  const step = (BURN.last - BURN.first) / (TOTAL - 1);
  const times = Array.from({ length: TOTAL }, (_, i) => BURN.first + i * step);
  for (let i = TOTAL - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [times[i], times[j]] = [times[j], times[i]];
  }
  return times;
}

export type MissReason = 'over' | 'short' | 'side' | 'rim' | 'down';

export interface ThrowResult {
  /** 最初に落ちる地点 */
  landing: Vec2;
  /** 失敗の理由。蓋の中に入れば null */
  miss: MissReason | null;
}

/** 蓋のふちに当たって、はね返される幅 */
const RIM = 0.42;

/** 着地点から成否を判定する */
export function resolveThrow(from: Vec2, v: Vec2): ThrowResult {
  const landing = { x: from.x + v.x, z: from.z + v.z };
  // 蓋の内側なら正、外側なら負になる、各辺までの距離
  const front = LID.front - landing.z;
  const back = landing.z - LID.back;
  const side = LID.halfWidth - Math.abs(landing.x);
  const miss: MissReason | null =
    front < 0 ? 'short'
    : back < 0 ? 'over'
    : side < 0 ? 'side'
    : Math.min(front, back, side) < RIM ? 'rim'
    : null;
  return { landing, miss };
}

export interface Score {
  success: number;
  seconds: number;
  /** 袋に入ったうち、こげていた個数 */
  burnt: number;
  countPoints: number;
  /** こげた分の減点 (0以下) */
  burntPoints: number;
  timePoints: number;
  perfectPoints: number;
  total: number;
  rank: string;
  /** 盛大に祝う成績か */
  great: boolean;
}

const TIME_LIMIT = 60;
/** 「むずかしい」は点が伸びにくいので、称号に必要な点を下げる */
const RANK_SCALE: Record<Mode, number> = { easy: 1, hard: 0.8 };

export function calcScore(success: number, seconds: number, mode: Mode = 'easy', burnt = 0): Score {
  const countPoints = success * 100;
  const burntPoints = burnt ? burnt * -50 : 0;
  // 雑に速く投げるだけでは稼げないよう、タイムボーナスは成功率に比例させる
  const timePoints = Math.round(
    Math.max(0, TIME_LIMIT - seconds) * 50 * (success / TOTAL),
  );
  const perfectPoints = success === TOTAL && !burnt ? 1000 : 0;
  const total = countPoints + burntPoints + timePoints + perfectPoints;
  const level = total / RANK_SCALE[mode];
  const rank =
    level >= 5800 ? '伝説のぽいぽい神'
    : level >= 4800 ? 'カステラ名人'
    : level >= 3800 ? '屋台の大将'
    : level >= 2800 ? '一人前の売り子'
    : level >= 1500 ? '見習い店員'
    : 'つまみ食い係';
  return { success, seconds, burnt, countPoints, burntPoints, timePoints, perfectPoints, total, rank, great: level >= 3800 };
}
