import React, { useEffect, useState } from 'react'
import {
  Settings,
  Trash2,
  Cpu,
  Monitor,
  KeyRound,
  Globe2,
  BarChart3,
  CheckCircle2,
  LogOut,
  Loader2,
  Upload,
  Copy,
  ExternalLink,
  Database,
  Video,
  Film,
  Tv,
  Clapperboard,
} from 'lucide-react'
import { useAppStore } from '../../lib/useAppStore'
import { isTauri } from '../../lib/http'
import { copyToClipboard, formatBytes } from '../../lib/utils'
import { SettingsTab } from '../../types'
import { localDb, DbStats } from '../../lib/db'
import { githubApi } from '../github/api'
import { bingApi } from '../bing/api'
import { gscApi } from '../search-console/api'
import {
  GOOGLE_REDIRECT_URI,
  cancelGoogleOAuth,
  loginWithGoogleOAuth,
  parseGoogleOAuthClientJson,
} from '../google-auth/oauth'
import { CloudflareAccounts } from '../cloudflare/CloudflareAccounts'
import { GoogleAnalyticsManager } from '../analytics/GoogleAnalytics'
import { DailymotionAccounts } from '../dailymotion/DailymotionAccounts'
import { YouTubeAccounts } from '../youtube/YouTubeAccounts'
import { VimeoAccounts } from '../vimeo/VimeoAccounts'
import { PeerTubeAccounts } from '../peertube/PeerTubeAccounts'
import { BunnyAccounts } from '../bunnystream/BunnyAccounts'
import { GitHubIcon, YouTubeIcon } from '../../components/common/Icons'

interface TabItem {
  id: SettingsTab
  label: string
  icon: React.ElementType
  badge?: number | string
}

