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
    name: 'Forest Green',
    description: 'Deep green surfaces with white text and pale green actions.',
    isDark: true,
    canvasHex: '#19392f',
    cardHex: '#19392f',
    accentHex: '#dcf2bd',
    softHex: '#153028',
  },
];

export const DARK_APP_THEMES = new Set<AppUiThemeId>(['midnight_oled']);

export function getAppUiTheme(id?: string): AppUiThemeConfig {
  if (id === 'midnight_oled' || id === 'royal_violet') return APP_UI_THEMES[1];
  return APP_UI_THEMES[0];
}
