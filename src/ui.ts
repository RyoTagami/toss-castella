import type { MissReason, Score } from './logic/rules';

export type Screen = 'loading' | 'title' | 'intro' | 'howto' | 'play' | 'collect' | 'result';

const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

const MISS_LABEL: Record<MissReason, string> = {
  over: '飛びすぎ',
  short: '届かず',
  side: '横にそれた',
  rim: 'ふちではねた',
  down: '手前に落ちた',
};

export const ui = {
  el,

  show(screen: Screen) {
    document.body.dataset.screen = screen;
  },

  /** 音のボタンを、実際に音が出ているかに合わせる。waiting は、触れれば鳴る状態 */
  sound(on: boolean, waiting: boolean) {
    const b = el('btn-mute');
    b.classList.toggle('muted', !on);
    b.setAttribute('aria-label', on ? '音を消す' : '音を出す');
    el('sound-hint').classList.toggle('show', waiting);
  },

  skippable(on: boolean) {
    document.body.classList.toggle('skippable', on);
  },

  clicked(id: string): Promise<void> {
    return new Promise((r) => el(id).addEventListener('click', () => r(), { once: true }));
  },

  call(text: string) {
    const span = document.createElement('span');
    span.textContent = text;
    el('call').replaceChildren(span);
    span.addEventListener('animationend', () => span.remove());
  },

  popText(text: string, x: number, y: number, weak = false) {
    const s = document.createElement('span');
    s.textContent = text;
    s.className = weak ? 'weak' : '';
    s.style.left = `${x}px`;
    s.style.top = `${y}px`;
    s.style.setProperty('--r', `${Math.random() * 24 - 12}deg`);
    s.addEventListener('animationend', () => s.remove());
    el('tosses').append(s);
  },

  /** seconds は残り時間。hurry の間は赤く点滅させる */
  hud(left: number, seconds: number, hurry: boolean) {
    el('hud-left').textContent = String(left);
    el('hud-time').textContent = seconds.toFixed(1);
    el('hud').classList.toggle('hurry', hurry);
  },

  counter(n: number) {
    el('counter').querySelector('strong')!.textContent = String(n);
  },

  best(best: Best | null) {
    const text = best ? `自己ベスト ${best.total.toLocaleString()}点（${best.success}個・${best.seconds.toFixed(2)}秒）` : '';
    el('title-best').textContent = text;
    el('res-best').textContent = text;
  },

  result(score: Score, misses: Record<MissReason, number>, left: number, isNew: boolean) {
    el('res-rank').textContent = score.rank;
    el('res-total').textContent = '0';
    el('res-new').classList.toggle('show', isNew);
    const rows: [string, string, number][] = [
      ['袋づめ', `${score.success}個`, score.countPoints],
      ['タイム', `${score.seconds.toFixed(2)}秒`, score.timePoints],
    ];
    if (score.perfectPoints) rows.push(['パーフェクト', '', score.perfectPoints]);
    el('res-rows').replaceChildren(
      ...rows.flatMap(([label, value, points]) => {
        const dt = document.createElement('dt');
        const a = document.createElement('dd');
        const b = document.createElement('dd');
        dt.textContent = label;
        a.textContent = value;
        b.textContent = `+${points.toLocaleString()}`;
        return [dt, a, b];
      }),
    );
    const detail = (Object.keys(MISS_LABEL) as MissReason[])
      .filter((k) => misses[k])
      .map((k) => {
        const s = document.createElement('span');
        s.textContent = `${MISS_LABEL[k]} ${misses[k]}`;
        return s;
      });
    el('res-misses').replaceChildren(...(detail.length ? ['こぼれた理由：', ...detail] : left ? [] : ['ひとつもこぼさず、お見事！']));
    if (left) {
      const s = document.createElement('span');
      s.textContent = `時間切れ・投げ残し ${left}個`;
      el('res-misses').append(s);
    }
  },

  total(n: number) {
    el('res-total').textContent = Math.round(n).toLocaleString();
  },
};

export interface Best {
  total: number;
  success: number;
  seconds: number;
}

const KEY = 'castella-poipoi:best:v2';

export function loadBest(): Best | null {
  try {
    const b = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Best | null;
    return b && Number.isFinite(b.total) && Number.isFinite(b.success) && Number.isFinite(b.seconds) ? b : null;
  } catch {
    return null; // プライベートモードなど
  }
}

export function saveBest(b: Best) {
  try {
    localStorage.setItem(KEY, JSON.stringify(b));
  } catch {
    /* 保存できなくても遊べる */
  }
}