export const SettingsView: React.FC = () => {
  const {
    theme,
    setTheme,
    settingsTab,
    setSettingsTab,
    githubToken,
    githubUser,
    setGithubToken,
    setGithubUser,
    cfAccounts,
    gaProperties,
    googleAuth,
    setGoogleAuth,
    bingApiKey,
    setBingApiKey,
    dailymotionAccounts,
    vimeoAccounts,
    peertubeAccounts,
    bunnyAccounts,
    addToast,
    showConfirm,
  } = useAppStore()

  const [socialPlatformTab, setSocialPlatformTab] = useState<'dailymotion' | 'youtube' | 'vimeo' | 'peertube' | 'bunny'>('dailymotion')

  // GitHub PAT form state
  const [tokenInput, setTokenInput] = useState('')
  const [connectingGh, setConnectingGh] = useState(false)

  // Google OAuth / Access Token state
  const [googleAccessInput, setGoogleAccessInput] = useState('')
  const [googleClientIdInput, setGoogleClientIdInput] = useState(googleAuth?.clientId || '')
  const [googleClientSecretInput, setGoogleClientSecretInput] = useState(googleAuth?.clientSecret || '')
  const [googleRefreshInput, setGoogleRefreshInput] = useState(googleAuth?.refreshToken || '')
  const [testingGoogle, setTestingGoogle] = useState(false)
  const [oauthPending, setOauthPending] = useState(false)

  // Bing API Key state
  const [bingKeyInput, setBingKeyInput] = useState('')
  const [testingBing, setTestingBing] = useState(false)

  // Local SQLite DB stats
  const [dbStats, setDbStats] = useState<DbStats | null>(null)

  const refreshDbStats = () => {
    localDb.getStats().then(setDbStats).catch(() => {})
  }

  useEffect(() => {
    if (settingsTab === 'general') {
      refreshDbStats()
    }
  }, [settingsTab])

  const tabs: TabItem[] = [
    { id: 'general', label: 'Chung & Hệ thống', icon: Settings },
    {
      id: 'github',
      label: 'GitHub',
      icon: KeyRound,
      badge: githubToken ? 'Đã kết nối' : undefined,
    },
    {
      id: 'cloudflare',
      label: 'Cloudflare',
      icon: Globe2,
      badge: cfAccounts.length > 0 ? cfAccounts.length : undefined,
    },
    {
      id: 'seo',
      label: 'SEO & GA4',
      icon: BarChart3,
      badge: gaProperties.length > 0 ? gaProperties.length : undefined,
    },
    {
      id: 'social',
      label: 'Social Studio',
      icon: Video,
      badge:
        dailymotionAccounts.length +
          vimeoAccounts.length +
          peertubeAccounts.length +
          bunnyAccounts.length >
        0
          ? dailymotionAccounts.length +
            vimeoAccounts.length +
            peertubeAccounts.length +
            bunnyAccounts.length
          : undefined,
    },
  ]

  const handleSaveGithubToken = async (e: React.FormEvent) => {
    e.preventDefault()
    const clean = tokenInput.trim()
    if (!clean) return

    setConnectingGh(true)
    try {
      const user = await githubApi.getProfile(clean)
      setGithubUser(user)
      setGithubToken(clean)
      setTokenInput('')
      addToast({
        type: 'success',
        title: 'Đã lưu cấu hình GitHub',
        message: `Đã kết nối tài khoản @${user.login}.`,
      })
    } catch (err: any) {
      addToast({
        type: 'error',
        title: 'Token không hợp lệ',
        message: err?.message || 'Không thể xác thực GitHub token.',
      })
    } finally {
      setConnectingGh(false)
    }
  }

  const handleDisconnectGithub = () => {
    showConfirm({
      title: 'Ngắt kết nối GitHub?',
      message: 'Personal Access Token sẽ bị xóa khỏi bộ nhớ cục bộ của ứng dụng.',
      confirmText: 'Ngắt kết nối',
      isDestructive: true,
      onConfirm: () => {
        setGithubToken(null)
        addToast({ type: 'info', message: 'Đã xóa GitHub token.' })
      },
    })
  }

  const handleImportGoogleJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    try {
      const text = await file.text()
      const { clientId, clientSecret } = parseGoogleOAuthClientJson(text)
      setGoogleClientIdInput(clientId)
      setGoogleClientSecretInput(clientSecret)
      setGoogleAuth({
        accessToken: googleAuth?.accessToken || '',
        refreshToken: googleAuth?.refreshToken,
        expiresAt: googleAuth?.expiresAt,
        clientId,
        clientSecret: clientSecret || undefined,
      })
      addToast({
        type: 'success',
        title: 'Đã nhập cấu hình OAuth',
        message: 'Đã nạp Client ID & Client Secret từ file JSON.',
      })
    } catch (err: any) {
      addToast({ type: 'error', title: 'File JSON không hợp lệ', message: err?.message })
    } finally {
      e.target.value = ''
    }
  }

  const handleGoogleOAuthLogin = async () => {
    const clientId = googleClientIdInput.trim() || googleAuth?.clientId || ''
    const clientSecret = googleClientSecretInput.trim() || googleAuth?.clientSecret || ''
    if (!clientId) {
      addToast({ type: 'warning', message: 'Vui lòng nhập Client ID hoặc chọn file JSON OAuth trước.' })
      return
    }

    setOauthPending(true)
    try {
      const auth = await loginWithGoogleOAuth({ clientId, clientSecret })
      setGoogleAuth(auth)
      setGoogleClientIdInput(auth.clientId || clientId)
      setGoogleClientSecretInput(auth.clientSecret || clientSecret)
      if (auth.refreshToken) setGoogleRefreshInput(auth.refreshToken)
      addToast({
        type: 'success',
        title: 'Kết nối Google OAuth 2.0 thành công',
        message: 'Đã sẵn sàng dùng Google Analytics 4 và Search Console.',
      })
    } catch (err: any) {
      addToast({ type: 'error', title: 'Đăng nhập Google thất bại', message: err?.message })
    } finally {
      setOauthPending(false)
    }
  }

  const handleSaveGoogleAuth = async (e: React.FormEvent) => {
    e.preventDefault()
    const accessToken = googleAccessInput.trim() || googleAuth?.accessToken || ''
    const clientId = googleClientIdInput.trim() || undefined
    const clientSecret = googleClientSecretInput.trim() || undefined
    const refreshToken = googleRefreshInput.trim() || undefined

    if (!accessToken && !(clientId && clientSecret && refreshToken)) {
      addToast({ type: 'warning', message: 'Nhập Access Token hoặc đủ Client ID + Secret + Refresh Token.' })
      return
    }

    setTestingGoogle(true)
    try {
      let activeToken = accessToken
      let expiresAt = googleAuth?.expiresAt
      if (!activeToken && clientId && clientSecret && refreshToken) {
        setGoogleAuth({ accessToken: '', clientId, clientSecret, refreshToken, expiresAt: 0 })
        activeToken = await useAppStore.getState().getValidGoogleToken()
        expiresAt = Date.now() + 3500_000
      }

      // Verify token with Search Console sites endpoint (or store directly if GA-only scope)
      await gscApi.getSites(activeToken).catch(() => [])
      setGoogleAuth({ accessToken: activeToken, clientId, clientSecret, refreshToken, expiresAt })
      setGoogleAccessInput('')
      addToast({ type: 'success', title: 'Đã lưu Google Token', message: 'Sẵn sàng dùng cho GA4 và Search Console.' })
    } catch (err: any) {
      addToast({ type: 'error', title: 'Lỗi lưu Google Token', message: err?.message })
    } finally {
      setTestingGoogle(false)
    }
  }

  const handleSaveBingKey = async (e: React.FormEvent) => {
    e.preventDefault()
    const clean = bingKeyInput.trim()
    if (!clean) return

    setTestingBing(true)
    try {
      const sites = await bingApi.getSites(clean)
      setBingApiKey(clean)
      setBingKeyInput('')
      addToast({
        type: 'success',
        title: 'Kết nối Bing Webmaster thành công',
        message: `Tìm thấy ${sites.length} site(s) trong tài khoản Bing.`,
      })
    } catch (err: any) {
      addToast({ type: 'error', title: 'Bing API Key không hợp lệ', message: err?.message })
    } finally {
      setTestingBing(false)
    }
  }

  const handleClearDataCacheOnly = () => {
    showConfirm({
      title: 'Xóa cache dữ liệu DB local?',
      message: 'Xóa dữ liệu đã tải của GitHub, Cloudflare, Search Console, Bing và GA4; giữ nguyên toàn bộ tài khoản & token đăng nhập.',
      confirmText: 'Xóa cache dữ liệu',
      isDestructive: true,
      onConfirm: async () => {
        await localDb.clearCache()
        refreshDbStats()
        addToast({ type: 'success', message: 'Đã xóa toàn bộ cache dữ liệu trong SQLite DB.' })
      },
    })
  }

  const handleClearCache = () => {
    showConfirm({
      title: 'Khôi phục cài đặt gốc?',
      message: 'Toàn bộ tài khoản Cloudflare, token GitHub, Google/Bing và toàn bộ dữ liệu trong SQLite DB sẽ bị dọn dẹp sạch.',
      confirmText: 'Xóa toàn bộ',
      isDestructive: true,
      onConfirm: async () => {
        await localDb.clearAll()
        window.location.reload()
      },
    })
  }

  return (
    <div className="flex-1 h-full flex flex-col overflow-hidden animate-fade-in select-none">
      {/* Settings Group Tabs Bar */}
      <div className="px-6 pt-5 pb-3 border-b border-[var(--border-subtle)] bg-[var(--bg-base)]/40 shrink-0">
        <div className="flex flex-wrap items-center gap-2">
          {tabs.map((tab) => {
            const Icon = tab.icon
            const active = settingsTab === tab.id

            return (
              <button
                key={tab.id}
                onClick={() => setSettingsTab(tab.id)}
                className={`px-3.5 py-2 rounded-xl text-xs font-medium flex items-center gap-2 border transition-all ${
                  active
                    ? 'bg-indigo-600/15 border-indigo-500/30 text-indigo-400 shadow-[0_0_12px_rgba(99,102,241,0.15)]'
                    : 'bg-[var(--bg-card)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-mid)]'
                }`}
              >
                <Icon size={14} />
                <span>{tab.label}</span>
                {tab.badge !== undefined && (
                  <span className="px-1.5 py-0.5 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[10px] font-mono text-[var(--text-muted)]">
                    {tab.badge}
                  </span>
                )}
              </button>
            )
          })}
        </div>
      </div>

      {/* Tab Content */}
      <div className="flex-1 overflow-y-auto p-6">
        {settingsTab === 'general' && (
          <div className="max-w-3xl space-y-5 animate-fade-in">
            {/* Theme preferences */}
            <div className="p-4 rounded-2xl glass-card space-y-3">
              <h3 className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-2">
                <Monitor size={15} className="text-indigo-400" />
                <span>Giao diện & Chủ đề (Theme)</span>
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  onClick={() => setTheme('dark')}
                  className={`p-3 rounded-xl border text-xs font-medium text-left transition-all ${
                    theme === 'dark'
                      ? 'bg-indigo-600/15 border-indigo-500/30 text-indigo-400 shadow-[0_0_12px_rgba(99,102,241,0.15)]'
                      : 'bg-[var(--bg-base)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <div className="font-semibold">Cyber Dark (Khuyên dùng)</div>
                  <div className="text-[11px] text-[var(--text-muted)] mt-0.5">Tông màu tối mờ ảo neon bảo vệ mắt</div>
                </button>

                <button
                  onClick={() => setTheme('light')}
                  className={`p-3 rounded-xl border text-xs font-medium text-left transition-all ${
                    theme === 'light'
                      ? 'bg-indigo-600/15 border-indigo-500/30 text-indigo-400 shadow-[0_0_12px_rgba(99,102,241,0.15)]'
                      : 'bg-[var(--bg-base)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <div className="font-semibold">Light Workspace</div>
                  <div className="text-[11px] text-[var(--text-muted)] mt-0.5">Tông màu sáng thanh lịch, rõ ràng</div>
                </button>
              </div>
            </div>

            {/* Runtime info */}
            <div className="p-4 rounded-2xl glass-card space-y-3">
              <h3 className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-2">
                <Cpu size={15} className="text-indigo-400" />
                <span>Môi trường thực thi (Engine Runtime)</span>
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] space-y-1">
                  <span className="text-[10px] text-[var(--text-muted)] uppercase tracking-wider font-mono">
                    Kiến trúc
                  </span>
                  <div className="font-semibold text-[var(--text-primary)] font-mono flex items-center gap-2">
                    <span>{isTauri() ? 'Tauri 2.0 (Rust Native)' : 'Web Browser Dev'}</span>
                    <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] space-y-1">
                  <span className="text-[10px] text-[var(--text-muted)] uppercase tracking-wider font-mono">
                    Cơ chế Bypass CORS
                  </span>
                  <div className="font-semibold text-emerald-400 font-mono">
                    Direct Native Socket
                  </div>
                </div>
              </div>
            </div>

            {/* Local SQLite DB & Storage Reset */}
            <div className="p-4 rounded-2xl glass-card space-y-3 border border-[var(--border-subtle)]">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-2">
                  <Database size={15} className="text-emerald-400" />
                  <span>Cơ sở dữ liệu Local (SQLite)</span>
                </h3>
                <span className="text-[10px] font-mono text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20">
                  Manual Sync Only
                </span>
              </div>

              {dbStats && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div className="p-3 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] space-y-1">
                    <span className="text-[10px] text-[var(--text-muted)] uppercase font-mono">Dung lượng DB</span>
                    <div className="font-mono font-semibold text-[var(--text-primary)]">
                      {formatBytes(dbStats.size_bytes)}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] space-y-1">
                    <span className="text-[10px] text-[var(--text-muted)] uppercase font-mono">Cấu hình đã lưu</span>
                    <div className="font-mono font-semibold text-[var(--text-primary)]">
                      {dbStats.settings_count} keys
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] space-y-1">
                    <span className="text-[10px] text-[var(--text-muted)] uppercase font-mono">Bản ghi dữ liệu</span>
                    <div className="font-mono font-semibold text-[var(--text-primary)]">
                      {dbStats.cache_count} entries
                    </div>
                  </div>
                </div>
              )}

              {dbStats?.db_path && (
                <div className="text-[11px] font-mono text-[var(--text-muted)] break-all bg-[var(--bg-base)] p-2.5 rounded-lg border border-[var(--border-subtle)]">
                  {dbStats.db_path}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  onClick={handleClearDataCacheOnly}
                  className="px-3.5 py-1.5 rounded-lg bg-[var(--bg-base)] hover:bg-[var(--bg-elevated)] border border-[var(--border-mid)] text-[var(--text-primary)] text-xs font-medium transition-colors"
                >
                  Xóa cache dữ liệu (giữ tài khoản)
                </button>
                <button
                  onClick={handleClearCache}
                  className="px-3.5 py-1.5 rounded-lg bg-rose-600/20 hover:bg-rose-600/30 border border-rose-500/30 text-rose-400 text-xs font-medium flex items-center gap-1.5 transition-colors"
                >
                  <Trash2 size={13} />
                  <span>Dọn sạch toàn bộ DB & Khôi phục gốc</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {settingsTab === 'github' && (
          <div className="max-w-3xl space-y-5 animate-fade-in">
            {/* Current status */}
            <div className="p-4 rounded-2xl glass-card border-l-4 border-indigo-500 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center text-indigo-400">
                  <GitHubIcon size={20} />
                </div>
                <div>
                  <div className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-2">
                    <span>Cấu hình GitHub Personal Access Token</span>
                    {githubToken && (
                      <span className="px-2 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-[10px] font-mono flex items-center gap-1">
                        <CheckCircle2 size={10} />
                        <span>Đã kết nối</span>
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                    {githubUser
                      ? `Đang đăng nhập: @${githubUser.login} (${githubUser.public_repos} public repos)`
                      : githubToken
                      ? 'Đã lưu token trong bộ nhớ cục bộ.'
                      : 'Chưa kết nối tài khoản GitHub.'}
                  </div>
                </div>
              </div>

              {githubToken && (
                <button
                  onClick={handleDisconnectGithub}
                  className="px-3 py-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/25 text-rose-400 text-xs font-medium flex items-center gap-1.5 transition-colors"
                >
                  <LogOut size={13} />
                  <span>Ngắt kết nối</span>
                </button>
              )}
            </div>

            {/* Update PAT */}
            <form onSubmit={handleSaveGithubToken} className="p-5 rounded-2xl glass-card space-y-4">
              <h3 className="text-xs font-semibold text-[var(--text-primary)]">
                {githubToken ? 'Cập nhật Personal Access Token mới' : 'Kết nối Personal Access Token'}
              </h3>
              <div className="space-y-1.5">
                <label className="text-[11px] font-medium text-[var(--text-secondary)]">
                  GitHub Personal Access Token (yêu cầu quyền <code className="text-indigo-400">repo</code>,{' '}
                  <code className="text-indigo-400">delete_repo</code>)
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative flex-1 min-w-[220px]">
                    <KeyRound size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
                    <input
                      type="password"
                      placeholder="ghp_xxxxxxxxxxxxxxxxxxxx"
                      value={tokenInput}
                      onChange={(e) => setTokenInput(e.target.value)}
                      className="w-full pl-9 pr-3 py-2 rounded-lg bg-[var(--bg-base)] border border-[var(--border-subtle)] focus:border-indigo-500 text-xs font-mono text-[var(--text-primary)] outline-none"
                      required
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={connectingGh || !tokenInput.trim()}
                    className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-medium flex items-center gap-2 transition-colors"
                  >
                    {connectingGh ? (
                      <>
                        <Loader2 size={14} className="animate-spin" />
                        <span>Đang xác thực...</span>
                      </>
                    ) : (
                      <span>Lưu & Xác thực</span>
                    )}
                  </button>
                </div>
              </div>
            </form>
          </div>
        )}

        {settingsTab === 'cloudflare' && <CloudflareAccounts embedded />}

        {settingsTab === 'seo' && (
          <div className="space-y-8 animate-fade-in">
            {/* Google OAuth / API Token & Bing Webmaster API Key */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Google OAuth 2.0 & Manual Token */}
              <div className="p-5 rounded-2xl glass-card space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-2">
                    <KeyRound size={15} className="text-indigo-400" />
                    <span>Google OAuth 2.0 (GA4 & Search Console)</span>
                  </h3>
                  <div className="flex items-center gap-2">
                    {(googleAuth?.accessToken || googleAuth?.refreshToken) && (
                      <span className="px-2 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-[10px] font-mono">
                        Đã kết nối
                      </span>
                    )}
                    {googleAuth && (
                      <button
                        type="button"
                        onClick={() => {
                          setGoogleAuth(null)
                          setGoogleRefreshInput('')
                          addToast({ type: 'info', message: 'Đã xóa kết nối Google' })
                        }}
                        className="text-[11px] text-rose-400 hover:underline"
                      >
                        Gỡ kết nối
                      </button>
                    )}
                  </div>
                </div>

                {/* Redirect URI notice */}
                <div className="p-2.5 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] flex items-center justify-between gap-2 text-[11px]">
                  <div className="min-w-0">
                    <span className="text-[var(--text-muted)]">Redirect URI (OAuth 2.0): </span>
                    <code className="font-mono text-indigo-400 break-all">{GOOGLE_REDIRECT_URI}</code>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await copyToClipboard(GOOGLE_REDIRECT_URI)
                      addToast({ type: 'success', message: 'Đã copy Redirect URI' })
                    }}
                    title="Copy Redirect URI"
                    className="p-1 rounded hover:bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:text-indigo-400 shrink-0"
                  >
                    <Copy size={12} />
                  </button>
                </div>

                {/* Client ID & Secret + Import JSON */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] font-medium text-[var(--text-secondary)]">
                      Google Cloud OAuth Client
                    </label>
                    <label className="px-2.5 py-1 rounded-lg bg-[var(--bg-base)] hover:bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[11px] text-indigo-400 cursor-pointer flex items-center gap-1 transition-colors">
                      <Upload size={11} />
                      <span>Nhập JSON OAuth</span>
                      <input
                        type="file"
                        accept=".json,application/json"
                        onChange={handleImportGoogleJson}
                        className="hidden"
                      />
                    </label>
                  </div>

                  <input
                    type="text"
                    placeholder="Client ID (xxx.apps.googleusercontent.com)"
                    value={googleClientIdInput}
                    onChange={(e) => setGoogleClientIdInput(e.target.value)}
                    className="w-full px-3 py-1.5 rounded-lg bg-[var(--bg-base)] border border-[var(--border-subtle)] focus:border-indigo-500 text-xs font-mono text-[var(--text-primary)] outline-none"
                  />
                  <input
                    type="password"
                    placeholder="Client Secret (tùy chọn với PKCE)"
                    value={googleClientSecretInput}
                    onChange={(e) => setGoogleClientSecretInput(e.target.value)}
                    className="w-full px-3 py-1.5 rounded-lg bg-[var(--bg-base)] border border-[var(--border-subtle)] focus:border-indigo-500 text-xs font-mono text-[var(--text-primary)] outline-none"
                  />
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleGoogleOAuthLogin}
                    disabled={oauthPending}
                    className="flex-1 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-medium flex items-center justify-center gap-2 transition-colors"
                  >
                    {oauthPending ? (
                      <>
                        <Loader2 size={14} className="animate-spin" />
                        <span>Đang chờ xác thực trên trình duyệt (cổng 9000)...</span>
                      </>
                    ) : (
                      <>
                        <ExternalLink size={13} />
                        <span>Đăng nhập Google (OAuth 2.0)</span>
                      </>
                    )}
                  </button>
                  {oauthPending && (
                    <button
                      type="button"
                      onClick={() => cancelGoogleOAuth()}
                      className="px-3 py-2 rounded-lg bg-rose-500/15 border border-rose-500/30 text-rose-400 text-xs font-medium"
                    >
                      Hủy
                    </button>
                  )}
                </div>

                {/* Optional manual token fallback */}
                <details className="pt-2 border-t border-[var(--border-subtle)]">
                  <summary className="text-[11px] text-[var(--text-muted)] cursor-pointer hover:text-[var(--text-secondary)]">
                    Hoặc nhập Access Token / Refresh Token thủ công
                  </summary>
                  <form onSubmit={handleSaveGoogleAuth} className="mt-3 space-y-2">
                    <input
                      type="password"
                      placeholder="Access Token (ya29.a0...)"
                      value={googleAccessInput}
                      onChange={(e) => setGoogleAccessInput(e.target.value)}
                      className="w-full px-3 py-1.5 rounded-lg bg-[var(--bg-base)] border border-[var(--border-subtle)] text-xs font-mono text-[var(--text-primary)] outline-none"
                    />
                    <input
                      type="password"
                      placeholder="Refresh Token (1//...)"
                      value={googleRefreshInput}
                      onChange={(e) => setGoogleRefreshInput(e.target.value)}
                      className="w-full px-3 py-1.5 rounded-lg bg-[var(--bg-base)] border border-[var(--border-subtle)] text-xs font-mono text-[var(--text-primary)] outline-none"
                    />
                    <button
                      type="submit"
                      disabled={testingGoogle}
                      className="w-full py-1.5 rounded-lg bg-[var(--bg-elevated)] hover:bg-[var(--bg-card)] border border-[var(--border-mid)] text-xs text-[var(--text-primary)] transition-colors"
                    >
                      {testingGoogle ? 'Đang kiểm tra...' : 'Lưu Token thủ công'}
                    </button>
                  </form>
                </details>
              </div>

              {/* Bing Webmaster API Key */}
              <form onSubmit={handleSaveBingKey} className="p-5 rounded-2xl glass-card space-y-3.5 h-fit">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-2">
                    <KeyRound size={15} className="text-sky-400" />
                    <span>Bing Webmaster API Key</span>
                  </h3>
                  {bingApiKey && (
                    <button
                      type="button"
                      onClick={() => {
                        setBingApiKey(null)
                        addToast({ type: 'info', message: 'Đã xóa Bing API Key' })
                      }}
                      className="text-[11px] text-rose-400 hover:underline"
                    >
                      Gỡ kết nối
                    </button>
                  )}
                </div>

                <p className="text-[11px] text-[var(--text-muted)]">
                  Lấy key tại Bing Webmaster Tools → Settings → API Access để xem traffic, từ khóa, crawl stats và submit URL.
                </p>

                <div className="space-y-1">
                  <label className="text-[11px] text-[var(--text-secondary)]">
                    API Key {bingApiKey ? '(đã kết nối — nhập key mới để thay thế)' : ''}
                  </label>
                  <input
                    type="password"
                    placeholder="••••••••••••••••••••••••"
                    value={bingKeyInput}
                    onChange={(e) => setBingKeyInput(e.target.value)}
                    className="w-full px-3 py-1.5 rounded-lg bg-[var(--bg-base)] border border-[var(--border-subtle)] focus:border-sky-500 text-xs font-mono text-[var(--text-primary)] outline-none"
                    required
                  />
                </div>

                <button
                  type="submit"
                  disabled={testingBing || !bingKeyInput.trim()}
                  className="w-full py-2 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white text-xs font-medium transition-colors"
                >
                  {testingBing ? 'Đang xác thực...' : 'Xác thực & Lưu Bing Key'}
                </button>
              </form>
            </div>

            <div className="pt-4 border-t border-[var(--border-subtle)]">
              <GoogleAnalyticsManager embedded />
            </div>
          </div>
        )}

        {settingsTab === 'social' && (
          <div className="space-y-5">
            <div className="flex flex-wrap gap-2 pb-3 border-b border-[var(--border-subtle)]">
              {[
                { id: 'dailymotion', label: 'Dailymotion', icon: Video, count: dailymotionAccounts.length },
                { id: 'youtube', label: 'YouTube', icon: YouTubeIcon, count: googleAuth ? 1 : 0 },
                { id: 'vimeo', label: 'Vimeo', icon: Film, count: vimeoAccounts.length },
                { id: 'peertube', label: 'PeerTube', icon: Tv, count: peertubeAccounts.length },
                { id: 'bunny', label: 'Bunny Stream', icon: Clapperboard, count: bunnyAccounts.length },
              ].map((p) => {
                const Icon = p.icon
                const active = socialPlatformTab === p.id
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setSocialPlatformTab(p.id as any)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-medium flex items-center gap-2 border transition-all ${
                      active
                        ? 'bg-indigo-600/20 border-indigo-500/40 text-indigo-300'
                        : 'bg-[var(--bg-card)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <Icon size={13} />
                    <span>{p.label}</span>
                    {p.count > 0 && (
                      <span className="px-1.5 py-0.2 rounded-full bg-[var(--bg-elevated)] text-[10px] font-mono">
                        {p.count}
                      </span>
                    )}
                  </button>
                )
              })}
            </div>

            {socialPlatformTab === 'dailymotion' && <DailymotionAccounts embedded />}
            {socialPlatformTab === 'youtube' && <YouTubeAccounts embedded />}
            {socialPlatformTab === 'vimeo' && <VimeoAccounts embedded />}
            {socialPlatformTab === 'peertube' && <PeerTubeAccounts embedded />}
            {socialPlatformTab === 'bunny' && <BunnyAccounts embedded />}
          </div>
        )}
      </div>
    </div>
  )
}
