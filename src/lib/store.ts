import { LazyStore } from '@tauri-apps/plugin-store'
import { isTauri } from './http'
import { localDb } from './db'

let legacyStore: LazyStore | null = null

if (isTauri()) {
  try {
    legacyStore = new LazyStore('gitcore-settings.json')
  } catch (err) {
    console.warn('Legacy store init warning:', err)
  }
}

export const appStorage = {
  async get<T>(key: string, defaultValue: T): Promise<T> {
    try {
      const dbVal = await localDb.getSetting(key)
      if (dbVal !== null) {
        try {
          return JSON.parse(dbVal) as T
        } catch {
          return dbVal as unknown as T
        }
      }
    } catch (e) {
      console.error('Error reading setting from SQLite DB:', e)
    }

    // One-time seamless migration from legacy gitcore-settings.json if SQLite doesn't have the key yet
    if (legacyStore) {
      try {
        const legacyVal = await legacyStore.get<T>(key)
        if (legacyVal !== null && legacyVal !== undefined) {
          await appStorage.set(key, legacyVal)
          return legacyVal
        }
      } catch {
        // ignore migration failure
      }
    }

    return defaultValue
  },

  async set<T>(key: string, value: T): Promise<void> {
    const serialized = typeof value === 'string' ? value : JSON.stringify(value)
    await localDb.setSetting(key, serialized)
  },

  async remove(key: string): Promise<void> {
    await localDb.removeSetting(key)
    if (legacyStore) {
      try {
        await legacyStore.delete(key)
        await legacyStore.save()
      } catch {
        // ignore
      }
    }
  },
}
