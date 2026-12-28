import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { bagTexture, uchiwaTexture, woodTexture } from './textures';

export const COUNTER_Y = -0.93;

const shadow = <T extends THREE.Mesh>(m: T) => {
  m.castShadow = m.receiveShadow = true;
  return m;
};
const std = (color: string, roughness = 0.6, metalness = 0) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness });

export function buildCounter(scene: THREE.Scene) {
  const tex = woodTexture();
  tex.repeat.set(3, 2);
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.65 });
  // 手前の広い台と、蓋を支える細い台
  const main = shadow(new THREE.Mesh(new THREE.BoxGeometry(26, 0.5, 26), mat));
  main.position.set(0, COUNTER_Y - 0.25, 12.6);
  const tex2 = tex.clone();
  tex2.repeat.set(1, 1);
  const tray = shadow(new THREE.Mesh(
    new THREE.BoxGeometry(6.8, 0.5, 7.7), new THREE.MeshStandardMaterial({ map: tex2, roughness: 0.65 }),
  ));
  tray.position.set(0, COUNTER_Y - 0.25, -3.85);
  scene.add(main, tray);

  const props = new THREE.Group();
  scene.add(props);
  const at = (o: THREE.Object3D, x: number, y: number, z: number) => {
    o.position.set(x, COUNTER_Y + y, z);
    props.add(o);
    return o;
  };

  // タネのボウルと泡立て器
  const bowl = new THREE.Group();
  const shell = shadow(new THREE.Mesh(
    new THREE.LatheGeometry([[0, 0], [0.7, 0.02], [1.25, 0.5], [1.45, 1.1], [1.5, 1.12]].map(([x, y]) => new THREE.Vector2(x, y)), 40),
    new THREE.MeshStandardMaterial({ color: '#dcd8d2', metalness: 0.8, roughness: 0.25, side: THREE.DoubleSide }),
  ));
  const batter = new THREE.Mesh(new THREE.CircleGeometry(1.33, 40), std('#ffe59a', 0.3));
  batter.rotation.x = -Math.PI / 2;
  batter.position.y = 0.8;
  const whisk = shadow(new THREE.Mesh(new THREE.CapsuleGeometry(0.1, 1.9, 6, 10), std('#8a4b24')));
  whisk.position.set(0.75, 1.35, 0.1);
  whisk.rotation.z = -0.95;
  bowl.add(shell, batter, whisk);
  const right = [at(bowl, 5.9, 0, 5.2)];

  // 粉砂糖の缶と串立て
  const can = new THREE.Group();
  const body = shadow(new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 1.2, 28), std('#2f6fb3', 0.35)));
  body.position.y = 0.6;
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.51, 0.51, 0.45, 28), std('#fff8e7'));
  band.position.y = 0.6;
  const cap = shadow(new THREE.Mesh(new THREE.SphereGeometry(0.5, 28, 10, 0, 7, 0, Math.PI / 2), std('#d9d9de', 0.25, 0.8)));
  cap.scale.y = 0.6;
  cap.position.y = 1.2;
  can.add(body, band, cap);
  right.push(at(can, 5.1, 0, 2.6));

  const cup = new THREE.Group();
  const cupBody = shadow(new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.45, 1.1, 24, 1, true),
    new THREE.MeshStandardMaterial({ color: '#c3202b', roughness: 0.4, side: THREE.DoubleSide })));
  cupBody.position.y = 0.55;
  cup.add(cupBody);
  for (let i = 0; i < 9; i++) {
    const s = shadow(new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 2, 6), std('#e8c890')));
    const a = i * 2.4;
    s.position.set(Math.cos(a) * 0.28, 1.05, Math.sin(a) * 0.28);
    s.rotation.set(Math.sin(a) * 0.2, 0, -Math.cos(a) * 0.2);
    cup.add(s);
  }
  at(cup, -4.6, 0, 1.6);

  // 重ねた紙袋
  const paper = std('#f5e6c8', 0.9);
  const printed = new THREE.MeshStandardMaterial({ map: bagTexture(true), roughness: 0.9 });
  for (let i = 0; i < 6; i++) {
    const b = shadow(new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.07, 2.5), i === 5 ? printed : paper));
    b.rotation.y = 0.25 + Math.sin(i * 7) * 0.07;
    at(b, -5.4, 0.04 + i * 0.075, 5);
  }

  // うちわ (縦長画面では手前に見える)
  const fan = new THREE.Group();
  const disc = shadow(new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.25, 0.05, 40), [
    std('#c3202b'), new THREE.MeshStandardMaterial({ map: uchiwaTexture(), roughness: 0.8 }), std('#fdf3dc'),
  ]));
  disc.rotation.y = Math.PI / 2;
  const stick = shadow(new THREE.Mesh(new RoundedBoxGeometry(0.2, 0.08, 1.6, 2, 0.03), std('#d8b070')));
  stick.position.z = 1.9;
  fan.add(disc, stick);
  fan.rotation.y = 0.5;
  at(fan, -1.4, 0.07, 9.4);

  // 味見用の小皿
  const dish = shadow(new THREE.Mesh(
    new THREE.LatheGeometry([[0, 0.02], [0.7, 0.03], [1.05, 0.25], [1.1, 0.24], [0.75, 0], [0, 0]].map(([x, y]) => new THREE.Vector2(x, y)), 36),
    std('#e9f1f5', 0.2),
  ));
  at(dish, 1.9, 0, 9.3);
  /** 横画面の袋詰めで、袋に場所をゆずる小物 */
  return { right };
}

