import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.petualang.bukukas',
  appName: 'Buku Kas Petualang',
  webDir: 'dist',
  backgroundColor: '#2f5e3b',
  android: {
    allowMixedContent: false,
    captureInput: true,
  },
};

export default config;
