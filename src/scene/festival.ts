import * as THREE from 'three';
import type { Stage } from './stage';
import { glowTexture, grassTexture, lanternTexture, norenTexture, rng, skyTexture, stripeTexture } from './textures';

export const LAWN_Y = -4.2;
const BREEZE = new THREE.Vector2(1, 0.25);
/** 夕闇に沈む芝生の色味 */
const DUSK = '#7d83a6';

const STALLS: [string, string, string][] = [
  ['たこやき', '#c3202b', '#fff3dc'],
  ['りんごあめ', '#b3264f', '#ffe9ef'],
  ['金魚すくい', '#1f6fb5', '#eaf6ff'],
  ['わたあめ', '#d2568f', '#fff0f7'],
  ['やきそば', '#d9641c', '#fff3dc'],
  ['かき氷', '#2a86a8', '#eafaff'],
  ['射的', '#3f7d46', '#f3ffe9'],
];

/** 芝生・屋台通り・提灯・花火などの背景 */
export class Festival {
  /** タイトルでだけ見せる、手前の屋台の軒 */
  readonly eaves = new THREE.Group();
  private lanterns: { o: THREE.Object3D; phase: number }[] = [];
  private people: { o: THREE.Object3D; phase: number; x: number }[] = [];
  private bursts: { points: THREE.Points; vel: Float32Array; age: number; life: number }[] = [];
  private nextFirework = 2;
  onFirework: () => void = () => {};

