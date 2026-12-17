import React, { useState } from 'react'
import { Film, Plus, Trash2, KeyRound, CheckCircle2, Loader2 } from 'lucide-react'
import { useAppStore } from '../../lib/useAppStore'
import { vimeoApi } from './api'
import { VimeoAccount } from '../../types'

interface VimeoAccountsProps {
  embedded?: boolean
}

export const VimeoAccounts: React.FC<VimeoAccountsProps> = ({ embedded = false }) => {
  const { vimeoAccounts, addVimeoAccount, removeVimeoAccount, addToast, showConfirm } = useAppStore()
  const [name, setName] = useState('')
  const [token, setToken] = useState('')
  const [testing, setTesting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim() || !token.trim()) return
    setTesting(true)
    setError(null)
    try {
      const profile = await vimeoApi.getProfile(token.trim())
      const account: VimeoAccount = {
        id: Math.random().toString(36).substring(2, 9),
        name: name.trim(),
        accessToken: token.trim(),
        userId: profile.userId,
        userName: profile.userName,
        accountType: profile.accountType,
      }
      addVimeoAccount(account)
      setName('')
      setToken('')
      addToast({
        type: 'success',
        title: 'Kết nối Vimeo thành công',
        message: `Đã lưu tài khoản ${profile.userName} (${profile.accountType}).`,
      })
    } catch (err: any) {
      setError(err?.message || 'Vimeo Personal Access Token không hợp lệ.')
    } finally {
      setTesting(false)
    }
  }

  const handleDelete = (acc: VimeoAccount) => {
    showConfirm({
      title: `Xóa tài khoản Vimeo "${acc.name}"?`,
      message: 'Token Vimeo này sẽ bị gỡ khỏi SQLite DB local.',
      confirmText: 'Xóa',
      isDestructive: true,
      onConfirm: () => {
        removeVimeoAccount(acc.id)
        addToast({ type: 'info', message: `Đã gỡ ${acc.name}` })
      },
    })
  }

  return (
    <div className={embedded ? 'space-y-5 animate-fade-in select-none' : 'p-6 space-y-5'}>
      <div className="p-4 rounded-xl glass-card border-l-4 border-cyan-500 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <h2 className="text-sm font-semibold text-[var(--text-primary)] flex items-center gap-2">
            <Film size={16} className="text-cyan-400" />
            <span>Vimeo Personal Access Tokens</span>
          </h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Tạo Personal Access Token tại developer.vimeo.com/apps (bật scopes: public, private, create, edit, delete, upload, video_files).
          </p>
        </div>
        <div className="px-3 py-1.5 rounded-lg bg-cyan-500/10 border border-cyan-500/20 text-cyan-400 text-xs font-mono">
          {vimeoAccounts.length} Kênh kết nối
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form onSubmit={handleAdd} className="p-5 rounded-2xl glass-card space-y-3 h-fit">
          <h3 className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-2">
            <Plus size={14} className="text-cyan-400" />
            <span>Thêm tài khoản Vimeo</span>
          </h3>
          {error && (
            <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-400">
              {error}
            </div>
          )}
          <input
            type="text"
            placeholder="Tên gợi nhớ (VD: Vimeo Studio Chính)"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full px-3 py-2 rounded-lg bg-[var(--bg-base)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] outline-none"
            required
          />
          <div className="relative">
            <KeyRound size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              type="password"
              placeholder="Personal Access Token"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              className="w-full pl-8 pr-3 py-2 rounded-lg bg-[var(--bg-base)] border border-[var(--border-subtle)] text-xs font-mono text-[var(--text-primary)] outline-none"
              required
            />
          </div>
          <button
            type="submit"
            disabled={testing || !name.trim() || !token.trim()}
            className="w-full py-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white text-xs font-medium flex items-center justify-center gap-2"
          >
            {testing && <Loader2 size={13} className="animate-spin" />}
            <span>{testing ? 'Đang kiểm tra Token...' : 'Xác thực & Lưu Vimeo'}</span>
          </button>
        </form>

        <div className="space-y-2.5">
          {vimeoAccounts.map((acc) => (
            <div key={acc.id} className="p-4 rounded-2xl glass-card flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-[var(--text-primary)]">{acc.name}</span>
                  <span className="px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-400 text-[10px] inline-flex items-center gap-1">
                    <CheckCircle2 size={10} /> {acc.accountType || 'connected'}
                  </span>
                </div>
                <p className="text-[11px] text-[var(--text-muted)] truncate">
                  {acc.userName} {acc.userId ? `• ID: ${acc.userId}` : ''}
                </p>
              </div>
              <button
                onClick={() => handleDelete(acc)}
                className="p-1.5 rounded-lg hover:bg-rose-500/10 text-[var(--text-muted)] hover:text-rose-400"
              >
                <Trash2 size={14} />
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
