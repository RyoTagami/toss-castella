import * as THREE from 'three';
import './style.css';
import logoUrl from './assets/logo.svg';
import { audio } from './audio';
import { IDEAL_DISTANCE, LID, TIME_LIMIT, calcScore } from './logic/rules';
import { Festival, LAWN_Y } from './scene/festival';
import { DEPTH, FRONT_Z, HALF_W, HEIGHT, HOLE_R, Maker, lidSurfaceY, plateHole } from './scene/maker';
import { BAG, SCOOP, bagSlot, buildBag, buildCounter, buildScoop, scoopSlot } from './scene/props';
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
    points: box(HALF_W, -HEIGHT, 0, LID.back, FRONT_Z),
    pitch: 19,
    rect: (a) => (a > 1
      ? { left: -0.8, right: 0.8, top: 0.02, bottom: -0.96 }
      : { left: -0.97, right: 0.97, top: 0.05, bottom: -0.6 }),
  },
  pour: {
    points: box(HALF_W, -0.5, 0.8, LID.back - 0.5, FRONT_Z),
    pitch: 48,
    rect: () => ({ left: -0.96, right: 0.96, top: 0.88, bottom: -0.76 }),
  },
  howto: {
    points: box(HALF_W + 0.7, -HEIGHT, 1.9, 0, DEPTH),
    pitch: 28,
    rect: (a) => (a > 1
      ? { left: -0.96, right: -0.02, top: 0.7, bottom: -0.8 }
      : { left: -0.92, right: 0.92, top: 0.86, bottom: 0.14 }),
  },
  play: {
    // 蓋はのれんの裏に隠れ、プレーヤーからは見えない
    points: box(5.45, 0, 0.1, -0.1, FRONT_Z),
    pitch: 60,
    alignTop: true,
    rect: (_a, h) => ({ left: -0.98, right: 0.98, top: 1 - (2 * (norenHeight() + 4)) / h, bottom: -0.97 }),
  },
} satisfies Record<string, Shot>;

