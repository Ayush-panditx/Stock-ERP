import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.stockerp.billing',
  appName: 'Stock ERP',
  webDir: 'dist',
  android: {
    allowMixedContent: true,
  },
};

export default config;
