import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.pikohaven.rp',
  appName: 'PikoHaven RP',
  webDir: 'dist',
  server: {
    androidScheme: 'https'
  },
  android: {
    backgroundColor: '#7ec8f8',
    allowMixedContent: true
  }
};

export default config;