export const BAG = { w: 2.7, d: 1.9, h: 2.6 };

/** 口の開いた紙袋。原点は底面の中心 */
export function buildBag() {
  const { w, d, h } = BAG;
  const g = new THREE.Group();
  const side = (width: number, front: boolean) => {
    const geo = new THREE.PlaneGeometry(width, h, 24, 6);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const k = pos.getY(i) / h + 0.5;
      // 口をギザギザにし、上に向けて少し広げる
      if (k > 0.99) pos.setY(i, pos.getY(i) + (Math.round((pos.getX(i) / width + 0.5) * 24) % 2 ? 0.09 : 0));
      pos.setX(i, pos.getX(i) * (1 + 0.07 * k));
      pos.setZ(i, Math.sin(k * 5 + pos.getX(i) * 2) * 0.025);
    }
    geo.computeVertexNormals();
    const outside = shadow(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: bagTexture(front), roughness: 0.92 })));
    outside.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: '#f1e2c4', roughness: 0.95, side: THREE.BackSide })));
    return outside;
  };
  const lean = Math.atan((d * 0.035) / h);
  for (let i = 0; i < 4; i++) {
    const holder = new THREE.Group();
    const s = side(i % 2 ? d : w, i % 2 === 0);
    s.position.set(0, h / 2, (i % 2 ? w : d) / 2);
    s.rotation.x = lean;
    holder.rotation.y = (i * Math.PI) / 2;
    holder.add(s);
    g.add(holder);
  }
  const bottom = new THREE.Mesh(new THREE.PlaneGeometry(w, d), std('#e8d5ad', 0.9));
  bottom.rotation.x = -Math.PI / 2;
  bottom.position.y = 0.02;
  g.add(bottom);
  return g;
}

/** 全 total 個のうち n 個目の、袋の中での置き場所 (袋ローカル座標) */
export function bagSlot(n: number, total: number) {
  // 少なめでも口からのぞくよう、少しだけ底上げする
  const top = 0.45 + Math.floor((total - 1) / 6) * 0.66;
  const lift = THREE.MathUtils.clamp(BAG.h - top, 0, 0.75);
  const layer = Math.floor(n / 6);
  const i = n % 6;
  const jitter = (k: number) => Math.sin(n * 12.9 + k * 78.2) * 0.06;
  const shrink = layer >= 4 ? 0.82 : 1;
  return new THREE.Vector3(
    ((i % 3) - 1) * 0.86 * shrink + jitter(1),
    0.45 + lift + layer * 0.66 + jitter(2),
    (Math.floor(i / 3) - 0.5) * 0.88 * shrink + jitter(3),
  );
}

export const SCOOP = { length: 2.1, width: 2.05 };

/** 平たいスコップ。原点は皿の先端中央の底で、+x が先端 */
export function buildScoop() {
  const g = new THREE.Group();
  const steel = new THREE.MeshStandardMaterial({ color: '#d5d8dc', metalness: 0.85, roughness: 0.28, side: THREE.DoubleSide });
  const { length: L, width: W } = SCOOP;
  const box = (w: number, h: number, d: number, x: number, y: number, z: number) => {
    const m = shadow(new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, 0.02), steel));
    m.position.set(x, y, z);
    g.add(m);
    return m;
  };
  box(L, 0.05, W, -L / 2, 0, 0);
  box(L * 0.92, 0.5, 0.05, -L * 0.54, 0.24, W / 2).rotation.z = -0.1;
  box(L * 0.92, 0.5, 0.05, -L * 0.54, 0.24, -W / 2).rotation.z = -0.1;
  box(0.05, 0.7, W, -L, 0.34, 0);
  const handle = shadow(new THREE.Mesh(new THREE.CapsuleGeometry(0.13, 2, 6, 14), std('#9a5a2c')));
  handle.rotation.z = Math.PI / 2 - 0.35;
  handle.position.set(-L - 1.05, 0.85, 0);
  g.add(handle);
  return g;
}

export function scoopSlot(n: number) {
  const layer = Math.floor(n / 6);
  const i = n % 6;
  return new THREE.Vector3(
    -0.45 - (i % 3) * 0.66 - (layer ? 0.15 : 0),
    0.4 + layer * 0.55,
    (Math.floor(i / 3) - 0.5) * 0.92,
  );
}
