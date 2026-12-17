import { type ClassValue, clsx } from 'clsx'
import { twMerge } from 'tailwind-merge'
import { writeText } from '@tauri-apps/plugin-clipboard-manager'
import { openUrl } from '@tauri-apps/plugin-opener'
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

/** Open an external HTTP/HTTPS link using Tauri opener plugin with browser fallback. */
export async function openExternalUrl(url: string): Promise<void> {
  try {
    if (isTauri()) {
      await openUrl(url)
    } else {
      window.open(url, '_blank', 'noopener,noreferrer')
    }
  } catch {
    window.open(url, '_blank', 'noopener,noreferrer')
  }
}

/** Extract a clean domain name if the given string resembles a host/domain. */
export function extractDomainCandidate(raw: string): string | null {
  const cleaned = raw.trim().replace(/^sc-domain:/i, '').replace(/^https?:\/\//i, '').split('/')[0].split(':')[0]
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(cleaned)) {
    return cleaned.toLowerCase()
  }
  const match = raw.match(/\b([a-z0-9-]+(?:\.[a-z0-9-]+)+)\b/i)
  return match ? match[1].toLowerCase() : null
}

export function formatDuration(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '0:00'
  const h = Math.floor(sec / 3600)
  const m = Math.floor((sec % 3600) / 60)
  const s = Math.floor(sec % 60)
  if (h > 0) return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`
  return `${m}:${s.toString().padStart(2, '0')}`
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
