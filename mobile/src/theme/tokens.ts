export const colors = {
  light: {
    bg: '#ffffff',
    surface: '#ffffff',
    'surface-2': '#f7f7f7',
    text: '#171717',
    dim: '#666666',
    border: '#e5e5e5',
    accent: '#0b8a5f',
    gold: '#b5a06a',
    'gold-ink': '#80683a',
    'gold-line': '#d9cfb3',
    'gold-soft': '#f4f0e5',
    navy: '#171717',
    'navy-2': '#26261f',
    'olive-1': '#d9cea4',
    'olive-2': '#a99b6b',
    'olive-3': '#857748',
    danger: '#b3261e',
  },
  dark: {
    bg: '#121210',
    surface: '#1e1e1a',
    text: '#f2f1ea',
    accent: '#3ec98f',
    gold: '#c2b078',
    'olive-1': '#6b6040',
    'olive-2': '#574e33',
    'olive-3': '#453e29',
  },
  donut: ['#b5a06a', '#12b76a', '#2fb3a6', '#d9cea4', '#7a9e7e', '#c2b078', '#5b8def', '#b5654d'],
} as const;

export const fontFamily = {
  display: ['Hiragino Kaku Gothic ProN', 'Hiragino Sans', 'Noto Sans JP', 'Yu Gothic', 'sans-serif'],
} as const;

export const fontSize = {
  xs: { fontSize: 12, lineHeight: 16 },
  sm: { fontSize: 14, lineHeight: 20 },
  base: { fontSize: 16, lineHeight: 24 },
  lg: { fontSize: 18, lineHeight: 28 },
  xl: { fontSize: 20, lineHeight: 28 },
  '2xl': { fontSize: 24, lineHeight: 32 },
  '3xl': { fontSize: 30, lineHeight: 36 },
  '4xl': { fontSize: 36, lineHeight: 40 },
  '5xl': { fontSize: 48, lineHeight: 52 },
} as const;

export const componentSizes = {
  balanceFontSize: 42,
  timerFontSize: 60,
  questTitleFontSize: 13,
  questDetailFontSize: 11,
  storeItemIconFontSize: 30,
  questThumbnail: { height: 56, width: 44 },
  donut: { height: 176, width: 176 },
} as const;

export const layout = { maxWidth: 430, outerBackground: { light: '#f7f7f7', dark: '#000000' } } as const;
export const spacing = { unit: 4 } as const;
export const radius = { base: 20, sheetTop: 24 } as const;
export const gradient = { passbookCard: { angle: 160, locations: [0, 0.55, 1] } } as const;
export const overlay = { depositToastAutoDismissMs: 3400 } as const;
export const animation = {
  depositPopMs: 450,
  coinRiseMs: 500,
  fadeUpMs: 350,
  shineMs: 900,
  spinSlowMs: 26000,
} as const;
