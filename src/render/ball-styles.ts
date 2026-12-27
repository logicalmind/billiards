export type BallStyle = {
  name: string;
  colors: readonly string[];
  cap: string;
  stripeInset: number;
  stripeEdge?: string;
  badge: string;
  ink: string;
  serif?: boolean;
  roughness: number;
  clearcoat: number;
};

// Colors are indexed by ball number minus one. Stripes share their solid partner's pigment.
export const ballStyles = {
  classic: {
    name: 'Classic Resin', colors: ['#dfa209', '#0b4199', '#a81120', '#542184', '#df590c', '#075b3d', '#602030', '#100f14'],
    cap: '#eee9db', stripeInset: 130 / 512, badge: '#fff7e6', ink: '#191813', roughness: .2, clearcoat: 1,
  },
  broadcast: {
    name: 'TV Contrast', colors: ['#ffcf15', '#328bda', '#df192d', '#ef6da4', '#fa721c', '#36aa6b', '#8d6048', '#101118'],
    cap: '#fafafa', stripeInset: .21, badge: '#ffffff', ink: '#11151d', roughness: .19, clearcoat: .9,
  },
  vintage: {
    name: 'Vintage Ivory', colors: ['#bc891e', '#3e6682', '#933f32', '#60465c', '#bd623c', '#596841', '#7d5145', '#272321'],
    cap: '#e4d1ac', stripeInset: .28, stripeEdge: '#ae936c', badge: '#f0ddbb', ink: '#382119', serif: true, roughness: .32, clearcoat: .45,
  },
  neon: {
    name: 'Neon Arcade', colors: ['#f2d948', '#479af4', '#fa4b65', '#9e51ed', '#ff881f', '#2ddd8e', '#d95bbb', '#171522'],
    cap: '#e7eff8', stripeInset: .225, stripeEdge: '#3a345b', badge: '#211936', ink: '#f5efff', roughness: .16, clearcoat: 1,
  },
  pastel: {
    name: 'Pastel Satin', colors: ['#eac166', '#72a8dc', '#e7848c', '#ad8ed8', '#efad7c', '#81bd9e', '#ad6d84', '#302d39'],
    cap: '#f9f0e9', stripeInset: .29, badge: '#fdf2ea', ink: '#32273d', roughness: .35, clearcoat: .28,
  },
} satisfies Record<string, BallStyle>;

export type BallStyleId = keyof typeof ballStyles;
export const ballStyleIds = Object.keys(ballStyles) as BallStyleId[];

export function ballColor(style: BallStyle, id: number) { return style.colors[id > 8 ? id - 9 : id - 1]; }

export function ballStylePreference(value: string | null): BallStyleId | 'random' {
  return value === 'random' ? value : ballStyleIds.find(id => id === value) ?? 'classic';
}

export function randomBallStyle(previous?: BallStyleId) {
  const choices = ballStyleIds.filter(id => id !== previous);
  return choices[Math.floor(Math.random() * choices.length)];
}
