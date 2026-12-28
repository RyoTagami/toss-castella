import * as THREE from 'three';
import type { Stage } from './stage';
import { glowTexture } from './textures';

interface Puff {
  s: THREE.Sprite;
  v: THREE.Vector3;
  age: number;
  life: number;
  size: number;
}

export class Steam {
  private pool: Puff[] = [];
  private next = 0;

  constructor(stage: Stage) {
    const map = glowTexture();
    for (let i = 0; i < 70; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, color: '#fff6ee', transparent: true, opacity: 0, depthWrite: false }));
      s.visible = false;
      stage.scene.add(s);
      this.pool.push({ s, v: new THREE.Vector3(), age: 0, life: 1, size: 1 });
    }
    stage.onUpdate((dt) => {
      for (const p of this.pool) {
        if (!p.s.visible) continue;
        p.age += dt;
        const k = p.age / p.life;
        if (k >= 1) {
          p.s.visible = false;
          continue;
        }
        p.v.multiplyScalar(Math.exp(-1.6 * dt));
        p.v.y += 1.1 * dt;
        p.s.position.addScaledVector(p.v, dt);
        p.s.scale.setScalar(p.size * (0.5 + k * 1.6));
        p.s.material.opacity = 0.42 * Math.min(1, k * 6) * (1 - k);
      }
    });
  }

  puff(at: THREE.Vector3, v: THREE.Vector3, size = 1, life = 1.3, color = '#fff6ee') {
    const p = this.pool[this.next++ % this.pool.length];
    p.s.visible = true;
    p.s.material.color.set(color);
    p.s.position.copy(at);
    p.v.copy(v);
    p.age = 0;
    p.life = life * (0.8 + Math.random() * 0.4);
    p.size = size;
  }

  /** 蓋のすき間からの「シュポッ」 */
  jet(side: -1 | 1, z: number) {
    for (let i = 0; i < 5; i++) {
      this.puff(
        new THREE.Vector3(side * 6, 0.7, z + (Math.random() - 0.5) * 0.5),
        new THREE.Vector3(side * (2 + Math.random() * 3), 1.2 + Math.random(), (Math.random() - 0.5) * 0.8),
        1.1, 1.2,
      );
    }
  }
}
