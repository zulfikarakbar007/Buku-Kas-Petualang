import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.petualang.bukukas',
  appName: 'Buku Kas Petualang',
  webDir: 'dist',
  backgroundColor: '#3B2816',
  android: {
    allowMixedContent: false,
    captureInput: false,
  },
};

export default config;