  constructor(private stage: Stage) {
    const { scene } = stage;
    const r = rng(42);

    const skyTex = skyTexture();
    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(170, 32, 24),
      new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false, toneMapped: false }),
    );
    scene.add(sky);
    const glow = glowTexture();
    const moon = new THREE.Mesh(
      new THREE.CircleGeometry(5, 40),
      new THREE.MeshBasicMaterial({ color: '#fff4cf', fog: false, toneMapped: false }),
    );
    moon.position.set(34, 52, -130);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: '#ffd9a0', opacity: 0.4, fog: false, depthWrite: false }));
    halo.position.set(34, 52, -131);
    halo.scale.setScalar(30);
    scene.add(moon, halo);

    // 山なみ
    for (const [z, h, color] of [[-120, 17, '#3c2a5e'], [-95, 10, '#2b2148']] as const) {
      const s = new THREE.Shape();
      s.moveTo(-160, -10);
      for (let x = -160; x <= 160; x += 8) s.lineTo(x, h * (0.55 + 0.3 * Math.sin(x * 0.05 + z) + 0.15 * Math.sin(x * 0.13)));
      s.lineTo(160, -10);
      const hill = new THREE.Mesh(new THREE.ShapeGeometry(s), new THREE.MeshBasicMaterial({ color, fog: false }));
      hill.position.z = z;
      scene.add(hill);
    }

    // 芝生
    const gt = grassTexture();
    gt.repeat.set(30, 24);
    const lawn = new THREE.Mesh(new THREE.PlaneGeometry(200, 130), new THREE.MeshStandardMaterial({ map: gt, color: DUSK, roughness: 1 }));
    lawn.rotation.x = -Math.PI / 2;
    lawn.position.set(0, LAWN_Y, -35);
    lawn.receiveShadow = true;
    scene.add(lawn);

    this.buildGrass(r);

    // 参道
    const path = new THREE.Mesh(new THREE.PlaneGeometry(200, 9), new THREE.MeshStandardMaterial({ color: '#8f6d62', roughness: 1 }));
    path.rotation.x = -Math.PI / 2;
    path.position.set(0, LAWN_Y + 0.02, -28.5);
    scene.add(path);

    this.buildStalls();
    this.buildTrees(r);
    this.buildPeople(r);

    // 参道をまたぐ提灯
    for (const [z, y] of [[-23.5, 8.2], [-33, 11]] as const) {
      for (let span = -4; span < 3; span++) this.lanternString(span * 13 + 6.5, span * 13 + 19.5, y, z, 7);
    }
    this.buildEaves();

    const warm = new THREE.PointLight('#ff9a4a', 260, 40, 1.8);
    warm.position.set(0, 7, -26);
    scene.add(warm);

    stage.onUpdate((dt, t) => this.update(dt, t));
  }

  /** 風になびく草。揺れは頂点シェーダーで計算するので、本数が多くても軽い */
  private buildGrass(r: () => number) {
    // 先細りでしなった葉。根元は暗く、先は明るい
    const blade = new THREE.BufferGeometry();
    const pos: number[] = [];
    const col: number[] = [];
    for (const [y, w, bend, shade] of [[0, 0.055, 0, 0.42], [0.3, 0.05, 0.03, 0.75], [0.58, 0.032, 0.1, 1.05]]) {
      pos.push(-w, y, bend, w, y, bend);
      col.push(shade, shade, shade, shade, shade, shade);
    }
    pos.push(0, 0.82, 0.21);
    col.push(1.4, 1.4, 1.25);
    blade.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    blade.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    blade.setAttribute('normal', new THREE.Float32BufferAttribute(Array.from({ length: 7 }, () => [0, 0.95, 0.3]).flat(), 3));
    blade.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4, 3, 5, 4, 4, 5, 6]);

    const mat = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, vertexColors: true, color: '#6f9468', roughness: 0.9 });
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.windTime;
      shader.uniforms.uWind = { value: this.wind };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>
          uniform float uTime;
          uniform vec2 uWind;
          varying float vGust;`)
        .replace('#include <project_vertex>', `
          vec4 mvPosition = instanceMatrix * vec4(transformed, 1.0);
          vec3 root = instanceMatrix[3].xyz;
          // 芝生の上を左から右へ渡っていく風の波と、葉ごとの細かな震え
          float wave = sin(root.x * 0.32 - uTime * 1.5 + root.z * 0.18 + sin(root.z * 0.4 + uTime * 0.3) * 1.2);
          float gust = smoothstep(-0.3, 1.0, wave) * (0.65 + 0.35 * sin(uTime * 0.43 + root.x * 0.05));
          float flutter = sin(uTime * 5.5 + root.x * 7.0 + root.z * 5.0);
          float h = position.y * position.y;
          float lean = (0.1 + 0.62 * gust + 0.07 * flutter * (0.5 + gust)) * h;
          mvPosition.xz += lean * uWind;
          mvPosition.z += 0.05 * flutter * h;
          mvPosition.y -= lean * lean * 0.55 * dot(uWind, uWind);
          vGust = gust * position.y;
          mvPosition = modelViewMatrix * mvPosition;
          gl_Position = projectionMatrix * mvPosition;`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
          varying float vGust;`)
        // 裏向きの葉も、黒くつぶれず空の光を受ける
        .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
          normal = normalize(vNormal);`)
        // なびいた葉の裏が、夕日を受けて光る
        .replace('#include <color_fragment>', `#include <color_fragment>
          diffuseColor.rgb *= 1.0 + vGust * vec3(0.75, 0.7, 0.35);`);
    };

    const N = 28000;
    const blades = new THREE.InstancedMesh(blade, mat, N);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const c = new THREE.Color();
    for (let i = 0; i < N; i++) {
      const x = (r() - 0.5) * 66;
      const z = -0.7 - Math.pow(r(), 0.85) * 23;
      // 背丈と色にゆるいムラをつけ、株のまとまりを出す
      const clump = 0.5 + 0.25 * Math.sin(x * 0.9 + Math.sin(z * 0.7) * 2) + 0.25 * Math.sin(z * 1.3 + x * 0.4);
      const s = 0.65 + clump * 0.55 + r() * 0.45;
      e.set(r() * 0.5 - 0.25, r() * 6.3, r() * 0.5 - 0.25);
      m.compose(new THREE.Vector3(x, LAWN_Y, z), q.setFromEuler(e), new THREE.Vector3(0.8 + r() * 0.5, s, s));
      blades.setMatrixAt(i, m);
      blades.setColorAt(i, c.setHSL(0.245 + r() * 0.06 + clump * 0.03, 0.42 + r() * 0.12, 0.27 + r() * 0.12 + clump * 0.05));
    }
    blades.receiveShadow = true;
    blades.frustumCulled = false;
    this.stage.scene.add(blades);
  }

  private windTime = { value: 0 };
  /** 芝生と提灯をなびかせる風。ふだんは、左から右へのそよ風 */
  private wind = BREEZE.clone();
  private windTarget = BREEZE.clone();

  /** ゲームの風 (m/s) に合わせてなびかせる。null でそよ風に戻す */
  setWind(w: { x: number; z: number } | null) {
    if (w) this.windTarget.set(w.x, w.z).multiplyScalar(0.3);
    else this.windTarget.copy(BREEZE);
  }

  private lantern(size: number, map: THREE.Texture) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.SphereGeometry(size, 20, 14),
      new THREE.MeshBasicMaterial({ map, color: '#fff2e0', toneMapped: false, fog: false }),
    );
    body.scale.y = 1.22;
    body.rotation.y = -Math.PI / 2 - Math.PI;
    const capMat = new THREE.MeshStandardMaterial({ color: '#2a1712' });
    for (const s of [-1, 1]) {
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(size * 0.45, size * 0.45, size * 0.22, 16), capMat);
      cap.position.y = s * size * 1.18;
      g.add(cap);
    }
    g.add(body);
    this.lanterns.push({ o: g, phase: this.lanterns.length * 1.3 });
    return g;
  }

  private maps = [lanternTexture('祭', true), lanternTexture('祭', false)];

  private lanternString(x0: number, x1: number, y: number, z: number, n: number) {
    const { scene } = this.stage;
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 20; i++) {
      const k = i / 20;
      pts.push(new THREE.Vector3(x0 + (x1 - x0) * k, y - 1.3 * 4 * k * (1 - k), z));
    }
    scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: '#2a1712' })));
    for (let i = 0; i < n; i++) {
      const k = (i + 0.5) / n;
      const l = this.lantern(0.46, this.maps[i % 2]);
      l.position.set(x0 + (x1 - x0) * k, y - 5.2 * k * (1 - k) - 0.62, z);
      scene.add(l);
    }
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.15, y - LAWN_Y, 10), new THREE.MeshStandardMaterial({ color: '#4a2a1a' }));
    pole.position.set(x0, (y + LAWN_Y) / 2, z);
    scene.add(pole);
  }

  private buildStalls() {
    STALLS.forEach(([name, color, light], i) => {
      const g = new THREE.Group();
      const W = 7.6;
      const mat = new THREE.MeshStandardMaterial({ color: '#7a4526', roughness: 0.8 });
      const back = new THREE.Mesh(new THREE.PlaneGeometry(W, 5), new THREE.MeshBasicMaterial({ color: '#ffc878', toneMapped: false }));
      back.position.set(0, 2.6, -2.2);
      const counter = new THREE.Mesh(new THREE.BoxGeometry(W, 1.9, 1.2), new THREE.MeshStandardMaterial({ map: stripeTexture(color, light, 8), roughness: 0.8 }));
      counter.position.set(0, 0.95, 0.6);
      const roof = new THREE.Mesh(new THREE.BoxGeometry(W + 1, 0.14, 4.4), new THREE.MeshStandardMaterial({
        map: stripeTexture(color, light, 7), roughness: 0.85, emissive: color, emissiveIntensity: 0.12,
      }));
      roof.position.set(0, 5.7, -0.1);
      roof.rotation.x = 0.3;
      const noren = new THREE.Mesh(new THREE.PlaneGeometry(W, 1.7), new THREE.MeshStandardMaterial({
        map: norenTexture(name, color), emissive: '#ffffff', emissiveMap: norenTexture(name, color), emissiveIntensity: 0.55, side: THREE.DoubleSide,
      }));
      noren.position.set(0, 4.25, 1.75);
      g.add(back, counter, roof, noren);
      for (const x of [-W / 2, W / 2]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.22, 5.2, 0.22), mat);
        post.position.set(x, 2.6, 1.5);
        g.add(post);
      }
      // 店先の品物と店主
      for (let k = 0; k < 7; k++) {
        const ball = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 8), new THREE.MeshStandardMaterial({ color: k % 2 ? color : '#ffd27a', roughness: 0.4 }));
        ball.position.set(-2.9 + k * 0.97, 2.15, 0.7);
        g.add(ball);
      }
      const keeper = this.person('#2c4a86', true);
      keeper.position.set(Math.sin(i * 4) * 1.6, 0.9, -0.9);
      g.add(keeper);
      g.position.set((i - 3) * 10.2, LAWN_Y, -37);
      this.stage.scene.add(g);
    });
  }

  private buildTrees(r: () => number) {
    const trunk = new THREE.MeshStandardMaterial({ color: '#3a241c' });
    const leaf = ['#2c4a35', '#35583a', '#28412f'].map((color) => new THREE.MeshStandardMaterial({ color, roughness: 1, flatShading: true }));
    for (let i = 0; i < 26; i++) {
      const g = new THREE.Group();
      const t = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.6, 5, 7), trunk);
      t.position.y = 2.5;
      g.add(t);
      for (let k = 0; k < 3; k++) {
        const b = new THREE.Mesh(new THREE.IcosahedronGeometry(2.4 + r() * 1.3, 1), leaf[(i + k) % 3]);
        b.position.set((r() - 0.5) * 3, 5.2 + r() * 2, (r() - 0.5) * 2);
        g.add(b);
      }
      g.position.set((i - 13) * 6 + r() * 3, LAWN_Y, -50 - r() * 12);
      this.stage.scene.add(g);
    }
  }

  private person(color: string, keeper = false) {
    const g = new THREE.Group();
    const skin = new THREE.MeshStandardMaterial({ color: '#f2c39b', roughness: 0.8 });
    const cloth = new THREE.MeshStandardMaterial({ color, roughness: 0.9 });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.62, 2.1, 12), cloth);
    body.position.y = 1.15;
    const obi = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.54, 0.32, 12), new THREE.MeshStandardMaterial({ color: '#ffd45e' }));
    obi.position.y = 1.3;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.55, 16, 12), skin);
    head.position.y = 2.7;
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.6, 16, 10, 0, 7, 0, 1.75), new THREE.MeshStandardMaterial({ color: keeper ? '#ffffff' : '#2a1a18', roughness: 0.9 }));
    hair.position.set(0, 2.76, keeper ? -0.05 : 0.08);
    hair.rotation.x = keeper ? -0.35 : 0.2;
    g.add(body, obi, head, hair);
    return g;
  }

  private buildPeople(r: () => number) {
    const colors = ['#3a5fa8', '#d8607a', '#4f9a7a', '#7a4fa0', '#e08a3c', '#f0e6d8', '#27406e', '#c3202b'];
    for (let i = 0; i < 14; i++) {
      const o = this.person(colors[i % colors.length]);
      const s = i % 4 === 3 ? 0.7 : 1;
      o.scale.setScalar(s);
      const x = (i - 6.5) * 4 + r() * 2;
      o.position.set(x, LAWN_Y, -27 - r() * 5);
      o.rotation.y = r() * 2 - 1;
      this.people.push({ o, phase: r() * 6, x });
      this.stage.scene.add(o);
    }
  }

  private buildEaves() {
    const wood = new THREE.MeshStandardMaterial({ color: '#7a4526', roughness: 0.7 });
    for (const x of [-15, 15]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.5, 16, 0.5), wood);
      post.position.set(x, 6, -9);
      this.eaves.add(post);
    }
    for (const [i, x] of [-13, 13].entries()) {
      const l = this.lantern(0.95, this.maps[i]);
      l.position.set(x, 5.4, -8.6);
      this.eaves.add(l);
    }
    this.stage.scene.add(this.eaves);
  }

  private launch() {
    const N = 130;
    const pos = new Float32Array(N * 3);
    const vel = new Float32Array(N * 3);
    const origin = new THREE.Vector3((Math.random() - 0.5) * 70, 26 + Math.random() * 16, -88);
    for (let i = 0; i < N; i++) {
      const v = new THREE.Vector3().randomDirection().multiplyScalar(7 + (i % 2) * 5 + Math.random());
      origin.toArray(pos, i * 3);
      v.toArray(vel, i * 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const points = new THREE.Points(geo, new THREE.PointsMaterial({
      map: this.sparkMap, color: new THREE.Color().setHSL(Math.random(), 0.9, 0.68), size: 1.3, transparent: true,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false,
    }));
    points.frustumCulled = false;
    this.stage.scene.add(points);
    this.bursts.push({ points, vel, age: 0, life: 2.4 });
    this.onFirework();
  }

  private sparkMap = glowTexture();

  private update(dt: number, t: number) {
    this.windTime.value = t;
    this.wind.lerp(this.windTarget, 1 - Math.exp(-3 * dt));
    const tilt = (this.wind.x - BREEZE.x) * 0.22;
    for (const { o, phase } of this.lanterns) o.rotation.z = tilt + Math.sin(t * 1.2 + phase) * 0.07;
    for (const p of this.people) {
      p.o.position.x = p.x + Math.sin(t * 0.22 + p.phase) * 1.4;
      p.o.position.y = LAWN_Y + Math.abs(Math.sin(t * 2.6 + p.phase)) * 0.12;
    }
    this.nextFirework -= dt;
    if (this.nextFirework < 0) {
      this.launch();
      this.nextFirework = 1.6 + Math.random() * 3;
    }
    for (const b of [...this.bursts]) {
      b.age += dt;
      const pos = b.points.geometry.attributes.position;
      const drag = Math.exp(-1.5 * dt);
      for (let i = 0; i < pos.count; i++) {
        b.vel[i * 3] *= drag;
        b.vel[i * 3 + 1] = b.vel[i * 3 + 1] * drag - 2.2 * dt;
        b.vel[i * 3 + 2] *= drag;
        pos.setXYZ(i, pos.getX(i) + b.vel[i * 3] * dt, pos.getY(i) + b.vel[i * 3 + 1] * dt, pos.getZ(i) + b.vel[i * 3 + 2] * dt);
      }
      pos.needsUpdate = true;
      const mat = b.points.material as THREE.PointsMaterial;
      mat.opacity = Math.max(0, 1 - (b.age / b.life) ** 2);
      if (b.age > b.life) {
        b.points.removeFromParent();
        b.points.geometry.dispose();
        mat.dispose();
        this.bursts.splice(this.bursts.indexOf(b), 1);
      }
    }
  }
}
