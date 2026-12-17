import { create } from 'zustand'
import {
  ActiveView,
  SettingsTab,
  GitHubUser,
  CloudflareAccount,
  GAProperty,
  GoogleAuthConfig,
  DailymotionAccount,
  VimeoAccount,
  PeerTubeAccount,
  BunnyAccount,
  Toast,
} from '../types'
import { appStorage } from './store'
import { http } from './http'

interface ConfirmDialogState {
  isOpen: boolean
  title: string
  message: string
  confirmText?: string
  cancelText?: string
  isDestructive?: boolean
  onConfirm: () => void | Promise<void>
}

interface AppState {
  // Theme & Navigation
  theme: 'dark' | 'light'
  setTheme: (theme: 'dark' | 'light') => void
  toggleTheme: () => void
  activeView: ActiveView
  setActiveView: (view: ActiveView) => void
  settingsTab: SettingsTab
  setSettingsTab: (tab: SettingsTab) => void
  openSettings: (tab?: SettingsTab) => void

  // GitHub Credentials & State
  githubToken: string | null
  setGithubToken: (token: string | null) => void
  githubUser: GitHubUser | null
  setGithubUser: (user: GitHubUser | null) => void

  // Cloudflare Accounts
  cfAccounts: CloudflareAccount[]
  setCfAccounts: (accounts: CloudflareAccount[]) => void
  addCfAccount: (account: CloudflareAccount) => void
  removeCfAccount: (id: string) => void

  // Google Analytics & Google OAuth
  gaProperties: GAProperty[]
  setGaProperties: (props: GAProperty[]) => void
  addGaProperty: (prop: GAProperty) => void
  removeGaProperty: (id: string) => void
  toggleGaPropertyActive: (id: string) => void
  googleAuth: GoogleAuthConfig | null
  setGoogleAuth: (auth: GoogleAuthConfig | null) => void
  getValidGoogleToken: () => Promise<string>

  // Bing Webmaster
  bingApiKey: string | null
  setBingApiKey: (key: string | null) => void

  // Dailymotion Social Studio
  dailymotionAccounts: DailymotionAccount[]
  setDailymotionAccounts: (accounts: DailymotionAccount[]) => void
  addDailymotionAccount: (account: DailymotionAccount) => void
  updateDailymotionAccount: (id: string, updates: Partial<DailymotionAccount>) => void
  removeDailymotionAccount: (id: string) => void

  // YouTube, Vimeo, PeerTube, Bunny Stream
  youtubeApiKey: string | null
  setYoutubeApiKey: (key: string | null) => void

  vimeoAccounts: VimeoAccount[]
  setVimeoAccounts: (accounts: VimeoAccount[]) => void
  addVimeoAccount: (account: VimeoAccount) => void
  removeVimeoAccount: (id: string) => void

  peertubeAccounts: PeerTubeAccount[]
  setPeerTubeAccounts: (accounts: PeerTubeAccount[]) => void
  addPeerTubeAccount: (account: PeerTubeAccount) => void
  updatePeerTubeAccount: (id: string, updates: Partial<PeerTubeAccount>) => void
  removePeerTubeAccount: (id: string) => void

  bunnyAccounts: BunnyAccount[]
  setBunnyAccounts: (accounts: BunnyAccount[]) => void
  addBunnyAccount: (account: BunnyAccount) => void
  removeBunnyAccount: (id: string) => void

  // Toasts
  toasts: Toast[]
  addToast: (toast: Omit<Toast, 'id'>) => void
  removeToast: (id: string) => void

  // Confirm Modal
  confirmDialog: ConfirmDialogState
  showConfirm: (dialog: Omit<ConfirmDialogState, 'isOpen'>) => void
  closeConfirm: () => void

  // App Initialization
  isInitialized: boolean
  initApp: () => Promise<void>
}

