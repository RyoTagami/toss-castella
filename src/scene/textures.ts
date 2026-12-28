import * as THREE from 'three';
import logoUrl from '../assets/logo.svg';

export const FONT = '"Mochiy Pop One", sans-serif';

let logo: HTMLImageElement;

/** canvas に描く前にフォントとロゴを読み込んでおく */
export async function loadTextureSources() {
  logo = new Image();
  logo.src = logoUrl;
  await Promise.all([logo.decode(), document.fonts.load(`40px ${FONT}`, '祭カステラ')]);
}

export function rng(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
}

function paint(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d')!);
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function woodTexture() {
  const r = rng(7);
  const t = paint(512, 512, (g) => {
    for (let i = 0; i < 4; i++) {
      const y = i * 128;
      g.fillStyle = ['#a8693a', '#b57443', '#9d6035', '#b06d3d'][i];
      g.fillRect(0, y, 512, 128);
      for (let k = 0; k < 26; k++) {
        const yy = y + r() * 128;
        g.strokeStyle = `rgba(70,32,12,${0.06 + r() * 0.16})`;
        g.lineWidth = 0.8 + r() * 2;
        g.beginPath();
        g.moveTo(0, yy);
        g.bezierCurveTo(170, yy + r() * 10 - 5, 340, yy + r() * 10 - 5, 512, yy);
        g.stroke();
      }
      g.fillStyle = 'rgba(40,16,6,.65)';
      g.fillRect(0, y, 512, 4);
      g.fillStyle = 'rgba(255,220,170,.16)';
      g.fillRect(0, y + 4, 512, 3);
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export function grassTexture() {
  const r = rng(11);
  const t = paint(256, 256, (g) => {
    g.fillStyle = '#4b8a3c';
    g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 1500; i++) {
      g.strokeStyle = ['#5fa348', '#3d7633', '#74b455', '#46843a'][Math.floor(r() * 4)];
      const x = r() * 256;
      const y = r() * 256;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + r() * 6 - 3, y - 4 - r() * 7);
      g.stroke();
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export function skyTexture() {
  const r = rng(5);
  return paint(1024, 512, (g) => {
    const grad = g.createLinearGradient(0, 0, 0, 290);
    grad.addColorStop(0, '#141238');
    grad.addColorStop(0.45, '#372a68');
    grad.addColorStop(0.75, '#8a4a7d');
    grad.addColorStop(0.92, '#e8815f');
    grad.addColorStop(1, '#ffb975');
    g.fillStyle = grad;
    g.fillRect(0, 0, 1024, 512);
    for (let i = 0; i < 260; i++) {
      const y = r() * 170;
      g.fillStyle = `rgba(255,245,220,${(1 - y / 190) * (0.35 + r() * 0.6)})`;
      g.beginPath();
      g.arc(r() * 1024, y, 0.4 + r() * 0.8, 0, 7);
      g.fill();
    }
  });
}

export function glowTexture() {
  return paint(128, 128, (g) => {
    const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.35, 'rgba(255,255,255,.55)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
  });
}

export function lanternTexture(text: string, red: boolean) {
  return paint(512, 256, (g) => {
    g.fillStyle = red ? '#ff4b2e' : '#fff0c4';
    g.fillRect(0, 0, 512, 256);
    g.fillStyle = 'rgba(90,20,0,.2)';
    for (let y = 0; y < 256; y += 21) g.fillRect(0, y, 512, 4);
    g.fillStyle = red ? '#fff3cf' : '#c3202b';
    g.font = `120px ${FONT}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    // 球のUVの継ぎ目を避け、前後の2面に文字を入れる
    g.save();
    g.scale(0.72, 1);
    g.fillText(text, 128 / 0.72, 134);
    g.fillText(text, 384 / 0.72, 134);
    g.restore();
  });
}

export function norenTexture(text: string, color: string) {
  return paint(512, 160, (g) => {
    g.fillStyle = color;
    g.fillRect(0, 0, 512, 160);
    g.fillStyle = '#fff8e7';
    g.font = `92px ${FONT}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, 256, 86, 480);
    g.fillStyle = 'rgba(0,0,0,.25)';
    for (let x = 128; x < 512; x += 128) g.fillRect(x - 1, 50, 3, 110);
  });
}

export function stripeTexture(a: string, b: string, n: number) {
  return paint(512, 32, (g) => {
    for (let i = 0; i < n * 2; i++) {
      g.fillStyle = i % 2 ? a : b;
      g.fillRect((i * 512) / (n * 2), 0, 512 / (n * 2) + 1, 32);
    }
  });
}

export function bagTexture(front: boolean) {
  return paint(520, 640, (g) => {
    g.fillStyle = '#f7ead0';
    g.fillRect(0, 0, 520, 640);
    g.fillStyle = '#d8343a';
    for (let x = 20; x < 520; x += 80) g.fillRect(x, 0, 40, 640);
    g.fillStyle = 'rgba(120,70,30,.09)';
    g.fillRect(0, 0, 14, 640);
    g.fillRect(506, 0, 14, 640);
    if (!front) return;
    g.fillStyle = '#fff8e7';
    g.strokeStyle = '#d8343a';
    g.lineWidth = 8;
    g.beginPath();
    g.ellipse(260, 345, 236, 150, 0, 0, 7);
    g.fill();
    g.stroke();
    g.drawImage(logo, 62, 248, 396, 186);
  });
}

export function lidTexture() {
  return paint(1024, 512, (g) => {
    g.drawImage(logo, 60, 30, 904, 426);
  });
}

/** 蓋の両端に並ぶ空気穴の抜き型 (白 = 残す、黒 = 穴) */
export function punchedTexture() {
  return paint(1024, 512, (g) => {
    g.fillStyle = '#fff';
    g.fillRect(0, 0, 1024, 512);
    g.fillStyle = '#000';
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 9; j++) {
        for (const x of [30 + i * 38, 994 - i * 38]) {
          g.beginPath();
          g.ellipse(x, 44 + j * 50 + (i % 2) * 25, 12, 15, 0, 0, 7);
          g.fill();
        }
      }
    }
  });
}

export function uchiwaTexture() {
  return paint(256, 256, (g) => {
    g.fillStyle = '#fdf3dc';
    g.fillRect(0, 0, 256, 256);
    g.fillStyle = '#c3202b';
    g.beginPath();
    g.arc(128, 128, 92, 0, 7);
    g.fill();
    g.fillStyle = '#fff8e7';
    g.font = `120px ${FONT}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('祭', 128, 136);
  });
}
