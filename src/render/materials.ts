import * as T from 'three';
import type { TableStyle } from './table-styles';

function surface(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h;
  draw(canvas.getContext('2d')!);
  const texture = new T.CanvasTexture(canvas); texture.colorSpace = T.SRGBColorSpace; texture.anisotropy = 8;
  return texture;
}
function noise(seed: number) { return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296; }
export function tableMaterials(style: TableStyle) {
  const [r, g, b] = style.cloth;
  const cloth = surface(1024, 512, c => {
    const rand = noise(2), image = c.createImageData(1024, 512);
    for (let i = 0; i < 1024 * 512; i++) {
      const x = i % 1024, y = i >> 10;
      const falloff = 1 - .25 * ((x / 1024 - .45) ** 2 + (y / 512 - .43) ** 2);
      const n = (rand() - .5) * 10 + ((x + y) % 4 < 2 ? 2 : -2);
      const j = i * 4;
      image.data[j] = r * falloff + n;
      image.data[j + 1] = g * falloff + n;
      image.data[j + 2] = b * falloff + n;
      image.data[j + 3] = 255;
    }
    c.putImageData(image, 0, 0);
  });
  const wood = style.grain ? surface(512, 128, c => {
    c.fillStyle = style.rail; c.fillRect(0, 0, 512, 128);
    const rand = noise(38);
    for (let i = 0; i < 490; i++) {
      const y = rand() * 128, a = rand() * 4, f = 40 + rand() * 45;
      c.strokeStyle = rand() > .5 ? `rgba(24,8,3,${rand() * .27})` : `rgba(235,155,87,${rand() * .18})`;
      c.lineWidth = .35 + rand() * 1.8; c.beginPath();
      for (let x = 0; x <= 512; x += 4) c.lineTo(x, y + a * Math.sin(x / f + y));
      c.stroke();
    }
  }) : null;
  const lining = surface(128, 128, c => {
    const g = c.createRadialGradient(58, 69, 2, 64, 64, 62);
    g.addColorStop(0, '#080907'); g.addColorStop(.67, '#10110d');
    g.addColorStop(.85, '#252219'); g.addColorStop(1, '#514336');
    c.fillStyle = g; c.fillRect(0, 0, 128, 128);
  });
  return {
    cloth: new T.MeshStandardMaterial({ map: cloth, roughness: .96 }),
    cushion: new T.MeshStandardMaterial({ color: style.cushion, roughness: .91 }),
    rail: new T.MeshStandardMaterial({ map: wood, color: wood ? '#fff' : style.rail, roughness: style.grain ? .5 : .36, metalness: style.grain ? .03 : .35 }),
    trim: new T.MeshStandardMaterial({ color: style.trim, roughness: .57 }),
    leather: new T.MeshStandardMaterial({ color: '#29221a', roughness: .88 }),
    hole: new T.MeshBasicMaterial({ map: lining }),
    lip: new T.MeshBasicMaterial({ color: style.pocket }),
    sight: new T.MeshStandardMaterial({ color: style.sight, roughness: .37, metalness: .22 }),
    mark: new T.MeshBasicMaterial({ color: style.mark, opacity: .47, transparent: true }),
    string: new T.MeshBasicMaterial({ color: style.mark, opacity: .16, transparent: true }),
  };
}
export function shadowTexture() {
  return surface(128, 128, c => {
    const g = c.createRadialGradient(64, 64, 3, 64, 64, 62);
    g.addColorStop(0, 'rgba(0,8,6,.78)'); g.addColorStop(.42, 'rgba(0,8,6,.58)'); g.addColorStop(1, 'rgba(0,8,6,0)');
    c.fillStyle = g; c.fillRect(0, 0, 128, 128);
  });
}
// Saturated resin pigments; each stripe uses the same color as its solid partner.
const colors = ['#f1eadb', '#dfa209', '#0b4199', '#a81120', '#542184', '#df590c', '#075b3d', '#602030', '#100f14'];
export const ballColor = (id: number) => colors[id > 8 ? id - 8 : id];

function cueBallTexture() {
  const width = 512, height = 256;
  return surface(width, height, c => {
    c.fillStyle = ballColor(0);
    c.fillRect(0, 0, width, height);
    const image = c.getImageData(0, 0, width, height), pixels = image.data;
    const columns = Array.from({ length: width }, (_, x) => {
      const phi = (x + .5) * 2 * Math.PI / width;
      return Math.max(Math.abs(Math.cos(phi)), Math.abs(Math.sin(phi)));
    });
    const edge = Math.cos(.26), inner = Math.cos(.245);
    for (let y = 0; y < height; y++) {
      const theta = (y + .5) * Math.PI / height;
      const pole = Math.abs(Math.cos(theta)), ring = Math.sin(theta);
      for (let x = 0; x < width; x++) {
        // Angular distance to the nearest of the six directions ±X, ±Y and ±Z.
        // Drawing on the sphere keeps pole and seam dots round on the ball.
        const nearest = Math.max(pole, ring * columns[x]);
        if (nearest <= edge) continue;
        const coverage = Math.min(1, (nearest - edge) / (inner - edge));
        const i = 4 * (y * width + x);
        pixels[i] += (181 - pixels[i]) * coverage;
        pixels[i + 1] += (26 - pixels[i + 1]) * coverage;
        pixels[i + 2] += (46 - pixels[i + 2]) * coverage;
      }
    }
    c.putImageData(image, 0, 0);
  });
}

// Printed dots and numbers rotate with the sphere. A hovered object ball gets an upright label.
export function ballMaterial(id: number, numbers = false) {
  const map = id === 0 ? cueBallTexture() : surface(1024, 512, c => {
    const color = ballColor(id);
    c.fillStyle = id > 8 ? '#eee9db' : color; c.fillRect(0, 0, 1024, 512);
    if (id > 8) { c.fillStyle = color; c.fillRect(0, 130, 1024, 252); }
    if (numbers && id) for (const x of [256, 768]) {
      c.save(); c.translate(x, 256);
      c.fillStyle = 'rgba(18,16,10,.5)'; c.beginPath(); c.arc(0, 0, 71, 0, 2 * Math.PI); c.fill();
      c.fillStyle = '#fff7e6'; c.beginPath(); c.arc(0, 0, 65, 0, 2 * Math.PI); c.fill();
      c.fillStyle = '#191813'; c.font = 'bold 86px Arial'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(String(id), 0, 4); c.restore();
    }
  });
  // A softer resin reflection under a tighter polish catches the room lights
  // without making the pigments look metallic.
  return new T.MeshPhysicalMaterial({
    map, roughness: .20, ior: 1.57, specularIntensity: .9,
    clearcoat: 1, clearcoatRoughness: .085,
  });
}
// Camera-facing number sticker. The sphere texture carries only the solid/stripe
// color; the digit rides on top of the ball so it stays readable at any spin.
export function numberTexture(id: number) {
  return surface(128, 128, c => {
    c.translate(64, 64);
    c.fillStyle = 'rgba(18,16,10,.55)'; c.beginPath(); c.arc(0, 0, 62, 0, 2 * Math.PI); c.fill();
    c.fillStyle = '#fff7e6'; c.beginPath(); c.arc(0, 0, 56, 0, 2 * Math.PI); c.fill();
    c.fillStyle = '#191813'; c.font = 'bold 74px Arial'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(String(id), 0, 3);
  });
}
