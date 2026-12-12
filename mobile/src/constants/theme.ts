/**
 * Tradecraft theme: Cold War red and black, typewriter and monospace type.
 * The app is dark-only, so there is a single palette.
 */

export const Colors = {
  bg: '#0a0a0a',
  panel: '#131111',
  panelAlt: '#1c1717',
  border: '#3a1a1a',
  borderStrong: '#5c1f1f',

  red: '#c8102e',
  redDim: '#7a0a1c',
  redGlow: 'rgba(200, 16, 46, 0.15)',

  text: '#e8e2d4', // aged paper
  textDim: '#8f887a',
  textFaint: '#5a554c',

  verified: '#3fa34d',
  suspicious: '#e0a526',
  impostor: '#c8102e',
  clear: '#8f887a',

  scanline: 'rgba(255, 255, 255, 0.025)',
} as const;

/** Font family names, as registered by useFonts in the root layout. */
export const Fonts = {
  mono: 'IBMPlexMono_400Regular',
  monoMedium: 'IBMPlexMono_500Medium',
  monoBold: 'IBMPlexMono_700Bold',
  typewriter: 'SpecialElite_400Regular',
} as const;

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

export const Radius = {
  sm: 2,
  md: 4,
} as const;
