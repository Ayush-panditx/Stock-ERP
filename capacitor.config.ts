import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.stockerp.billing',
  appName: 'Stock ERP',
  webDir: 'out',
  android: {
    allowMixedContent: true,
  },
};

export default config;
