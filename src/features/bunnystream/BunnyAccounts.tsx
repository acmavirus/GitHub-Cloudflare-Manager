import React, { useState } from 'react'
import { Clapperboard, Plus, Trash2, KeyRound, CheckCircle2, Loader2 } from 'lucide-react'
import { useAppStore } from '../../lib/useAppStore'
import { bunnyApi } from './api'
import { BunnyAccount } from '../../types'

interface BunnyAccountsProps {
  embedded?: boolean
}

export const BunnyAccounts: React.FC<BunnyAccountsProps> = ({ embedded = false }) => {
  const { bunnyAccounts, addBunnyAccount, removeBunnyAccount, addToast, showConfirm } = useAppStore()
  const [name, setName] = useState('')
  const [libraryId, setLibraryId] = useState('')
  const [apiKey, setApiKey] = useState('')
  const [cdnHostname, setCdnHostname] = useState('')
  const [testing, setTesting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim() || !libraryId.trim() || !apiKey.trim()) return
    setTesting(true)
    setError(null)
    const draft: BunnyAccount = {
      id: Math.random().toString(36).substring(2, 9),
      name: name.trim(),
      libraryId: libraryId.trim(),
      apiKey: apiKey.trim(),
      cdnHostname: cdnHostname.trim() || undefined,
    }
    try {
      await bunnyApi.getVideos(draft, 1)
      addBunnyAccount(draft)
      setName('')
      setLibraryId('')
      setApiKey('')
      setCdnHostname('')
      addToast({ type: 'success', title: 'Kết nối Bunny Stream thành công', message: `Library ID: ${draft.libraryId}` })
    } catch (err: any) {
      setError(err?.message || 'Library ID hoặc AccessKey Bunny Stream không hợp lệ.')
    } finally {
      setTesting(false)
    }
  }

  return (
    <div className={embedded ? 'space-y-5 animate-fade-in select-none' : 'p-6 space-y-5'}>
      <div className="p-4 rounded-xl glass-card border-l-4 border-amber-500 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <h2 className="text-sm font-semibold text-[var(--text-primary)] flex items-center gap-2">
            <Clapperboard size={16} className="text-amber-400" />
            <span>Bunny Stream Libraries (AccessKey API)</span>
          </h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Lấy Video Library ID, API AccessKey và CDN Hostname tại dash.bunny.net → Stream → Library → API.
          </p>
        </div>
        <div className="px-3 py-1.5 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-400 text-xs font-mono">
          {bunnyAccounts.length} Library
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form onSubmit={handleAdd} className="p-5 rounded-2xl glass-card space-y-3 h-fit">
          <h3 className="text-xs font-semibold flex items-center gap-2">
            <Plus size={14} className="text-amber-400" /> Thêm Bunny Stream Library
          </h3>
          {error && <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-400">{error}</div>}
          <input type="text" placeholder="Tên Library gợi nhớ" value={name} onChange={(e) => setName(e.target.value)} className="w-full px-3 py-2 rounded-lg bg-[var(--bg-base)] border border-[var(--border-subtle)] text-xs outline-none" required />
          <input type="text" placeholder="Library ID (VD: 312456)" value={libraryId} onChange={(e) => setLibraryId(e.target.value)} className="w-full px-3 py-2 rounded-lg bg-[var(--bg-base)] border border-[var(--border-subtle)] text-xs font-mono outline-none" required />
          <div className="relative">
            <KeyRound size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
            <input type="password" placeholder="Stream API AccessKey" value={apiKey} onChange={(e) => setApiKey(e.target.value)} className="w-full pl-8 pr-3 py-2 rounded-lg bg-[var(--bg-base)] border border-[var(--border-subtle)] text-xs font-mono outline-none" required />
          </div>
          <input type="text" placeholder="CDN Hostname (tùy chọn: vz-xxxx.b-cdn.net)" value={cdnHostname} onChange={(e) => setCdnHostname(e.target.value)} className="w-full px-3 py-2 rounded-lg bg-[var(--bg-base)] border border-[var(--border-subtle)] text-xs font-mono outline-none" />
          <button type="submit" disabled={testing} className="w-full py-2 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-medium flex items-center justify-center gap-2">
            {testing && <Loader2 size={13} className="animate-spin" />}
            <span>{testing ? 'Đang kiểm tra...' : 'Xác thực & Lưu Bunny Library'}</span>
          </button>
        </form>

        <div className="space-y-2.5">
          {bunnyAccounts.map((acc) => (
            <div key={acc.id} className="p-4 rounded-2xl glass-card flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold">{acc.name}</span>
                  <span className="px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-400 text-[10px] inline-flex items-center gap-1">
                    <CheckCircle2 size={10} /> Lib #{acc.libraryId}
                  </span>
                </div>
                <p className="text-[11px] text-[var(--text-muted)] truncate">{acc.cdnHostname || 'Iframe embed mặc định'}</p>
              </div>
              <button
                onClick={() =>
                  showConfirm({
                    title: `Xóa Library "${acc.name}"?`,
                    message: 'Thông tin Bunny Library này sẽ bị xóa khỏi DB local.',
                    confirmText: 'Xóa',
                    isDestructive: true,
                    onConfirm: () => removeBunnyAccount(acc.id),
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
