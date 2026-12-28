import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { norenTexture, rng, stripeTexture } from './textures';

type Person = (color: string, head: string) => THREE.Group;

/** 屋台ごとの個性。遠目にも見分けられるよう、屋根の上に大きな飾りをのせる */
interface Stall {
  name: string;
  color: string;
  /** 店名を白く抜く、濃いめの色 */
  noren: string;
  light: string;
  roof: 'slope' | 'gable';
  keeper: { cloth: string; head: string };
  /** 屋根の上の飾り。原点は中心で、半径およそ1.3 */
  sign: (g: THREE.Group) => void;
  /** 台の上の品物。y=0 が台の上面 */
  goods?: (g: THREE.Group) => void;
  /** 台の代わりに置くもの。y=0 が地面 */
  floor?: (g: THREE.Group, person: Person) => void;
}

const std = (color: string, roughness = 0.6) => new THREE.MeshStandardMaterial({ color, roughness });

/** 夕闇でも沈まないよう、少しだけ自分で光らせる */
const lit = (color: string, roughness = 0.5) =>
  new THREE.MeshStandardMaterial({ color, roughness, emissive: color, emissiveIntensity: 0.22 });

const add = (g: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0) => {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  g.add(m);
  return m;
};
const ball = (r: number) => new THREE.SphereGeometry(r, 18, 12);
const tube = (r0: number, r1: number, h: number, n = 16) => new THREE.CylinderGeometry(r0, r1, h, n);
const row = (n: number, gap: number, fn: (x: number, i: number) => void) => {
  for (let i = 0; i < n; i++) fn((i - (n - 1) / 2) * gap, i);
};

function fish(g: THREE.Object3D, s: number, mat: THREE.Material, x: number, y: number, z: number, turn = 1) {
  const f = new THREE.Group();
  add(f, ball(1), mat).scale.set(1.15, 0.72, 0.6);
  for (const a of [0.55, -0.55]) {
    const fin = add(f, new THREE.ConeGeometry(0.5, 1.3, 10), mat, 1.5, Math.sin(a) * 0.65);
    fin.rotation.z = Math.PI / 2 + a;
    fin.scale.z = 0.3;
  }
  const back = add(f, new THREE.ConeGeometry(0.45, 0.8, 10), mat, 0.1, 0.85);
  back.scale.z = 0.25;
  add(f, ball(0.17), std('#1d1512', 0.2), -0.75, 0.16, 0.42);
  f.scale.setScalar(s);
  f.rotation.y = turn > 0 ? 0 : Math.PI;
  f.position.set(x, y, z);
  g.add(f);
}

/** 山盛りの麺。細い麺を何本も、半球の山に沿ってからませる */
function noodles(g: THREE.Object3D, rx: number, ry: number, rz: number, count: number, thick: number, x = 0, y = 0, z = 0) {
  const r = rng(count * 7 + 3);
  const mats = [lit('#a5602a', 0.4), lit('#8a4a1e', 0.4), lit('#bb7636', 0.4)];
  add(g, new THREE.SphereGeometry(1, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2), std('#6e3a18'), x, y, z).scale.set(rx * 0.94, ry * 0.94, rz * 0.94);
  for (let i = 0; i < count; i++) {
    const up = 0.15 + 0.85 * r();
    const a = r() * Math.PI * 2;
    const flat = Math.sqrt(1 - up * up);
    const c = new THREE.Vector3(Math.cos(a) * flat, up, Math.sin(a) * flat);
    const u = new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).cross(c).normalize();
    const v = c.clone().cross(u);
    const size = 0.35 + r() * 0.6;
    const from = r() * 6;
    const lift = 0.97 + r() * 0.1;
    const pts = Array.from({ length: 9 }, (_, k) => {
      const t = from + k * 0.42;
      const p = c.clone().addScaledVector(u, Math.cos(t) * size).addScaledVector(v, Math.sin(t) * size * 0.7).normalize().multiplyScalar(lift);
      return new THREE.Vector3(x + p.x * rx, y + Math.max(0.02, p.y) * ry, z + p.z * rz);
    });
    add(g, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 18, thick, 5), mats[i % 3]);
  }
}

