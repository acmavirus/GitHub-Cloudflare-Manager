import { invoke } from '@tauri-apps/api/core'
import { isTauri } from './http'

export interface DbCacheResult<T> {
  data: T
  syncedAt: string
}

export interface DbStats {
  db_path: string
  size_bytes: number
  settings_count: number
  cache_count: number
}

interface RawCacheRecord {
  payload: string
  synced_at: string
}

interface RawCacheEntry {
  cache_key: string
  payload: string
  synced_at: string
}

const LS_CACHE_PREFIX = 'gitcore_cache:'

export function formatSyncedAt(epochMsStr: string | null | undefined): string {
  if (!epochMsStr) return 'Chưa cập nhật'
  const num = Number(epochMsStr)
  if (!Number.isFinite(num) || num <= 0) return 'Chưa cập nhật'
  try {
    return new Date(num).toLocaleString('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
  } catch {
    return 'Chưa cập nhật'
  }
}

export const localDb = {
  async getSetting(key: string): Promise<string | null> {
    if (isTauri()) {
      return invoke<string | null>('db_get_setting', { key })
    }
    return localStorage.getItem(key)
  },

  async setSetting(key: string, value: string): Promise<void> {
    if (isTauri()) {
      await invoke('db_set_setting', { key, value })
    }
    try {
      localStorage.setItem(key, value)
    } catch {
      // ignore storage quota errors
    }
  },

  async removeSetting(key: string): Promise<void> {
    if (isTauri()) {
      await invoke('db_remove_setting', { key })
    }
    localStorage.removeItem(key)
  },

  async getCache<T>(namespace: string, cacheKey: string): Promise<DbCacheResult<T> | null> {
    if (isTauri()) {
      const rec = await invoke<RawCacheRecord | null>('db_get_cache', {
        namespace,
        cacheKey,
      })
      if (!rec) return null
      try {
        return { data: JSON.parse(rec.payload) as T, syncedAt: rec.synced_at }
      } catch {
        return null
      }
    }

    const raw = localStorage.getItem(`${LS_CACHE_PREFIX}${namespace}:${cacheKey}`)
    if (!raw) return null
    try {
      const parsed = JSON.parse(raw) as RawCacheRecord
      return { data: JSON.parse(parsed.payload) as T, syncedAt: parsed.synced_at }
    } catch {
      return null
    }
  },

  async getNamespaceCache<T>(namespace: string): Promise<Record<string, DbCacheResult<T>>> {
    const out: Record<string, DbCacheResult<T>> = {}
    if (isTauri()) {
      const rows = await invoke<RawCacheEntry[]>('db_get_namespace_cache', { namespace })
      for (const row of rows) {
        try {
          out[row.cache_key] = {
            data: JSON.parse(row.payload) as T,
            syncedAt: row.synced_at,
          }
        } catch {
          // skip corrupt entry
        }
      }
      return out
    }

    const prefix = `${LS_CACHE_PREFIX}${namespace}:`
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (!k || !k.startsWith(prefix)) continue
      const cacheKey = k.slice(prefix.length)
      const raw = localStorage.getItem(k)
      if (!raw) continue
      try {
        const parsed = JSON.parse(raw) as RawCacheRecord
        out[cacheKey] = {
          data: JSON.parse(parsed.payload) as T,
          syncedAt: parsed.synced_at,
        }
      } catch {
        // skip corrupt entry
      }
    }
    return out
  },

  async setCache<T>(namespace: string, cacheKey: string, data: T): Promise<string> {
    const payload = JSON.stringify(data)
    if (isTauri()) {
      return invoke<string>('db_set_cache', { namespace, cacheKey, payload })
    }
    const syncedAt = String(Date.now())
    try {
      localStorage.setItem(
        `${LS_CACHE_PREFIX}${namespace}:${cacheKey}`,
        JSON.stringify({ payload, synced_at: syncedAt })
      )
    } catch {
      // ignore quota
    }
    return syncedAt
  },

  async clearCache(namespace?: string): Promise<void> {
    if (isTauri()) {
      await invoke('db_clear_cache', { namespace: namespace ?? null })
    }
    const prefix = namespace ? `${LS_CACHE_PREFIX}${namespace}:` : LS_CACHE_PREFIX
    const keys: string[] = []
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (k && k.startsWith(prefix)) keys.push(k)
    }
    keys.forEach((k) => localStorage.removeItem(k))
  },

  async clearAll(): Promise<void> {
    if (isTauri()) {
      await invoke('db_clear_all')
    }
    localStorage.clear()
  },

  async getStats(): Promise<DbStats> {
    if (isTauri()) {
      return invoke<DbStats>('db_get_stats')
    }
    let cacheCount = 0
    for (let i = 0; i < localStorage.length; i++) {
      if (localStorage.key(i)?.startsWith(LS_CACHE_PREFIX)) cacheCount++
    }
    return {
      db_path: 'Browser localStorage (dev mode)',
      size_bytes: 0,
      settings_count: Math.max(0, localStorage.length - cacheCount),
      cache_count: cacheCount,
    }
  },
}
