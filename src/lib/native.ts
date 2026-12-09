import { Capacitor } from '@capacitor/core'
import { Haptics, ImpactStyle } from '@capacitor/haptics'
import { getSettings } from './store'

export const isNative = Capacitor.isNativePlatform()

export function tap(style: 'light' | 'medium' | 'heavy' = 'light') {
  if (!getSettings().haptics) return
  if (isNative) {
    Haptics.impact({
      style: style === 'light' ? ImpactStyle.Light : style === 'medium' ? ImpactStyle.Medium : ImpactStyle.Heavy,
    }).catch(() => {})
  } else if ('vibrate' in navigator) {
    navigator.vibrate(style === 'light' ? 6 : style === 'medium' ? 12 : 22)
  }
}

export async function setupNative() {
  if (!isNative) return
  const [{ App }, { StatusBar, Style }] = await Promise.all([import('@capacitor/app'), import('@capacitor/status-bar')])
  StatusBar.setStyle({ style: Style.Light }).catch(() => {})
  App.addListener('backButton', ({ canGoBack }) => {
    const ev = new CustomEvent('lumi:back', { cancelable: true })
    if (!window.dispatchEvent(ev)) return // a sheet handled it
    if (location.hash && location.hash !== '#/' && canGoBack) history.back()
    else if (location.hash && location.hash !== '#/') location.hash = '#/'
    else App.exitApp()
  })
}

export async function setStatusBar(color: string, dark: boolean) {
  if (!isNative) {
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', color)
    return
  }
  const { StatusBar, Style } = await import('@capacitor/status-bar')
  StatusBar.setBackgroundColor({ color }).catch(() => {})
  StatusBar.setStyle({ style: dark ? Style.Dark : Style.Light }).catch(() => {})
}
