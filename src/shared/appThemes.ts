export type AppUiThemeId = 'ocean_blue' | 'midnight_oled';

export interface AppUiThemeConfig {
  id: AppUiThemeId;
  name: string;
  description: string;
  isDark: boolean;
  canvasHex: string;
  cardHex: string;
  accentHex: string;
  softHex: string;
}

export const APP_UI_THEMES: AppUiThemeConfig[] = [
  {
    id: 'ocean_blue',
    name: 'Graphite & Sage Light',
    description: 'Editorial sage-neutral canvas with tonal layered cards and deep forest actions.',
    isDark: false,
    canvasHex: '#bfc9c3',
    cardHex: '#d7dfd9',
    accentHex: '#344d40',
    softHex: '#c8d4cc',
  },
  {
    id: 'midnight_oled',
    name: 'Graphite & Sage Dark',
    description: 'Muted deep-graphite forest surfaces with soft sage accents and calm contrast.',
    isDark: true,
    canvasHex: '#19231e',
    cardHex: '#293831',
    accentHex: '#a6c1af',
    softHex: '#35463c',
  },
];

export const DARK_APP_THEMES = new Set<AppUiThemeId>(['midnight_oled']);

export function getAppUiTheme(id?: string): AppUiThemeConfig {
  if (id === 'midnight_oled' || id === 'royal_violet') return APP_UI_THEMES[1];
  return APP_UI_THEMES[0];
}
