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
    name: 'Pearl & Teal',
    description: 'Light neutral surfaces with teal actions.',
    isDark: false,
    canvasHex: '#F6F6F3',
    cardHex: '#ffffff',
    accentHex: '#17697B',
    softHex: '#ECEEEB',
  },
  {
    id: 'midnight_oled',
    name: 'Midnight Black',
    description: 'Charcoal surfaces with teal accents.',
    isDark: true,
    canvasHex: '#000000',
    cardHex: '#131414',
    accentHex: '#79C1CD',
    softHex: '#1A1B1C',
  },
];

export const DARK_APP_THEMES = new Set<AppUiThemeId>(['midnight_oled']);

export function getAppUiTheme(id?: string): AppUiThemeConfig {
  if (id === 'midnight_oled' || id === 'royal_violet') return APP_UI_THEMES[1];
  return APP_UI_THEMES[0];
}
