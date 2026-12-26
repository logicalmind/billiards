import { D, FOOT, HEAD, vec, type V2 } from './geometry';

export type Mode = 'eight' | 'nine' | 'free';
export type Placement = { id: number; p: V2 };
export function rack(mode: Mode, seed = 1): Placement[] {
  const rows = mode === 'nine' ? [1, 2, 3, 2, 1] : [1, 2, 3, 4, 5];
  let state = seed >>> 0;
  const random = () => (state = (Math.imul(1664525, state) + 1013904223) >>> 0) / 4294967296;
  const ids = Array.from({ length: mode === 'nine' ? 9 : 15 }, (_, i) => i + 1);
  for (let i = ids.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }
  function put(index: number, id: number) {
    const from = ids.indexOf(id);
    [ids[index], ids[from]] = [ids[from], ids[index]];
  }
  if (mode === 'nine') { put(0, 1); put(4, 9); }
  if (mode === 'eight') {
    put(4, 8);
    const solid = ids.find(id => id < 8)!, stripe = ids.find(id => id > 8)!;
    const flip = random() < .5;
    put(10, flip ? solid : stripe);
    put(14, flip ? stripe : solid);
  }
  let i = 0;
  const gap = D + .000025;
  return [{ id: 0, p: vec(HEAD - .12, 0) }, ...rows.flatMap((n, row) => Array.from({ length: n }, (_, col) => ({
    id: ids[i++], p: vec(FOOT + row * gap * Math.sqrt(3) / 2, (col - (n - 1) / 2) * gap),
  })))];
}