/** 金魚をすくう道具「ポイ」。丸い枠に白い紙を張ったもの */
function poi(g: THREE.Object3D, r: number) {
  const p = new THREE.Group();
  add(p, new THREE.TorusGeometry(r, r * 0.1, 8, 32), lit('#2f8fe0'));
  add(p, tube(r, r, r * 0.05, 32), lit('#ffffff', 0.9)).rotation.x = Math.PI / 2;
  add(p, new THREE.CapsuleGeometry(r * 0.11, r * 0.95, 4, 8), lit('#2f8fe0'), 0, -r * 1.55);
  g.add(p);
  return p;
}

function target(g: THREE.Object3D, r: number, x: number, y: number, z: number) {
  ['#d8343a', '#fff8e7', '#d8343a', '#ffd45e'].forEach((c, i) => {
    add(g, tube(r * (1 - i * 0.25), r * (1 - i * 0.25), 0.1, 28), lit(c), x, y, z + i * 0.06).rotation.x = Math.PI / 2;
  });
}

const STALLS: Stall[] = [
  {
    name: 'たこやき', color: '#d8343a', noren: '#c3202b', light: '#fff3dc', roof: 'gable', keeper: { cloth: '#b3262c', head: '#ffffff' },
    sign(g) {
      // ねじり鉢巻きのタコ
      const red = lit('#e8483c');
      add(g, ball(1.05), red, 0, 0.35).scale.y = 1.08;
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2 + 0.2;
        const leg = add(g, new THREE.CapsuleGeometry(0.24, 0.6, 4, 10), red, Math.sin(a) * 1.05, -0.75, Math.cos(a) * 0.8);
        leg.rotation.set(-Math.cos(a) * 0.9, 0, Math.sin(a) * 0.9);
      }
      const band = add(g, new THREE.TorusGeometry(0.93, 0.13, 8, 28), lit('#fff8e7'), 0, 0.85);
      band.rotation.x = Math.PI / 2;
      for (const x of [-0.36, 0.36]) {
        add(g, ball(0.24), lit('#ffffff'), x, 0.42, 0.9);
        add(g, ball(0.12), std('#1d1512', 0.2), x, 0.42, 1.1);
      }
      const mouth = add(g, tube(0.2, 0.26, 0.35), lit('#ff8a6a'), 0, 0.02, 1.08);
      mouth.rotation.x = Math.PI / 2;
    },
    goods(g) {
      // 舟皿に並んだたこ焼き
      const dish = std('#e8c890');
      const ballMat = std('#b9682c', 0.35);
      const sauce = std('#4a1f10', 0.25);
      row(4, 1.75, (x) => {
        add(g, new THREE.BoxGeometry(1.45, 0.14, 0.9), dish, x, 0.1, 0.1);
        row(3, 0.44, (dx) => {
          add(g, ball(0.25), ballMat, x + dx, 0.38, 0.1);
          add(g, ball(0.17), sauce, x + dx, 0.52, 0.12).scale.y = 0.6;
        });
      });
    },
  },
  {
    name: 'りんごあめ', color: '#e8557f', noren: '#b3264f', light: '#fff3dc', roof: 'slope', keeper: { cloth: '#c43a66', head: '#ffd9e4' },
    sign(g) {
      add(g, ball(1.15), new THREE.MeshStandardMaterial({ color: '#d3122a', roughness: 0.12, emissive: '#a00818', emissiveIntensity: 0.4 }), 0, 0.35).scale.y = 0.93;
      add(g, tube(0.09, 0.09, 1.4), lit('#f0d9a8'), 0, -1.1);
      add(g, ball(0.2), lit('#ffffff', 0.1), -0.45, 0.85, 0.88).scale.set(1, 1.5, 0.4);
      const leaf = add(g, ball(0.38), lit('#5fae4a'), 0.35, 1.5);
      leaf.scale.set(1, 0.35, 0.5);
      leaf.rotation.z = 0.5;
    },
    goods(g) {
      // 段に刺したりんご飴。赤い列のあいだに、小さなぶどう飴
      const stick = std('#f0d9a8');
      const apple = std('#d3122a', 0.12);
      const grape = std('#7b3fa0', 0.12);
      add(g, new THREE.BoxGeometry(6.8, 0.3, 0.8), std('#fff8e7'), 0, 0.15);
      row(9, 0.76, (x, i) => {
        const big = i % 2 === 0;
        add(g, tube(0.035, 0.035, 0.7, 6), stick, x, 0.6);
        add(g, ball(big ? 0.34 : 0.22), big ? apple : grape, x, big ? 1.02 : 0.95);
      });
    },
  },
  {
    name: '金魚すくい', color: '#2f86c8', noren: '#1f6fb5', light: '#eaf7ff', roof: 'gable', keeper: { cloth: '#2b6ea6', head: '#eaf7ff' },
    sign(g) {
      // 大きなポイですくった金魚
      const p = poi(g, 1.35);
      p.position.set(0.1, 0.45, 0);
      p.rotation.z = 0.5;
      fish(g, 0.78, lit('#ff4a1c'), -0.15, 0.45, 0.45);
    },
    floor(g, person) {
      // 地面に置いた、浅くて大きな「舟」。水面が見えるよう、少し手前に傾ける
      const tub = new THREE.Group();
      const blue = lit('#2f9fe0', 0.4);
      add(tub, new THREE.BoxGeometry(6.6, 0.75, 3.1), blue, 0, -0.42);
      add(tub, new THREE.BoxGeometry(6.3, 0.04, 2.8), new THREE.MeshStandardMaterial({ color: '#8fe0f6', roughness: 0.08, emissive: '#3aa8d0', emissiveIntensity: 0.45 }), 0, -0.02);
      for (const z of [-1.5, 1.5]) add(tub, new THREE.BoxGeometry(6.8, 0.3, 0.2), blue, 0, 0.02, z);
      for (const x of [-3.3, 3.3]) add(tub, new THREE.BoxGeometry(0.2, 0.3, 3.2), blue, x, 0.02);
      // 水面のすぐ下を泳ぐ金魚。上から見た姿なので、平たく寝かせる
      const colors = [lit('#ff3d14'), lit('#ff3d14'), lit('#ffffff'), lit('#ff7a2a'), lit('#2a2320')];
      const r = rng(5);
      for (let i = 0; i < 16; i++) {
        const swim = new THREE.Group();
        fish(swim, 0.24, colors[i % 5], 0, 0, 0);
        swim.children[0].rotation.x = -Math.PI / 2;
        swim.scale.y = 0.35;
        swim.rotation.y = r() * Math.PI * 2;
        swim.position.set(((i % 8) - 3.5) * 0.76 + (r() - 0.5) * 0.3, 0.03, (i < 8 ? -0.7 : 0.55) + (r() - 0.5) * 0.7);
        tub.add(swim);
      }
      // お椀
      add(tub, new THREE.SphereGeometry(0.34, 16, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), lit('#ffffff'), -0.4, 0.3, 0.3);
      add(g, new THREE.BoxGeometry(6.2, 0.75, 2.5), std('#7a4526', 0.8), 0, 0.37, 0.8);
      tub.position.set(0, 1.15, 0.9);
      tub.rotation.x = 0.24;
      g.add(tub);
      // しゃがんですくう子どもたち
      for (const [x, cloth, turn] of [[-2.1, '#ffd45e', 0.5], [2.2, '#ff8ab4', -0.5]] as const) {
        const kid = person(cloth, '#2a1a18');
        kid.scale.setScalar(0.62);
        kid.position.set(x, 0, 3);
        kid.rotation.y = Math.PI + turn;
        const p = poi(g, 0.36);
        p.position.set(x + turn * 1.5, 1.6, 1.9);
        p.rotation.set(-0.9, 0, -turn * 1.6);
        g.add(kid);
      }
      // のれんの裏から、ひもで吊るした金魚の袋
      const bag = new THREE.MeshStandardMaterial({ color: '#bfeaff', transparent: true, opacity: 0.5, roughness: 0.05, depthWrite: false });
      for (const x of [-3.1, -2.2, 2.2, 3.1]) {
        fish(g, 0.17, colors[0], x, 2.62, 1);
        add(g, ball(0.38), bag, x, 2.68, 1);
        add(g, new THREE.ConeGeometry(0.2, 0.35, 10), bag, x, 3.13, 1).rotation.x = Math.PI;
        add(g, tube(0.03, 0.03, 0.7, 6), std('#d8343a'), x, 3.4, 1);
      }
    },
  },
  {
    name: 'わたあめ', color: '#f08cc0', noren: '#d2568f', light: '#fff5fb', roof: 'slope', keeper: { cloth: '#d86aa4', head: '#fff5fb' },
    sign(g) {
      const pink = lit('#ffb3d9', 0.95);
      for (const [x, y, z, r] of [[0, 0.5, 0, 1], [-0.7, 0.25, 0.1, 0.72], [0.7, 0.3, 0.1, 0.75], [-0.35, 1.05, 0, 0.7], [0.4, 1.1, 0.1, 0.65], [0, 0.2, 0.5, 0.75]]) {
        add(g, ball(r), pink, x, y, z);
      }
      add(g, new THREE.ConeGeometry(0.34, 1.5, 14), lit('#fff8e7'), 0, -0.85).rotation.x = Math.PI;
    },
    goods(g) {
      // 色とりどりの綿あめ
      const colors = [lit('#ffc4e1', 0.95), lit('#bfe4ff', 0.95), lit('#fff3b8', 0.95)];
      const stick = std('#f0d9a8');
      row(6, 1.15, (x, i) => {
        add(g, tube(0.04, 0.04, 0.6, 6), stick, x, 0.3);
        add(g, ball(0.42), colors[i % 3], x, 0.88);
        add(g, ball(0.3), colors[i % 3], x + 0.18, 1.18);
      });
    },
  },
  {
    name: 'やきそば', color: '#ee8a2c', noren: '#d9641c', light: '#fff3dc', roof: 'gable', keeper: { cloth: '#2a2a30', head: '#d8343a' },
    sign(g) {
      // 白い舟皿に山盛りの焼きそば。箸で麺を持ち上げる
      const tray = add(g, tube(1.75, 1.35, 0.5, 4), lit('#fff8e7'), 0, -0.85);
      tray.geometry.rotateY(Math.PI / 4);
      tray.scale.set(1.25, 1, 0.9);
      noodles(g, 1.4, 0.95, 0.95, 70, 0.055, 0, -0.68);
      const r = rng(9);
      const on = (geo: THREE.BufferGeometry, mat: THREE.Material, a: number, d: number) => {
        const m = add(g, geo, mat, Math.cos(a) * d * 1.4, -0.68 + 0.95 * Math.sqrt(1 - d * d) + 0.06, Math.sin(a) * d * 0.95);
        m.rotation.set(d * 0.9 * Math.sin(a), r() * 3, -d * 0.9 * Math.cos(a));
      };
      const ginger = lit('#f0203c');
      const nori = lit('#3f9a3a', 0.9);
      const cabbage = lit('#cfe58a');
      for (let i = 0; i < 9; i++) on(new THREE.BoxGeometry(0.4, 0.09, 0.09), ginger, 1.5 + (r() - 0.5), 0.2 + r() * 0.3);
      for (let i = 0; i < 26; i++) on(new THREE.BoxGeometry(0.1, 0.05, 0.08), nori, r() * 6.3, 0.15 + r() * 0.65);
      for (let i = 0; i < 6; i++) on(new THREE.BoxGeometry(0.34, 0.05, 0.26), cabbage, 0.3 + i * 0.5, 0.72);
      // 箸と、箸から垂れる麺
      const hang = [lit('#a5602a', 0.4), lit('#bb7636', 0.4)];
      for (let i = 0; i < 9; i++) {
        const x = 0.2 + i * 0.075;
        const pts = [[x, 1.35, -0.08], [x, 1.42, 0.08], [x - 0.02, 1, 0.2], [x + 0.05, 0.5, 0.14], [x - 0.04, 0.05, 0.12]];
        add(g, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(([a, b, c]) => new THREE.Vector3(a, b, c))), 14, 0.05, 5), hang[i % 2]);
      }
      for (const [y, z] of [[1.3, 0.04], [1.5, 0.1]]) add(g, tube(0.075, 0.045, 2.5, 8), lit('#c8322a'), 1.15, y + 0.2, z).rotation.z = -1.35;
    },
    goods(g) {
      // 鉄板の焼きそばと、パック詰め
      add(g, new THREE.BoxGeometry(3.8, 0.24, 1.05), std('#26262a', 0.35), -1.4, 0.12);
      noodles(g, 1.5, 0.6, 0.45, 56, 0.045, -1.4, 0.24);
      const pack = std('#fdfdf6', 0.3);
      const ginger = lit('#f0203c');
      for (const [x, y] of [[1.4, 0.12], [2.7, 0.12]]) {
        add(g, new THREE.BoxGeometry(1.15, 0.24, 0.8), pack, x, y);
        noodles(g, 0.48, 0.32, 0.33, 12, 0.04, x, y + 0.12);
        add(g, new THREE.BoxGeometry(0.2, 0.08, 0.12), ginger, x + 0.1, y + 0.45, 0.08);
      }
    },
  },
  {
    name: 'かき氷', color: '#38a8d8', noren: '#2a86a8', light: '#f4fcff', roof: 'slope', keeper: { cloth: '#f4fcff', head: '#38a8d8' },
    sign(g) {
      const ice = add(g, new THREE.ConeGeometry(1.15, 1.7, 20), lit('#f4fcff', 0.9), 0, 0.55);
      ice.scale.z = 0.95;
      add(g, new THREE.ConeGeometry(0.78, 1.15, 20), lit('#ff4f6a', 0.5), 0, 0.88);
      add(g, tube(1.2, 0.6, 0.9, 20), lit('#58c4ee', 0.2), 0, -0.72);
    },
    goods(g) {
      // シロップの瓶と、かき氷のカップ
      row(4, 0.55, (x, i) => {
        const c = lit(['#ff4f6a', '#4fc46a', '#ffd23e', '#4a8af0'][i], 0.15);
        add(g, tube(0.19, 0.19, 0.75), c, x - 2, 0.38);
        add(g, tube(0.07, 0.12, 0.28), std('#ffffff'), x - 2, 0.88);
      });
      row(4, 0.95, (x, i) => {
        add(g, tube(0.36, 0.22, 0.45), std('#ffffff', 0.4), x + 1.35, 0.23);
        add(g, new THREE.ConeGeometry(0.36, 0.6, 14), lit(['#ff8a9c', '#8fe0a0', '#ffe37a', '#8ab8ff'][i], 0.9), x + 1.35, 0.74);
      });
    },
  },
  {
    name: '射的', color: '#3f9a5a', noren: '#3f7d46', light: '#fff8d8', roof: 'gable', keeper: { cloth: '#2f6e42', head: '#ffd45e' },
    sign(g) {
      target(g, 1.35, 0, 0.1, 0.3);
    },
    goods(g) {
      // ひな壇の景品 (箱・だるま・小さな的)
      add(g, new THREE.BoxGeometry(6.6, 0.45, 0.5), std('#c3202b'), 0, 0.22, -0.3);
      const boxes = [std('#ffd45e'), std('#4a8af0'), std('#f08cc0')];
      row(7, 0.95, (x, i) => {
        if (i % 3 === 1) {
          add(g, ball(0.34), std('#d8202a', 0.3), x, 0.75, -0.3);
          add(g, ball(0.21), std('#fff3dc'), x, 0.8, -0.1);
        } else {
          add(g, new THREE.BoxGeometry(0.5, 0.45 + (i % 2) * 0.3, 0.35), boxes[i % 3], x, 0.68 + (i % 2) * 0.15, -0.3);
        }
      });
      // 台に置いたコルク銃
      const gun = add(g, tube(0.07, 0.07, 2, 8), std('#3a2a22', 0.4), 1.6, 0.12, 0.35);
      gun.rotation.z = Math.PI / 2;
      add(g, new THREE.BoxGeometry(0.7, 0.24, 0.12), std('#8a4b24'), 2.8, 0.12, 0.35);
    },
  },
];

