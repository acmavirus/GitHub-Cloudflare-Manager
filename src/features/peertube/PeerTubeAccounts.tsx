import React, { useState } from 'react'
import { Tv, Plus, Trash2, CheckCircle2, Loader2 } from 'lucide-react'
import { useAppStore } from '../../lib/useAppStore'
import { peertubeApi } from './api'
import { PeerTubeAccount } from '../../types'

interface PeerTubeAccountsProps {
  embedded?: boolean
}

export const PeerTubeAccounts: React.FC<PeerTubeAccountsProps> = ({ embedded = false }) => {
  const { peertubeAccounts, addPeerTubeAccount, removePeerTubeAccount, addToast, showConfirm } =
    useAppStore()
  const [name, setName] = useState('')
  const [instanceUrl, setInstanceUrl] = useState('https://peertube.tv')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [accessToken, setAccessToken] = useState('')
  const [testing, setTesting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim() || !instanceUrl.trim()) return
    setTesting(true)
    setError(null)
    try {
      const auth = await peertubeApi.authenticate({ instanceUrl, username, password, accessToken })
      const acc: PeerTubeAccount = {
        id: Math.random().toString(36).substring(2, 9),
        name: name.trim(),
        instanceUrl: auth.instanceUrl,
        username: auth.username,
        accessToken: auth.accessToken,
        refreshToken: auth.refreshToken,
        expiresAt: auth.expiresAt,
        channelId: auth.channelId,
        channelName: auth.channelName,
      }
      addPeerTubeAccount(acc)
      setName('')
      setUsername('')
      setPassword('')
      setAccessToken('')
      addToast({
        type: 'success',
        title: 'Kết nối PeerTube thành công',
        message: `Đã lưu kênh ${auth.channelName || auth.username} trên ${auth.instanceUrl}.`,
      })
    } catch (err: any) {
      setError(err?.message || 'Kết nối PeerTube thất bại.')
    } finally {
      setTesting(false)
    }
  }

  return (
    <div className={embedded ? 'space-y-5 animate-fade-in select-none' : 'p-6 space-y-5'}>
      <div className="p-4 rounded-xl glass-card border-l-4 border-orange-500 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <h2 className="text-sm font-semibold text-[var(--text-primary)] flex items-center gap-2">
            <Tv size={16} className="text-orange-400" />
            <span>PeerTube Instances (Fediverse Video)</span>
          </h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Hỗ trợ mọi server PeerTube công cộng hoặc tự host: đăng nhập qua REST OAuth hoặc nhập trực tiếp Access Token.
          </p>
        </div>
        <div className="px-3 py-1.5 rounded-lg bg-orange-500/10 border border-orange-500/20 text-orange-400 text-xs font-mono">
          {peertubeAccounts.length} Instance
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form onSubmit={handleAdd} className="p-5 rounded-2xl glass-card space-y-3 h-fit">
          <h3 className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-2">
            <Plus size={14} className="text-orange-400" /> Thêm PeerTube Account
          </h3>
          {error && <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-400">{error}</div>}
          <input type="text" placeholder="Tên gợi nhớ" value={name} onChange={(e) => setName(e.target.value)} className="w-full px-3 py-2 rounded-lg bg-[var(--bg-base)] border border-[var(--border-subtle)] text-xs outline-none" required />
          <input type="text" placeholder="Instance URL (VD: https://peertube.tv)" value={instanceUrl} onChange={(e) => setInstanceUrl(e.target.value)} className="w-full px-3 py-2 rounded-lg bg-[var(--bg-base)] border border-[var(--border-subtle)] text-xs font-mono outline-none" required />
          <div className="grid grid-cols-2 gap-2">
            <input type="text" placeholder="Username / Email" value={username} onChange={(e) => setUsername(e.target.value)} className="w-full px-3 py-2 rounded-lg bg-[var(--bg-base)] border border-[var(--border-subtle)] text-xs outline-none" />
            <input type="password" placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} className="w-full px-3 py-2 rounded-lg bg-[var(--bg-base)] border border-[var(--border-subtle)] text-xs outline-none" />
          </div>
          <input type="password" placeholder="Hoặc dán Access Token trực tiếp (tùy chọn)" value={accessToken} onChange={(e) => setAccessToken(e.target.value)} className="w-full px-3 py-2 rounded-lg bg-[var(--bg-base)] border border-[var(--border-subtle)] text-xs font-mono outline-none" />
          <button type="submit" disabled={testing} className="w-full py-2 rounded-lg bg-orange-600 hover:bg-orange-500 text-white text-xs font-medium flex items-center justify-center gap-2">
            {testing && <Loader2 size={13} className="animate-spin" />}
            <span>{testing ? 'Đang kết nối...' : 'Xác thực & Lưu PeerTube'}</span>
          </button>
        </form>

        <div className="space-y-2.5">
          {peertubeAccounts.map((acc) => (
            <div key={acc.id} className="p-4 rounded-2xl glass-card flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-[var(--text-primary)]">{acc.name}</span>
                  <span className="px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-400 text-[10px] inline-flex items-center gap-1">
                    <CheckCircle2 size={10} /> Connected
                  </span>
                </div>
                <p className="text-[11px] text-[var(--text-muted)] truncate">{acc.instanceUrl} • {acc.channelName || acc.username}</p>
              </div>
              <button
                onClick={() =>
                  showConfirm({
                    title: `Xóa "${acc.name}"?`,
                    message: 'Thông tin PeerTube này sẽ bị xóa khỏi DB local.',
                    confirmText: 'Xóa',
                    isDestructive: true,
                    onConfirm: () => removePeerTubeAccount(acc.id),
                  })
                }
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