export const useAppStore = create<AppState>((set, get) => ({
  theme: 'dark',
  setTheme: (theme) => {
    set({ theme })
    document.documentElement.setAttribute('data-theme', theme)
    appStorage.set('theme', theme)
  },
  toggleTheme: () => {
    const nextTheme = get().theme === 'dark' ? 'light' : 'dark'
    get().setTheme(nextTheme)
  },

  activeView: 'github',
  setActiveView: (activeView) => set({ activeView }),
  settingsTab: 'general',
  setSettingsTab: (settingsTab) => set({ settingsTab }),
  openSettings: (tab = 'general') => set({ activeView: 'settings', settingsTab: tab }),

  // GitHub
  githubToken: null,
  setGithubToken: (token) => {
    set({ githubToken: token })
    if (token) {
      appStorage.set('github_token', token)
    } else {
      appStorage.remove('github_token')
      set({ githubUser: null })
    }
  },
  githubUser: null,
  setGithubUser: (user) => set({ githubUser: user }),

  // Cloudflare
  cfAccounts: [],
  setCfAccounts: (cfAccounts) => {
    set({ cfAccounts })
    appStorage.set('cf_accounts', cfAccounts)
  },
  addCfAccount: (account) => {
    const next = [...get().cfAccounts, account]
    get().setCfAccounts(next)
  },
  removeCfAccount: (id) => {
    const next = get().cfAccounts.filter((a) => a.id !== id)
    get().setCfAccounts(next)
  },

  // Google Analytics
  gaProperties: [],
  setGaProperties: (gaProperties) => {
    set({ gaProperties })
    appStorage.set('ga_properties', gaProperties)
  },
  addGaProperty: (prop) => {
    const next = [...get().gaProperties, prop]
    get().setGaProperties(next)
  },
  removeGaProperty: (id) => {
    const next = get().gaProperties.filter((p) => p.id !== id)
    get().setGaProperties(next)
  },
  toggleGaPropertyActive: (id) => {
    const next = get().gaProperties.map((p) => ({
      ...p,
      active: p.id === id ? !p.active : false,
    }))
    get().setGaProperties(next)
  },
  googleAuth: null,
  setGoogleAuth: (googleAuth) => {
    set({ googleAuth })
    if (googleAuth) {
      appStorage.set('google_auth', googleAuth)
    } else {
      appStorage.remove('google_auth')
    }
  },
  getValidGoogleToken: async () => {
    const auth = get().googleAuth
    if (!auth) {
      throw new Error('Chưa cấu hình Google OAuth / Access Token trong Settings → SEO & GA4.')
    }

    const isExpired = auth.expiresAt ? Date.now() > auth.expiresAt - 60_000 : false
    if (!isExpired && auth.accessToken) {
      return auth.accessToken
    }

    if (auth.refreshToken && auth.clientId && auth.clientSecret) {
      const params = new URLSearchParams({
        client_id: auth.clientId,
        client_secret: auth.clientSecret,
        refresh_token: auth.refreshToken,
        grant_type: 'refresh_token',
      })
      const res = await http.post('https://oauth2.googleapis.com/token', params.toString(), {
        'Content-Type': 'application/x-www-form-urlencoded',
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data.access_token) {
        throw new Error(data.error_description || 'Không thể làm mới Google Access Token.')
      }
      const updated: GoogleAuthConfig = {
        ...auth,
        accessToken: data.access_token,
        expiresAt: Date.now() + (Number(data.expires_in) || 3600) * 1000,
      }
      get().setGoogleAuth(updated)
      return updated.accessToken
    }

    if (auth.accessToken) return auth.accessToken
    throw new Error('Google Access Token đã hết hạn. Vui lòng cập nhật lại trong Settings → SEO & GA4.')
  },

  // Bing Webmaster
  bingApiKey: null,
  setBingApiKey: (bingApiKey) => {
    const clean = bingApiKey?.trim() || null
    set({ bingApiKey: clean })
    if (clean) {
      appStorage.set('bing_api_key', clean)
    } else {
      appStorage.remove('bing_api_key')
    }
  },

  // Dailymotion Social Studio
  dailymotionAccounts: [],
  setDailymotionAccounts: (dailymotionAccounts) => {
    set({ dailymotionAccounts })
    appStorage.set('dailymotion_accounts', dailymotionAccounts)
  },
  addDailymotionAccount: (account) => {
    const next = [...get().dailymotionAccounts, account]
    get().setDailymotionAccounts(next)
  },
  updateDailymotionAccount: (id, updates) => {
    const next = get().dailymotionAccounts.map((a) => (a.id === id ? { ...a, ...updates } : a))
    get().setDailymotionAccounts(next)
  },
  removeDailymotionAccount: (id) => {
    const next = get().dailymotionAccounts.filter((a) => a.id !== id)
    get().setDailymotionAccounts(next)
  },

  // YouTube, Vimeo, PeerTube, Bunny Stream
  youtubeApiKey: null,
  setYoutubeApiKey: (youtubeApiKey) => {
    const clean = youtubeApiKey?.trim() || null
    set({ youtubeApiKey: clean })
    if (clean) appStorage.set('youtube_api_key', clean)
    else appStorage.remove('youtube_api_key')
  },

  vimeoAccounts: [],
  setVimeoAccounts: (vimeoAccounts) => {
    set({ vimeoAccounts })
    appStorage.set('vimeo_accounts', vimeoAccounts)
  },
  addVimeoAccount: (account) => {
    get().setVimeoAccounts([...get().vimeoAccounts, account])
  },
  removeVimeoAccount: (id) => {
    get().setVimeoAccounts(get().vimeoAccounts.filter((a) => a.id !== id))
  },

  peertubeAccounts: [],
  setPeerTubeAccounts: (peertubeAccounts) => {
    set({ peertubeAccounts })
    appStorage.set('peertube_accounts', peertubeAccounts)
  },
  addPeerTubeAccount: (account) => {
    get().setPeerTubeAccounts([...get().peertubeAccounts, account])
  },
  updatePeerTubeAccount: (id, updates) => {
    get().setPeerTubeAccounts(
      get().peertubeAccounts.map((a) => (a.id === id ? { ...a, ...updates } : a))
    )
  },
  removePeerTubeAccount: (id) => {
    get().setPeerTubeAccounts(get().peertubeAccounts.filter((a) => a.id !== id))
  },

  bunnyAccounts: [],
  setBunnyAccounts: (bunnyAccounts) => {
    set({ bunnyAccounts })
    appStorage.set('bunny_accounts', bunnyAccounts)
  },
  addBunnyAccount: (account) => {
    get().setBunnyAccounts([...get().bunnyAccounts, account])
  },
  removeBunnyAccount: (id) => {
    get().setBunnyAccounts(get().bunnyAccounts.filter((a) => a.id !== id))
  },

  // Toasts
  toasts: [],
  addToast: (toast) => {
    const id = Math.random().toString(36).substring(2, 9)
    const newToast: Toast = { ...toast, id }
    set((s) => ({ toasts: [...s.toasts, newToast] }))
    setTimeout(() => {
      get().removeToast(id)
    }, 4000)
  },
  removeToast: (id) => {
    set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }))
  },

  // Confirm Modal
  confirmDialog: {
    isOpen: false,
    title: '',
    message: '',
    onConfirm: () => {},
  },
  showConfirm: (dialog) => {
    set({ confirmDialog: { ...dialog, isOpen: true } })
  },
  closeConfirm: () => {
    set((s) => ({ confirmDialog: { ...s.confirmDialog, isOpen: false } }))
  },

  // Init
  isInitialized: false,
  initApp: async () => {
    try {
      const theme = await appStorage.get<'dark' | 'light'>('theme', 'dark')
      document.documentElement.setAttribute('data-theme', theme)

      const token = await appStorage.get<string | null>('github_token', null)
      const cfAccounts = await appStorage.get<CloudflareAccount[]>('cf_accounts', [])
      const gaProperties = await appStorage.get<GAProperty[]>('ga_properties', [])
      const googleAuth = await appStorage.get<GoogleAuthConfig | null>('google_auth', null)
      const bingApiKey = await appStorage.get<string | null>('bing_api_key', null)
      const dailymotionAccounts = await appStorage.get<DailymotionAccount[]>('dailymotion_accounts', [])
      const youtubeApiKey = await appStorage.get<string | null>('youtube_api_key', null)
      const vimeoAccounts = await appStorage.get<VimeoAccount[]>('vimeo_accounts', [])
      const peertubeAccounts = await appStorage.get<PeerTubeAccount[]>('peertube_accounts', [])
      const bunnyAccounts = await appStorage.get<BunnyAccount[]>('bunny_accounts', [])

      set({
        theme,
        githubToken: token,
        cfAccounts,
        gaProperties,
        googleAuth,
        bingApiKey,
        dailymotionAccounts,
        youtubeApiKey,
        vimeoAccounts,
        peertubeAccounts,
        bunnyAccounts,
        isInitialized: true,
      })
    } catch (e) {
      console.error('Failed to initialize app state:', e)
      set({ isInitialized: true })
    }
  },
}))
