import type { MissReason, Mode, Score } from './logic/rules';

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

  hud(left: number, seconds: number) {
    el('hud-left').textContent = String(left);
    el('hud-time').textContent = seconds.toFixed(1);
  },

  counter(n: number) {
    el('counter').querySelector('strong')!.textContent = String(n);
  },

  /** 選んだモードに合わせて、説明やのれんの表示を切り替える */
  mode(mode: Mode) {
    document.body.dataset.mode = mode;
    el('hud').style.removeProperty('--sway');
  },

  titleBest(bests: Record<Mode, Best | null>) {
    for (const mode of ['easy', 'hard'] as const) {
      const best = bests[mode];
      el(`best-${mode}`).textContent = best ? `ベスト ${best.total.toLocaleString()}点` : '';
    }
  },

  /** のれんの風向計。矢印は、カステラが流される向き */
  wind(w: { x: number; z: number }, changing: boolean) {
    const speed = Math.hypot(w.x, w.z);
    const angle = (Math.atan2(w.x, -w.z) * 180) / Math.PI;
    const name =
      speed < 0.8 ? 'ほぼ無風'
      : Math.abs(angle) < 35 ? '追い風'
      : Math.abs(angle) > 145 ? '向かい風'
      : angle > 0 ? '右へ流れる' : '左へ流れる';
    const level = speed < 0.8 ? 'calm' : speed < 3 ? 'light' : speed < 4.5 ? 'fresh' : 'strong';
    for (const g of document.querySelectorAll<HTMLElement>('.wind-gauge')) {
      g.dataset.level = level;
      g.classList.toggle('changing', changing);
      g.style.setProperty('--angle', `${angle.toFixed(0)}deg`);
      g.querySelector('strong')!.textContent = speed.toFixed(1);
      g.querySelector('em')!.textContent = changing ? '風が変わる！' : name;
    }
    el('hud').style.setProperty('--sway', `${(w.x * 4).toFixed(1)}deg`);
  },

  result(score: Score, misses: Record<MissReason, number>, isNew: boolean, best: Best | null) {
    el('res-rank-name').textContent = score.rank;
    el('res-best').textContent = best ? `自己ベスト ${best.total.toLocaleString()}点（${best.success}個・${best.seconds.toFixed(2)}秒）` : '';
    el('res-total').textContent = '0';
    el('res-new').classList.toggle('show', isNew);
    const rows: [string, string, number][] = [
      ['袋づめ', `${score.success}個`, score.countPoints],
      ['タイム', `${score.seconds.toFixed(2)}秒`, score.timePoints],
    ];
    if (score.burnt) rows.splice(1, 0, ['こげていた', `${score.burnt}個`, score.burntPoints]);
    if (score.perfectPoints) rows.push(['パーフェクト', '', score.perfectPoints]);
    el('res-rows').replaceChildren(
      ...rows.flatMap(([label, value, points]) => {
        const dt = document.createElement('dt');
        const a = document.createElement('dd');
        const b = document.createElement('dd');
        dt.textContent = label;
        a.textContent = value;
        b.textContent = `${points < 0 ? '−' : '+'}${Math.abs(points).toLocaleString()}`;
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
    el('res-misses').replaceChildren(...(detail.length ? ['こぼれた理由：', ...detail] : ['ひとつもこぼさず、お見事！']));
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

const KEY: Record<Mode, string> = { easy: 'castella-poipoi:best:v2', hard: 'castella-poipoi:best:hard:v1' };

export function loadBest(mode: Mode): Best | null {
  try {
    const b = JSON.parse(localStorage.getItem(KEY[mode]) ?? 'null') as Best | null;
    return b && Number.isFinite(b.total) && Number.isFinite(b.success) && Number.isFinite(b.seconds) ? b : null;
  } catch {
    return null; // プライベートモードなど
  }
}

export function saveBest(mode: Mode, b: Best) {
  try {
    localStorage.setItem(KEY[mode], JSON.stringify(b));
  } catch {
    /* 保存できなくても遊べる */
  }
}
