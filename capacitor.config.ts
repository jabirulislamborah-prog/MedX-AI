import type { CapacitorConfig } from '@capacitor/cli'

// Change MOBILE_APP_URL (or the fallback below) when the production domain changes.
// The iOS App-Bound Domains list in ios/App/App/Info.plist must contain the same host.
const appUrl = process.env.MOBILE_APP_URL || 'https://med-x-ai-eight.vercel.app'

const config: CapacitorConfig = {
  appId: 'com.meddrill.app',
  appName: 'MedDrill',
  webDir: 'mobile/www',
  server: {
    url: appUrl,
    cleartext: false,
    errorPath: 'index.html',
  },
  ios: {
    contentInset: 'never',
    limitsNavigationsToAppBoundDomains: true,
    scheme: 'meddrill',
  },
  android: {
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
  plugins: {
    SplashScreen: {
      launchAutoHide: true,
      launchShowDuration: 600,
      backgroundColor: '#0F172A',
      showSpinner: false,
      androidScaleType: 'CENTER_CROP',
    },
    StatusBar: {
      style: 'LIGHT',
      backgroundColor: '#0F172A',
      overlaysWebView: true,
    },
    Keyboard: {
      resize: 'body',
      resizeOnFullScreen: true,
    },
    LocalNotifications: {
      smallIcon: 'ic_stat_meddrill',
      iconColor: '#0D9488',
    },
  },
}

export default config
