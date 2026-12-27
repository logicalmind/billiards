export type TableStyle = {
  name: string;
  cloth: readonly [number, number, number];
  cushion: string;
  rail: string;
  grain?: boolean;
  trim: string;
  pocket: string;
  sight: string;
  mark: string;
  corner: number;
  panel: number;
  sightShape: 'diamond' | 'dot' | 'bar';
};

// These profiles change the visible cabinet and finish, never the playing geometry.
export const tableStyles = {
  classic: {
    name: 'Classic Club', cloth: [15, 87, 59], cushion: '#1b654b', rail: '#482c1d', grain: true,
    trim: '#2b1c13', pocket: '#50422f', sight: '#f4dc9d', mark: '#77ab8c', corner: 0, panel: .063, sightShape: 'diamond',
  },
  tournament: {
    name: 'Tournament Blue', cloth: [25, 93, 152], cushion: '#1b477b', rail: '#292d36',
    trim: '#151921', pocket: '#6b7887', sight: '#dceaf5', mark: '#a2d6f8', corner: .035, panel: .053, sightShape: 'bar',
  },
  heritage: {
    name: 'Heritage Red', cloth: [125, 29, 45], cushion: '#641724', rail: '#834326', grain: true,
    trim: '#432117', pocket: '#866033', sight: '#ffce7d', mark: '#e9a395', corner: .063, panel: .065, sightShape: 'diamond',
  },
  slate: {
    name: 'Midnight Slate', cloth: [55, 60, 67], cushion: '#30343b', rail: '#6b737e',
    trim: '#292d33', pocket: '#89929e', sight: '#f6f0dc', mark: '#bcc9d7', corner: .018, panel: .043, sightShape: 'dot',
  },
  retro: {
    name: 'Retro Teal', cloth: [24, 110, 106], cushion: '#175451', rail: '#a58c64',
    trim: '#69583b', pocket: '#a68d6b', sight: '#38271b', mark: '#a8e0cd', corner: .09, panel: .061, sightShape: 'dot',
  },
  velvet: {
    name: 'Royal Violet', cloth: [70, 39, 107], cushion: '#44285d', rail: '#3d282e', grain: true,
    trim: '#281d2a', pocket: '#78617d', sight: '#e9bedf', mark: '#c5a4df', corner: .05, panel: .051, sightShape: 'bar',
  },
} satisfies Record<string, TableStyle>;

export type TableStyleId = keyof typeof tableStyles;
export const tableStyleIds = Object.keys(tableStyles) as TableStyleId[];

export function tableStylePreference(value: string | null): TableStyleId | 'random' {
  return value === 'random' ? value : tableStyleIds.find(id => id === value) ?? 'classic';
}

export function randomTableStyle(previous?: TableStyleId) {
  const choices = tableStyleIds.filter(id => id !== previous);
  return choices[Math.floor(Math.random() * choices.length)];
}
