import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.etorf.app',
  appName: 'ETORF',
  webDir: 'src',
  server: {
    androidScheme: 'https',
    cleartext: false,
  },
  android: {
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
  plugins: {
    LocalNotifications: {
      smallIcon: 'ic_stat_etorf',
      iconColor: '#0E7C66',
    },
    Preferences: {
      group: 'ETORFPreferences',
    },
  },
};

export default config;
