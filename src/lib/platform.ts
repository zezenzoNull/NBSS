import { Capacitor } from '@capacitor/core'

export const isNativeApp = (): boolean => Capacitor.isNativePlatform()
export const platformName = (): 'android' | 'ios' | 'web' => Capacitor.getPlatform() as 'android' | 'ios' | 'web'

/** Vite base URL (e.g. "/repo-name/" on GitHub Pages). Always ends with "/". */
export const baseUrl = (): string => import.meta.env.BASE_URL

export const supportsWebCodecs = (): boolean =>
  typeof globalThis.VideoEncoder === 'function' && typeof globalThis.VideoDecoder === 'function' &&
  typeof globalThis.AudioEncoder === 'function' && typeof globalThis.AudioDecoder === 'function'

export const supportsFileSystemAccess = (): boolean =>
  typeof (globalThis as unknown as { showSaveFilePicker?: unknown }).showSaveFilePicker === 'function'

export const supportsOPFS = (): boolean =>
  typeof navigator !== 'undefined' && !!navigator.storage && typeof navigator.storage.getDirectory === 'function'

export const isCrossOriginIsolated = (): boolean => globalThis.crossOriginIsolated === true