const W = 7.6;

function buildStall(s: Stall, i: number, person: Person) {
  const g = new THREE.Group();
  add(g, new THREE.PlaneGeometry(W, 5), new THREE.MeshBasicMaterial({ color: '#ffc878', toneMapped: false }), 0, 2.6, -2.2);
  if (s.floor) s.floor(g, person);
  else add(g, new THREE.BoxGeometry(W, 1.9, 1.2), new THREE.MeshStandardMaterial({ map: stripeTexture(s.color, s.light, 8), roughness: 0.8 }), 0, 0.95, 0.6);

  const cloth = new THREE.MeshStandardMaterial({ map: stripeTexture(s.color, s.light, 7), roughness: 0.85, emissive: s.color, emissiveIntensity: 0.12 });
  if (s.roof === 'slope') {
    add(g, new THREE.BoxGeometry(W + 1, 0.14, 4.4), cloth, 0, 5.7, -0.1).rotation.x = 0.3;
  } else {
    // 山形の屋根。正面は三角の布でふさぐ
    const half = W / 2 + 0.5;
    const rise = 1.5;
    for (const side of [-1, 1]) {
      add(g, new THREE.BoxGeometry(Math.hypot(half, rise), 0.14, 4.2), cloth, (side * half) / 2, 5.1 + rise / 2, -0.1)
        .rotation.z = -side * Math.atan2(rise, half);
    }
    const front = new THREE.Shape([[-half, 0], [half, 0], [0, rise]].map(([x, y]) => new THREE.Vector2(x, y)));
    add(g, new THREE.ShapeGeometry(front), lit(s.light, 0.85), 0, 5.05, 1.9);
  }

  const name = norenTexture(s.name, s.noren);
  add(g, new THREE.PlaneGeometry(W, 1.7), new THREE.MeshStandardMaterial({
    map: name, emissive: '#ffffff', emissiveMap: name, emissiveIntensity: 0.55, side: THREE.DoubleSide,
  }), 0, 4.25, 1.95);
  for (const x of [-W / 2, W / 2]) add(g, new THREE.BoxGeometry(0.22, 5.2, 0.22), std('#7a4526', 0.8), x, 2.6, 1.5);

  const sign = new THREE.Group();
  s.sign(sign);
  sign.position.set(0, s.roof === 'gable' ? 7.7 : 7.3, 0.6);
  const goods = new THREE.Group();
  s.goods?.(goods);
  goods.position.set(0, 1.9, 0.6);
  const keeper = person(s.keeper.cloth, s.keeper.head);
  keeper.position.set(Math.sin(i * 4) * 1.6, 0.9, -0.9);
  g.add(sign, goods, keeper);
  return g;
}

/** 動かない部品を材質ごとに1つにまとめ、描画の回数を減らす */
function merge(g: THREE.Group) {
  g.updateMatrixWorld(true);
  const parts = new Map<THREE.Material, THREE.BufferGeometry[]>();
  g.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const list = parts.get(o.material) ?? [];
    list.push(o.geometry.clone().applyMatrix4(o.matrixWorld));
    parts.set(o.material, list);
  });
  const merged = new THREE.Group();
  for (const [mat, list] of parts) merged.add(new THREE.Mesh(mergeGeometries(list), mat));
  return merged;
}

/** 参道の向こうに並ぶ屋台。原点は列の中央の地面 */
export function buildStalls(person: Person) {
  const all = new THREE.Group();
  STALLS.forEach((s, i) => {
    const g = merge(buildStall(s, i, person));
    g.position.x = (i - (STALLS.length - 1) / 2) * 10.2;
    all.add(g);
  });
  return all;
}
