import * as THREE from 'three';
import './style.css';
import logoUrl from './assets/logo.svg';
import { audio } from './audio';
import { COLS, ROWS, calcScore, lidZ } from './logic/rules';
import { Festival, LAWN_Y } from './scene/festival';
import { DEPTH, HALF_W, Maker, plateHole } from './scene/maker';
import { BAG, COUNTER_Y, bagSlot, buildBag, buildCounter, buildScoop, scoopSlot } from './scene/props';
import { Stage, ease, type Shot } from './scene/stage';
import { Steam } from './scene/steam';
import { loadTextureSources } from './scene/textures';
import { TossPhase } from './toss';
import { loadBest, saveBest, ui } from './ui';

const box = (x: number, y0: number, y1: number, z0: number, z1: number, cx = 0) =>
  [-x, x].flatMap((dx) => [y0, y1].flatMap((y) => [z0, z1].map((z) => new THREE.Vector3(cx + dx, y, z))));

const norenHeight = () => ui.el('hud').offsetHeight;

const SHOTS = {
  title: {
    points: box(HALF_W, -0.6, 0.6, -DEPTH, DEPTH),
    pitch: 17,
    rect: (a) => (a > 1
      ? { left: 0.02, right: 0.92, top: 0.3, bottom: -0.86 }
      : { left: -0.93, right: 0.93, top: 0.1, bottom: -0.62 }),
  },
  pour: {
    points: box(HALF_W + 0.3, 0, 0.8, -DEPTH - 0.6, DEPTH),
    pitch: 50,
    rect: () => ({ left: -0.94, right: 0.94, top: 0.9, bottom: -0.8 }),
  },
  howto: {
    points: box(HALF_W + 0.5, -0.8, 1.2, 0, DEPTH + 0.6),
    pitch: 42,
    rect: (a) => (a > 1
      ? { left: -0.95, right: -0.02, top: 0.75, bottom: -0.8 }
      : { left: -0.85, right: 0.85, top: 0.92, bottom: 0.12 }),
  },
  play: {
    // 蓋はのれんの裏に隠れ、プレーヤーからは見えない
    points: box(HALF_W + 0.05, 0, 0.1, -0.15, DEPTH + 0.1),
    pitch: 62,
    alignTop: true,
    rect: (_a, h) => ({ left: -0.97, right: 0.97, top: 1 - (2 * (norenHeight() + 6)) / h, bottom: -0.96 }),
  },
} satisfies Record<string, Shot>;

