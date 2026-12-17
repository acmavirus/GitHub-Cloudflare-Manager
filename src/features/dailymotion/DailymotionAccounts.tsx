import React, { useState } from 'react'
import {
  Plus,
  Trash2,
  KeyRound,
  Lock,
  User,
  CheckCircle2,
  Loader2,
  Video,
  ShieldCheck,
} from 'lucide-react'
import { useAppStore } from '../../lib/useAppStore'
import { dailymotionApi } from './api'
import { DailymotionAccount, DailymotionAuthMode } from '../../types'

interface DailymotionAccountsProps {
  embedded?: boolean
}

export const DailymotionAccounts: React.FC<DailymotionAccountsProps> = ({ embedded = false }) => {
  const {
    dailymotionAccounts,
    addDailymotionAccount,
    removeDailymotionAccount,
    addToast,
    showConfirm,
  } = useAppStore()

  const [name, setName] = useState('')
  const [authMode, setAuthMode] = useState<DailymotionAuthMode>('client_credentials')
  const [apiKey, setApiKey] = useState('')
  const [apiSecret, setApiSecret] = useState('')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [testing, setTesting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim() || !apiKey.trim() || !apiSecret.trim()) return

    setTesting(true)
    setError(null)

    const draft: DailymotionAccount = {
      id: Math.random().toString(36).substring(2, 9),
      name: name.trim(),
      apiKey: apiKey.trim(),
      apiSecret: apiSecret.trim(),
      authMode,
      username: authMode === 'password' ? username.trim() : undefined,
      password: authMode === 'password' ? password : undefined,
    }

    try {
      const session = await dailymotionApi.authenticate(draft)
      const saved: DailymotionAccount = {
        ...draft,
        accessToken: session.accessToken,
        refreshToken: session.refreshToken,
        expiresAt: session.expiresAt,
        apiFlavor: session.apiFlavor,
        profileId: session.profileId,
        profileName: session.profileName,
      }
      addDailymotionAccount(saved)
      setName('')
      setApiKey('')
      setApiSecret('')
      setUsername('')
      setPassword('')
      addToast({
        type: 'success',
        title: 'Kết nối Dailymotion thành công',
        message: `Đã lưu kênh "${saved.profileName || saved.name}" (API ${session.apiFlavor.toUpperCase()}).`,
      })
    } catch (err: any) {
      setError(err?.message || 'Xác thực Dailymotion API Key thất bại.')
    } finally {
      setTesting(false)
    }
  }

  const handleDelete = (acc: DailymotionAccount) => {
    showConfirm({
      title: `Xóa kênh Dailymotion "${acc.name}"?`,
      message: 'API Key & Secret của kênh này sẽ bị xóa khỏi SQLite DB local.',
      confirmText: 'Xóa kênh',
      isDestructive: true,
      onConfirm: () => {
        removeDailymotionAccount(acc.id)
        addToast({ type: 'info', message: `Đã gỡ kênh ${acc.name}` })
      },
    })
  }

  return (
    <div
      className={
        embedded
          ? 'space-y-6 animate-fade-in select-none'
          : 'flex-1 h-full p-6 overflow-y-auto space-y-6 animate-fade-in select-none'
      }
    >
      {/* Top Banner */}
      <div className="p-4 rounded-xl glass-card border-l-4 border-violet-500 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <h2 className="text-sm font-semibold text-[var(--text-primary)] flex items-center gap-2">
            <Video size={16} className="text-violet-400" />
            <span>Dailymotion API Keys (Social Studio)</span>
          </h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Lấy API Key & Secret tại Dailymotion Studio → Settings → Account → API keys để quản lý video, upload và playlists.
          </p>
        </div>
        <div className="px-3 py-1.5 rounded-lg bg-violet-500/10 border border-violet-500/20 text-violet-400 text-xs font-mono">
          {dailymotionAccounts.length} Kênh kết nối
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Add API Key Form */}
        <div className="lg:col-span-1 p-5 rounded-2xl glass-card space-y-4 h-fit">
          <h3 className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-2">
            <Plus size={15} className="text-violet-400" />
            <span>Thêm Dailymotion API Key</span>
          </h3>

          <form onSubmit={handleAdd} className="space-y-3.5">
            <div className="space-y-1">
              <label className="text-[11px] font-medium text-[var(--text-secondary)]">Tên kênh / Nhãn</label>
              <div className="relative">
                <User size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
                <input
                  type="text"
                  placeholder="Ví dụ: VideoDown Channel..."
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-[var(--bg-base)] border border-[var(--border-subtle)] focus:border-violet-500 text-xs text-[var(--text-primary)] outline-none"
                  required
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-medium text-[var(--text-secondary)]">Phương thức xác thực</label>
              <div className="grid grid-cols-2 gap-1.5 bg-[var(--bg-base)] p-1 rounded-lg border border-[var(--border-subtle)] text-[11px]">
                <button
                  type="button"
                  onClick={() => setAuthMode('client_credentials')}
                  className={`py-1 rounded-md font-medium transition-colors ${
                    authMode === 'client_credentials'
                      ? 'bg-violet-600/20 text-violet-400 font-semibold'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  Private API Key
                </button>
                <button
                  type="button"
                  onClick={() => setAuthMode('password')}
                  className={`py-1 rounded-md font-medium transition-colors ${
                    authMode === 'password'
                      ? 'bg-violet-600/20 text-violet-400 font-semibold'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  Key + Tài khoản
                </button>
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-medium text-[var(--text-secondary)]">API Key (Client ID)</label>
              <div className="relative">
                <KeyRound size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
                <input
                  type="text"
                  placeholder="API Key..."
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-[var(--bg-base)] border border-[var(--border-subtle)] focus:border-violet-500 text-xs font-mono text-[var(--text-primary)] outline-none"
                  required
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-medium text-[var(--text-secondary)]">API Secret</label>
              <div className="relative">
                <Lock size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
                <input
                  type="password"
                  placeholder="••••••••••••••••"
                  value={apiSecret}
                  onChange={(e) => setApiSecret(e.target.value)}
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-[var(--bg-base)] border border-[var(--border-subtle)] focus:border-violet-500 text-xs font-mono text-[var(--text-primary)] outline-none"
                  required
                />
              </div>
            </div>

            {authMode === 'password' && (
              <div className="space-y-2.5 pt-1 border-t border-[var(--border-subtle)]">
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-[var(--text-secondary)]">Username / Email</label>
                  <input
                    type="text"
                    placeholder="channel@email.com"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="w-full px-3 py-1.5 rounded-lg bg-[var(--bg-base)] border border-[var(--border-subtle)] focus:border-violet-500 text-xs text-[var(--text-primary)] outline-none"
                    required
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-[var(--text-secondary)]">Mật khẩu Dailymotion</label>
                  <input
                    type="password"
                    placeholder="••••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full px-3 py-1.5 rounded-lg bg-[var(--bg-base)] border border-[var(--border-subtle)] focus:border-violet-500 text-xs text-[var(--text-primary)] outline-none"
                    required
                  />
                </div>
              </div>
            )}

            {error && (
              <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/20 text-[11px] text-rose-400">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={testing}
              className="w-full py-2 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white font-medium text-xs flex items-center justify-center gap-2 transition-colors"
            >
              {testing ? (
                <>
                  <Loader2 size={14} className="animate-spin" />
                  <span>Đang xác thực OAuth...</span>
                </>
              ) : (
                <>
                  <ShieldCheck size={14} />
                  <span>Xác thực & Lưu API Key</span>
                </>
              )}
            </button>
          </form>
        </div>

        {/* Connected Channels List */}
        <div className="lg:col-span-2 space-y-3">
          <h3 className="text-xs font-semibold text-[var(--text-primary)]">
            Kênh đã kết nối ({dailymotionAccounts.length})
          </h3>

          {dailymotionAccounts.length === 0 ? (
            <div className="p-8 rounded-2xl border border-dashed border-[var(--border-subtle)] text-center text-xs text-[var(--text-muted)]">
              Chưa có tài khoản Dailymotion nào. Thêm API Key ở form bên cạnh để sử dụng Social Studio.
            </div>
          ) : (
            dailymotionAccounts.map((acc) => (
              <div key={acc.id} className="flex items-center justify-between p-4 rounded-xl glass-card">
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-[var(--text-primary)] truncate">{acc.name}</span>
                    <span className="flex items-center gap-1 text-[10px] text-emerald-400 bg-emerald-500/10 px-1.5 py-0.5 rounded font-mono">
                      <CheckCircle2 size={10} />
                      <span>API {(acc.apiFlavor || 'v2').toUpperCase()}</span>
                    </span>
                    <span className="text-[10px] font-mono text-violet-400 bg-violet-500/10 px-1.5 py-0.5 rounded">
                      {acc.authMode === 'client_credentials' ? 'Private Key' : 'Password Grant'}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-[11px] text-[var(--text-secondary)] font-mono">
                    {acc.profileName && <span>Kênh: {acc.profileName}</span>}
                    <span>•</span>
                    <span>Key: {acc.apiKey.slice(0, 8)}••••</span>
                  </div>
                </div>

                <button
                  onClick={() => handleDelete(acc)}
                  title="Gỡ kênh"
                  className="p-2 rounded-lg hover:bg-rose-500/15 text-[var(--text-muted)] hover:text-rose-400 transition-colors shrink-0"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  )
}
