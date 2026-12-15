import { type ClassValue, clsx } from 'clsx'
import { twMerge } from 'tailwind-merge'
import { writeText } from '@tauri-apps/plugin-clipboard-manager'
import { isTauri } from './http'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/** Copy text using Tauri clipboard plugin in desktop runtime, with browser fallback. */
export async function copyToClipboard(text: string): Promise<void> {
  if (isTauri()) {
    await writeText(text)
  } else {
    await navigator.clipboard.writeText(text)
  }
}

export function formatBytes(bytes: number, decimals = 2) {
  if (bytes === 0) return '0 Bytes'
  const k = 1024
  const dm = decimals < 0 ? 0 : decimals
  const sizes = ['Bytes', 'KB', 'MB', 'GB']
  const i = Math.floor(Math.log(bytes) / Math.log(k))
  return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i]
}

export function formatDate(dateString: string) {
  try {
    const d = new Date(dateString)
    return d.toLocaleDateString('vi-VN', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
  } catch {
    return dateString
  }
}