async function main() {
  ui.el<HTMLImageElement>('logo').src = logoUrl;
  await loadTextureSources();

  const canvas = ui.el<HTMLCanvasElement>('stage');
  const stage = new Stage(canvas);
  const festival = new Festival(stage);
  const counterProps = buildCounter(stage.scene);
  const maker = new Maker(stage);
  const steam = new Steam(stage);
  const bag = buildBag();
  const scoop = buildScoop();
  stage.scene.add(bag, scoop);

  let mode: 'title' | 'baking' | 'other' = 'title';
  let toss: TossPhase | null = null;
  let best = loadBest();
  ui.best(best);
  festival.onFirework = () => {
    if (mode === 'title') audio.firework();
  };

  // ---- 常時の演出 ----
  let nextJet = 0;
  let rattle = 0;
  stage.onUpdate((dt, t) => {
    if (toss) ui.hud(toss.left, toss.elapsed);
    if (mode !== 'baking') return;
    nextJet -= dt;
    rattle = Math.max(0, rattle - dt * 2.2);
    maker.rattle(rattle * 0.035 * Math.abs(Math.sin(t * 38)));
    if (Math.random() < dt * 4) {
      steam.puff(new THREE.Vector3((Math.random() - 0.5) * 6, 0.2, Math.random() < 0.5 ? 0 : DEPTH), new THREE.Vector3(0, 1.5, 0), 0.8, 1.6);
    }
    if (nextJet < 0) {
      nextJet = 0.7 + Math.random() * 1.1;
      rattle = 1;
      const z = 1 + Math.random() * 5;
      steam.jet(-1, z);
      steam.jet(1, z);
      audio.steam();
    }
  });

  ui.el('btn-mute').addEventListener('click', (e) => {
    audio.unlock();
    audio.setMuted(!audio.muted);
    const b = e.currentTarget as HTMLElement;
    b.classList.toggle('muted', audio.muted);
    b.setAttribute('aria-label', audio.muted ? '音を出す' : '音を消す');
  });
  ui.el('btn-skip').addEventListener('click', () => {
    stage.timeScale = 14;
    ui.skippable(false);
  });
  document.addEventListener('pointerup', () => audio.unlock());
  document.addEventListener('contextmenu', (e) => e.preventDefault());

  const skipRange = async (fn: () => Promise<void>) => {
    ui.skippable(true);
    await fn();
    stage.timeScale = 1;
    ui.skippable(false);
  };

  function resetWorld() {
    for (const c of maker.castellas) stage.scene.attach(c);
    maker.reset();
    maker.setLid(0);
    bag.visible = scoop.visible = false;
    for (const o of counterProps.right) o.visible = true;
  }

  // ---- タイトル ----
  async function title() {
    mode = 'title';
    resetWorld();
    maker.showCastellas();
    festival.eaves.visible = true;
    stage.cutTo(SHOTS.title);
    ui.show('title');
    audio.play('title');

    let alive = true;
    const demo = async (i: number, delay: number) => {
      const c = maker.castellas[i];
      const from = plateHole(i);
      await stage.wait(delay);
      while (alive) {
        await stage.tween(0.9, (k) => {
          if (!alive) return;
          c.position.set(from.x, 14 * k * (1 - k), from.z - 7.2 * k);
          c.rotation.x = -k * Math.PI * 4;
        }, ease.linear);
        await stage.wait(1.4);
        await stage.tween(0.3, (k) => {
          if (!alive) return;
          c.position.copy(from);
          c.rotation.x = 0;
          c.scale.setScalar(Math.max(0.01, k));
        }, ease.back);
        await stage.wait(0.6 + Math.random());
      }
    };
    [2, 8, 11, 19, 25, 23].forEach((i, n) => void demo(i, 0.4 + n * 0.45));

    await ui.clicked('btn-start');
    alive = false;
    audio.unlock();
    audio.click();
  }

  // ---- 開始演出 → 操作説明 ----
  async function intro() {
    mode = 'other';
    ui.show('intro');
    resetWorld();
    festival.eaves.visible = false;
    audio.play('bake');
    await skipRange(async () => {
      await stage.moveTo(SHOTS.pour, 1.2);
      await maker.pour((d) => {
        if (stage.timeScale === 1) audio.pour(d);
      });
      audio.creak();
      await maker.closeLid();
      audio.clank();
      for (const z of [1.5, 3.5, 5.5]) {
        steam.jet(-1, z);
        steam.jet(1, z);
      }
      audio.steam();
      maker.showCastellas();
      await stage.moveTo(SHOTS.howto, 0.8);
    });
    mode = 'baking';
    audio.setSizzle(true);
    ui.show('howto');
    await ui.clicked('btn-ready');
    mode = 'other';
    audio.setSizzle(false);
    audio.click();
  }

  // ---- 本番 ----
  async function play() {
    const phase = (toss = new TossPhase(stage, maker, canvas));
    ui.show('play');
    audio.creak();
    const camera = stage.moveTo(SHOTS.play, 1.1);
    await maker.openLid();
    audio.clank(0.7);
    for (let i = 0; i < 26; i++) {
      steam.puff(plateHole(i).setY(0.4), new THREE.Vector3((Math.random() - 0.5) * 0.8, 2 + Math.random() * 2, 0), 1.3, 1.1);
    }
    await camera;
    ui.call('よーい…');
    audio.ready();
    await stage.wait(0.95);
    ui.call('ぽいっ！');
    audio.go();
    audio.play('play');
    const seconds = await phase.run();
    ui.call('そこまで！');
    audio.play(null);
    audio.finish();
    await Promise.all([phase.settled(), stage.wait(1.1)]);
    toss = null;
    return { phase, seconds };
  }

  // ---- 袋詰め ----
  async function collect(phase: TossPhase) {
    const landscape = stage.camera.aspect > 1;
    if (landscape) bag.position.set(5.2, COUNTER_Y, 0.9);
    else bag.position.set(0, 0, 3.4);
    bag.visible = true;
    for (const o of counterProps.right) o.visible = !landscape;
    ui.counter(0);
    ui.show('collect');
    audio.whoosh();
    const lidShot: Shot = {
      points: [
        ...box(HALF_W, 0, 0.4, -DEPTH, -0.2),
        ...box(4, LAWN_Y, LAWN_Y + 0.5, -13.6, -13),
        ...box(BAG.w / 2, 0, BAG.h, bag.position.z, bag.position.z + 1, bag.position.x),
      ],
      pitch: 43,
      rect: () => ({ left: -0.94, right: 0.94, top: 0.72, bottom: -0.9 }),
    };
    let count = 0;
    await skipRange(async () => {
      await stage.moveTo(lidShot, 1.7);
      await stage.wait(0.9);
      for (let row = ROWS - 2; row >= 0; row -= 2) {
        const holes = [...phase.inLid.keys()]
          .filter((h) => Math.floor(h / COLS) === row || Math.floor(h / COLS) === row + 1)
          .sort((a, b) => (a % COLS) - (b % COLS));
        if (!holes.length) continue;
        const z = (lidZ(row) + lidZ(row + 1)) / 2;
        const start = new THREE.Vector3(-3.1, 0.12, z);
        scoop.visible = true;
        scoop.rotation.set(0, 0, 0);
        const above = start.clone().add(new THREE.Vector3(-3, 3.5, 0));
        await stage.tween(0.35, (k) => scoop.position.lerpVectors(above, start, k), ease.out);

        // 左から右へすくう
        audio.scrape();
        let taken = 0;
        await stage.tween(0.75, (k) => {
          scoop.position.set(-3.1 + 6.3 * k, 0.12, z);
          while (taken < holes.length && scoop.position.x > (holes[taken] % COLS) - 2 + 0.1) {
            const c = maker.castellas[phase.inLid.get(holes[taken])!];
            scoop.attach(c);
            const from = c.position.clone();
            const to = scoopSlot(taken);
            void stage.tween(0.18, (u) => c.position.lerpVectors(from, to, u).setY(THREE.MathUtils.lerp(from.y, to.y, u) + u * (1 - u) * 2), ease.linear);
            taken++;
          }
        });
        await stage.wait(0.05);

        // 袋の上へ運んで、ざらざら流し込む
        const lift = scoop.position.clone();
        const pour = bag.position.clone().add(new THREE.Vector3(-0.2, BAG.h + 1.5, 0));
        await stage.tween(0.6, (k) => {
          scoop.position.lerpVectors(lift, pour, k);
          scoop.position.y += 6 * k * (1 - k);
        });
        const tilt = stage.tween(0.35, (k) => (scoop.rotation.z = -0.85 * k));
        const drops = holes.map(async (h, n) => {
          await stage.wait(0.12 + n * 0.07);
          const c = maker.castellas[phase.inLid.get(h)!];
          bag.attach(c);
          const from = c.position.clone();
          const to = bagSlot(count, phase.inLid.size);
          count++;
          ui.counter(count);
          audio.count(count);
          await stage.tween(0.3, (k) => {
            c.position.lerpVectors(from, to, k * k);
            c.position.x = THREE.MathUtils.lerp(from.x, to.x, Math.min(1, k * 1.8));
            c.position.z = THREE.MathUtils.lerp(from.z, to.z, Math.min(1, k * 1.8));
          }, ease.linear);
          bag.scale.set(1.03, 0.97, 1.03);
        });
        await Promise.all([tilt, ...drops]);
        await stage.tween(0.2, (k) => bag.scale.set(1.03 - 0.03 * k, 0.97 + 0.03 * k, 1.03 - 0.03 * k));
        const away = scoop.position.clone();
        await stage.tween(0.25, (k) => scoop.position.set(away.x - 4 * k, away.y + 2.5 * k, away.z));
      }
      scoop.visible = false;
      await stage.wait(0.35);
    });
    return count;
  }

  // ---- リザルト ----
  async function result(phase: TossPhase, success: number, seconds: number): Promise<'retry' | 'title'> {
    const score = calcScore(success, seconds);
    const isNew = score.total > 0 && (!best || score.total > best.total);
    if (isNew) {
      best = { total: score.total, success, seconds };
      saveBest(best);
    }
    ui.best(best);
    ui.result(score, phase.misses, isNew);
    const p = bag.position;
    const shot: Shot = {
      points: box(BAG.w / 2 + 0.1, p.y, p.y + BAG.h + 1, p.z - BAG.d / 2, p.z + BAG.d / 2, p.x),
      pitch: 17,
      rect: (a) => (a > 1
        ? { left: -0.9, right: -0.1, top: 0.72, bottom: -0.78 }
        : { left: -0.8, right: 0.8, top: 0.9, bottom: 0.16 }),
    };
    await stage.moveTo(shot, 1.1);
    ui.show('result');
    // 演出の途中でもボタンは押せるように、先に待ち受けておく
    const choice = Promise.race([
      ui.clicked('btn-retry').then(() => 'retry' as const),
      ui.clicked('btn-title').then(() => 'title' as const),
    ]);
    let left = false;
    void choice.then(() => (left = true));
    audio.drumroll(0.9);
    await stage.tween(0.95, (k) => ui.total(score.total * k), ease.out);
    if (!left) {
      if (success > 0) audio.fanfare(score.total >= 3800);
      else audio.sad();
      window.setTimeout(() => {
        if (!left) audio.play('result');
      }, 1500);
    }
    const answer = await choice;
    audio.click();
    return answer;
  }

  if (import.meta.env.DEV) {
    // 動作確認用
    Object.assign(window, {
      __game: { stage, toss: () => toss, screenOf: (i: number) => stage.toScreen(plateHole(i)) },
    });
  }

  for (let next: 'retry' | 'title' = 'title'; ; ) {
    if (next === 'title') await title();
    await intro();
    const { phase, seconds } = await play();
    const success = await collect(phase);
    next = await result(phase, success, seconds);
  }
}

main().catch((err: unknown) => {
  console.error(err);
  ui.el('loading').textContent = 'ゲームを読み込めませんでした。WebGL が使える最新のブラウザで開いてください。';
});
