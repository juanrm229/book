import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'app.lumi.reader',
  appName: 'Lumi',
  webDir: 'dist',
  android: {
    backgroundColor: '#FFF6E5',
  },
  plugins: {
    StatusBar: { overlaysWebView: false, style: 'LIGHT', backgroundColor: '#FFF6E5' },
  },
}

export default config