async function main() {
  for (const id of ['logo', 'hud-logo']) ui.el<HTMLImageElement>(id).src = logoUrl;
  await loadTextureSources();

  const canvas = ui.el<HTMLCanvasElement>('stage');
  const stage = new Stage(canvas);
  const festival = new Festival(stage);
  buildCounter(stage.scene);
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
  const HURRY = 10; // 残りがこの秒数を切ったら、せかす
  let lastTick = HURRY + 1;
  let nextJet = 0;
  let rattle = 0;
  stage.onUpdate((dt, t) => {
    if (toss) {
      toss.checkTime();
      const rest = TIME_LIMIT - toss.elapsed;
      const hurry = toss.left > 0 && rest <= HURRY;
      ui.hud(toss.left, rest, hurry);
      if (!hurry) lastTick = HURRY + 1;
      else if (rest > 0 && Math.ceil(rest) < lastTick) {
        lastTick = Math.ceil(rest);
        audio.tick(lastTick <= 3);
      }
    }
    if (mode !== 'baking') return;
    nextJet -= dt;
    rattle = Math.max(0, rattle - dt * 2.2);
    maker.turnCrank(t * 2.4);
    maker.rattle(rattle * 0.035 * Math.abs(Math.sin(t * 38)));
    if (Math.random() < dt * 4) {
      steam.puff(new THREE.Vector3((Math.random() - 0.5) * 11, 0.2, Math.random() < 0.5 ? 0 : DEPTH), new THREE.Vector3(0, 1.5, 0), 0.8, 1.6);
    }
    if (nextJet < 0) {
      nextJet = 0.7 + Math.random() * 1.1;
      rattle = 1;
      const z = 1 + Math.random() * 2.6;
      steam.jet(-1, z);
      steam.jet(1, z);
      audio.steam();
    }
  });

  const syncSound = () => ui.sound(audio.running && !audio.muted, !audio.running && !audio.muted);
  audio.onStateChange = syncSound;
  // 同じタップの pointerup で音が鳴り始めるので、触れる直前の状態を覚えておく
  let wasSilent = true;
  document.addEventListener('pointerdown', () => (wasSilent = !audio.running), { capture: true });
  ui.el('btn-mute').addEventListener('click', (e) => {
    const silent = e.detail === 0 ? !audio.running : wasSilent; // detail 0 はキーボード操作
    audio.unlock();
    // まだ鳴っていなかったときは、消音にせず、鳴らし始めるだけにする
    if (!silent || audio.muted) audio.setMuted(!audio.muted);
    syncSound();
  });
  ui.el('btn-skip').addEventListener('click', () => {
    stage.timeScale = 14;
    ui.skippable(false);
  });
  for (const type of ['pointerup', 'click', 'keydown']) document.addEventListener(type, () => audio.unlock());
  audio.unlock(); // 自動再生が許されていれば、このまま鳴る
  syncSound();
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
    maker.setMold(0);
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
          c.position.set(from.x, 13 * k * (1 - k) + (lidSurfaceY(from.z - IDEAL_DISTANCE) + 0.4) * k, from.z - IDEAL_DISTANCE * k);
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
    [3, 16, 28, 7, 11, 24].forEach((i, n) => void demo(i, 0.4 + n * 0.45));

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
      await maker.closeMold();
      if (stage.timeScale === 1) audio.clank(0.6);
      audio.creak();
      await maker.closeLid();
      audio.clank();
      for (const z of [1.2, 2.3, 3.4]) {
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
    await maker.openMold();
    for (let i = 0; i < 30; i++) {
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
    ui.call(phase.left ? '時間切れ！' : 'そこまで！');
    audio.play(null);
    audio.finish();
    await Promise.all([phase.settled(), stage.wait(1.1)]);
    toss = null;
    return { phase, seconds };
  }

  // ---- 袋詰め ----
  async function collect(phase: TossPhase) {
    bag.position.set(0, 0.08, 3.1);
    // 投げ残しが袋の下にあるときは、その上にのせる
    const under = phase.leftovers().filter((p) => Math.abs(p.x) < BAG.w / 2 + HOLE_R && Math.abs(p.z - 3.1) < BAG.d / 2 + HOLE_R);
    if (under.length) bag.position.y = Math.max(...under.map((p) => p.y)) + HOLE_R * 0.9;
    bag.visible = true;
    ui.counter(0);
    ui.show('collect');
    audio.whoosh();
    const lidShot: Shot = {
      points: [
        ...box(HALF_W, 0, 0.4, LID.back, -0.2),
        ...box(5.4, LAWN_Y, LAWN_Y + 0.5, -14, -13.5),
        ...box(BAG.w / 2, 0, BAG.h, bag.position.z, bag.position.z + 1, bag.position.x),
      ],
      pitch: 55,
      rect: () => ({ left: -0.94, right: 0.94, top: 0.72, bottom: -0.9 }),
    };
    let count = 0;
    await skipRange(async () => {
      await stage.moveTo(lidShot, 1.7);
      await stage.wait(0.9);
      // 中央から差し込んで、右端へ、次に左端へすくう。柄がいつも蓋の内側に向くので、側板に当たらない
      const inLid = [...phase.inLid].sort((a, b) => Math.abs(a.rest.x) - Math.abs(b.rest.x));
      const batches = [1, -1].flatMap((dir) => {
        const side = inLid.filter((c) => (c.rest.x >= 0 ? 1 : -1) === dir);
        const n = Math.ceil(side.length / 15);
        return Array.from({ length: n }, (_, k) => ({
          dir,
          batch: side.slice(Math.round((k * side.length) / n), Math.round(((k + 1) * side.length) / n)),
        }));
      });
      const z = (LID.front + LID.back) / 2;
      // 底は丸いので、スコップの両わきが当たらない高さにする
      const y = lidSurfaceY(z + SCOOP.width / 2 + 0.03) + 0.15;
      for (const { dir, batch } of batches) {
        const x0 = dir * batch[0].rest.x - 0.6;
        const x1 = Math.min(LID.halfWidth, dir * batch[batch.length - 1].rest.x + 0.7);
        // 右へすくう間は左側にまだカステラがあるので、その上をまたぐように傾ける
        const tilt = (x: number) => {
          if (dir < 0) return 0;
          const p = x + 0.6;
          const over = Math.asin(Math.min(0.89, 0.9 / Math.max(p, 0.01)));
          return -over * (1 - THREE.MathUtils.smoothstep(p, SCOOP.length, SCOOP.length + 0.9));
        };
        const start = new THREE.Vector3(dir * x0, y, z);
        const above = start.clone().setY(y + 4.5);
        const turn = dir > 0 ? 0 : Math.PI;
        if (scoop.visible) {
          const from = scoop.position.clone();
          const r = scoop.rotation.clone();
          await stage.tween(0.35, (k) => {
            scoop.position.lerpVectors(from, above, k);
            scoop.rotation.set(0, THREE.MathUtils.lerp(r.y, turn, k), THREE.MathUtils.lerp(r.z, tilt(x0), k));
          });
        }
        scoop.visible = true;
        scoop.rotation.set(0, turn, tilt(x0));
        await stage.tween(0.4, (k) => scoop.position.lerpVectors(above, start, k), ease.out);

        audio.scrape();
        let taken = 0;
        await stage.tween(0.9, (k) => {
          const x = THREE.MathUtils.lerp(x0, x1, k);
          scoop.position.set(dir * x, y, z);
          scoop.rotation.z = tilt(x);
          scoop.updateMatrixWorld();
          while (taken < batch.length && (k === 1 || x > dir * batch[taken].rest.x + 0.1)) {
            const c = maker.castellas[batch[taken].index];
            scoop.attach(c);
            const from = c.position.clone();
            const to = scoopSlot(taken);
            void stage.tween(0.18, (u) => c.position.lerpVectors(from, to, u).setY(THREE.MathUtils.lerp(from.y, to.y, u) + u * (1 - u) * 2), ease.linear);
            taken++;
          }
        });
        await stage.wait(0.2);

        // 袋の上へ運んで、ざらざら流し込む
        const lift = scoop.position.clone();
        const lean = scoop.rotation.z;
        const pour = bag.position.clone().add(new THREE.Vector3(-0.2 * dir, BAG.h + 1.5, 0));
        await stage.tween(0.6, (k) => {
          scoop.position.lerpVectors(lift, pour, k);
          scoop.position.y += 6 * k * (1 - k);
          scoop.rotation.z = lean * (1 - k);
        });
        const pouring = stage.tween(0.35, (k) => (scoop.rotation.z = -0.85 * k));
        const drops = batch.map(async (b, n) => {
          await stage.wait(0.12 + n * 0.07);
          const c = maker.castellas[b.index];
          bag.attach(c);
          const from = c.position.clone();
          const to = bagSlot(count, phase.inLid.length);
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
        await Promise.all([pouring, ...drops]);
        await stage.tween(0.2, (k) => bag.scale.set(1.03 - 0.03 * k, 0.97 + 0.03 * k, 1.03 - 0.03 * k));
        const away = scoop.position.clone();
        await stage.tween(0.25, (k) => scoop.position.set(away.x - 4 * dir * k, away.y + 2.5 * k, away.z));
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
    ui.result(score, phase.misses, phase.left, isNew);
    const p = bag.position;
    // 袋の中身と、こぼれたり投げ残したりしたカステラを全部、パネルに隠れない範囲に収める
    const shot: Shot = {
      points: [
        ...box(BAG.w / 2 + 0.2, p.y, p.y + BAG.h + 0.9, p.z - BAG.d / 2, p.z + BAG.d / 2, p.x),
        ...[...phase.resting, ...phase.leftovers()].flatMap((r) => [-0.6, 0.6].map((d) => new THREE.Vector3(r.x + d, r.y + d, r.z))),
      ],
      // 芝生のカステラが蓋の陰に隠れない角度。縦長の画面は見下ろしぎみにする
      pitch: window.innerWidth > window.innerHeight ? 42 : 52,
      yaw: 12,
      rect: (a, h) => {
        const panel = document.querySelector('#result .panel')!.getBoundingClientRect();
        return a > 1
          ? { left: -0.94, right: (2 * panel.left) / window.innerWidth - 1.06, top: 0.86, bottom: -0.86 }
          : { left: -0.94, right: 0.94, top: 0.94, bottom: 1 - (2 * panel.top) / h + 0.05 };
      },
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
      __game: { audio, stage, toss: () => toss, maker, scoop, screenOf: (i: number) => stage.toScreen(maker.home(i)) },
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

// ファイルを端末に保存して、次からはオフラインでも遊べるようにする
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch((err: unknown) => console.warn('オフライン用の保存ができませんでした', err));
  });
}

main().catch((err: unknown) => {
  console.error(err);
  ui.el('loading').textContent = 'ゲームを読み込めませんでした。WebGL が使える最新のブラウザで開いてください。';
});
