import React, { useState, useEffect, useMemo } from 'react'
import {
  Clapperboard,
  Upload,
  FolderOpen,
  RotateCw,
  Search,
  Eye,
  HardDrive,
  ExternalLink,
  Copy,
  Code2,
  Edit2,
  Trash2,
  Plus,
  Loader2,
  Settings,
  X,
} from 'lucide-react'
import { useAppStore } from '../../lib/useAppStore'
import { BunnyCollection, BunnyVideo } from '../../types'
import { bunnyApi } from './api'
import { copyToClipboard, openExternalUrl, formatDuration, formatBytes } from '../../lib/utils'
import { localDb, formatSyncedAt } from '../../lib/db'

type BunnyTab = 'videos' | 'upload' | 'collections'

interface BunnyCache {
  videos: BunnyVideo[]
  collections: BunnyCollection[]
  syncedAt?: string
}

export const BunnyStreamView: React.FC = () => {
  const { bunnyAccounts, openSettings, addToast, showConfirm } = useAppStore()
  const [selectedId, setSelectedId] = useState(bunnyAccounts[0]?.id || '')
  const [activeTab, setActiveTab] = useState<BunnyTab>('videos')
  const [cacheMap, setCacheMap] = useState<Record<string, BunnyCache>>({})
  const [syncing, setSyncing] = useState(false)
  const [search, setSearch] = useState('')

  // Edit
  const [editing, setEditing] = useState<BunnyVideo | null>(null)
  const [editTitle, setEditTitle] = useState('')
  const [editCol, setEditCol] = useState('')

  // Upload
  const [uploadMode, setUploadMode] = useState<'file' | 'url'>('file')
  const [file, setFile] = useState<File | null>(null)
  const [remoteUrl, setRemoteUrl] = useState('')
  const [upTitle, setUpTitle] = useState('')
  const [upCol, setUpCol] = useState('')
  const [uploading, setUploading] = useState(false)

  // Collections
  const [colName, setColName] = useState('')

  useEffect(() => {
    if (!selectedId && bunnyAccounts[0]) setSelectedId(bunnyAccounts[0].id)
    else if (selectedId && !bunnyAccounts.some((a) => a.id === selectedId)) {
      setSelectedId(bunnyAccounts[0]?.id || '')
    }
  }, [bunnyAccounts, selectedId])

  useEffect(() => {
    let active = true
    localDb.getNamespaceCache<any>('bunnystream').then((entries) => {
      if (!active) return
      const next: Record<string, BunnyCache> = {}
      for (const [k, rec] of Object.entries(entries)) {
        if (k.startsWith('account:')) next[k.slice(8)] = { ...rec.data, syncedAt: rec.syncedAt }
      }
      setCacheMap(next)
    })
    return () => {
      active = false
    }
  }, [bunnyAccounts.length])

  const selectedAccount = bunnyAccounts.find((a) => a.id === selectedId)
  const activeCache = cacheMap[selectedId] || { videos: [], collections: [] }

  const persist = async (accountId: string, payload: BunnyCache) => {
    const ts = await localDb.setCache('bunnystream', `account:${accountId}`, payload)
    setCacheMap((prev) => ({ ...prev, [accountId]: { ...payload, syncedAt: ts } }))
  }

  const syncData = async () => {
    if (!selectedAccount) return
    setSyncing(true)
    try {
      const [videos, collections] = await Promise.all([
        bunnyApi.getVideos(selectedAccount, 50),
        bunnyApi.getCollections(selectedAccount).catch(() => [] as BunnyCollection[]),
      ])
      await persist(selectedAccount.id, { videos, collections })
      addToast({ type: 'success', message: `Đã đồng bộ ${videos.length} video & ${collections.length} Collections.` })
    } catch (err: any) {
      addToast({ type: 'error', title: 'Lỗi đồng bộ Bunny Stream', message: err?.message || 'Thất bại' })
    } finally {
      setSyncing(false)
    }
  }

  const filteredVideos = useMemo(() => {
    const q = search.trim().toLowerCase()
    return activeCache.videos.filter((v) => !q || v.title.toLowerCase().includes(q) || v.guid.toLowerCase().includes(q))
  }, [activeCache.videos, search])

  if (bunnyAccounts.length === 0) {
    return (
      <div className="flex-1 h-full flex items-center justify-center p-8 select-none">
        <div className="max-w-md w-full p-6 rounded-2xl glass-card text-center space-y-4">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400">
            <Clapperboard size={28} />
          </div>
          <div className="space-y-1.5">
            <h3 className="text-base font-semibold text-[var(--text-primary)]">Chưa kết nối Bunny Stream</h3>
            <p className="text-xs text-[var(--text-secondary)]">
              Thêm Library ID & AccessKey trong Settings → Social Studio → Bunny Stream để quản lý video CDN/HLS.
            </p>
          </div>
          <button onClick={() => openSettings('social')} className="px-4 py-2 rounded-xl bg-amber-600 text-white text-xs font-medium inline-flex items-center gap-2">
            <Settings size={14} /> <span>Mở Settings → Social Studio</span>
          </button>
        </div>
      </div>
    )
  }

  const totalViews = activeCache.videos.reduce((s, v) => s + v.views, 0)
  const totalStorage = activeCache.videos.reduce((s, v) => s + v.storageSize, 0)

  return (
    <div className="flex-1 h-full overflow-y-auto p-6 space-y-6 animate-fade-in">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <select value={selectedId} onChange={(e) => setSelectedId(e.target.value)} className="px-3 py-2 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs font-medium outline-none">
            {bunnyAccounts.map((a) => (
              <option key={a.id} value={a.id}>{a.name} (Lib #{a.libraryId})</option>
            ))}
          </select>
          <button onClick={syncData} disabled={syncing} className="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-medium flex items-center gap-2">
            <RotateCw size={13} className={syncing ? 'animate-spin' : ''} />
            <span>{syncing ? 'Đang đồng bộ...' : 'Cập nhật'}</span>
          </button>
        </div>
        <div className="text-[11px] text-[var(--text-muted)]">
          DB local: <span className="font-mono text-[var(--text-secondary)]">{formatSyncedAt(activeCache.syncedAt)}</span>
        </div>
      </div>

      {/* KPI */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl glass-card space-y-1">
          <div className="text-[11px] text-[var(--text-muted)] flex justify-between"><span>Videos</span><Clapperboard size={14} className="text-amber-400" /></div>
          <div className="text-xl font-bold">{activeCache.videos.length}</div>
        </div>
        <div className="p-4 rounded-2xl glass-card space-y-1">
          <div className="text-[11px] text-[var(--text-muted)] flex justify-between"><span>Tổng Views</span><Eye size={14} className="text-emerald-400" /></div>
          <div className="text-xl font-bold">{totalViews.toLocaleString()}</div>
        </div>
        <div className="p-4 rounded-2xl glass-card space-y-1">
          <div className="text-[11px] text-[var(--text-muted)] flex justify-between"><span>Dung lượng</span><HardDrive size={14} className="text-sky-400" /></div>
          <div className="text-xl font-bold">{formatBytes(totalStorage)}</div>
        </div>
        <div className="p-4 rounded-2xl glass-card space-y-1">
          <div className="text-[11px] text-[var(--text-muted)] flex justify-between"><span>Collections</span><FolderOpen size={14} className="text-indigo-400" /></div>
          <div className="text-xl font-bold">{activeCache.collections.length}</div>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-[var(--border-subtle)] pb-3">
        {[
          { id: 'videos', label: 'Video trong Library', icon: Clapperboard, badge: activeCache.videos.length },
          { id: 'upload', label: 'Upload / Fetch URL', icon: Upload },
          { id: 'collections', label: 'Collections', icon: FolderOpen, badge: activeCache.collections.length },
        ].map((t) => {
          const Icon = t.icon
          const active = activeTab === t.id
          return (
            <button key={t.id} onClick={() => setActiveTab(t.id as BunnyTab)} className={`px-3.5 py-2 rounded-xl text-xs font-medium flex items-center gap-2 ${active ? 'bg-amber-600 text-white' : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)]'}`}>
              <Icon size={14} /> <span>{t.label}</span>
              {t.badge !== undefined && <span className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-black/20">{t.badge}</span>}
            </button>
          )
        })}
      </div>

      {activeTab === 'videos' && (
        <div className="space-y-4">
          <div className="relative max-w-md">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
            <input type="text" placeholder="Tìm video theo tiêu đề, GUID..." value={search} onChange={(e) => setSearch(e.target.value)} className="w-full pl-9 pr-3 py-2 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs outline-none" />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {filteredVideos.map((v) => (
              <div key={v.guid} className="rounded-2xl glass-card p-4 flex flex-col justify-between space-y-3">
                <div className="space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <h4 className="text-xs font-semibold line-clamp-2">{v.title}</h4>
                    <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-400 text-[10px] font-mono shrink-0">{formatDuration(v.lengthSec)}</span>
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)] flex flex-wrap gap-3">
                    <span className="inline-flex items-center gap-1"><Eye size={12} /> {v.views.toLocaleString()}</span>
                    <span>{formatBytes(v.storageSize)}</span>
                    <span>Encode: {v.encodeProgress}%</span>
                  </div>
                  <div className="text-[10px] font-mono text-[var(--text-muted)] truncate">{v.guid}</div>
                </div>
                <div className="pt-2.5 border-t border-[var(--border-subtle)] flex justify-between items-center">
                  <div className="flex gap-1">
                    <button onClick={() => openExternalUrl(v.embedUrl)} title="Mở Player" className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)]"><ExternalLink size={13} /></button>
                    <button onClick={async () => { await copyToClipboard(v.hlsUrl || v.embedUrl); addToast({ type: 'success', message: v.hlsUrl ? 'Đã copy HLS URL' : 'Đã copy Embed URL' }) }} title="Copy Link" className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)]"><Copy size={13} /></button>
                    <button onClick={async () => { await copyToClipboard(`<iframe src="${v.embedUrl}" loading="lazy" style="border:0;width:100%;aspect-ratio:16/9" allowfullscreen></iframe>`); addToast({ type: 'success', message: 'Đã copy Iframe Embed' }) }} title="Copy Embed" className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)]"><Code2 size={13} /></button>
                  </div>
                  <div className="flex gap-1">
                    <button onClick={() => { setEditing(v); setEditTitle(v.title); setEditCol(v.collectionId || '') }} className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)]"><Edit2 size={13} /></button>
                    <button
                      onClick={() =>
                        showConfirm({
                          title: `Xóa "${v.title}"?`,
                          message: 'Video sẽ bị xóa khỏi Bunny Stream Library.',
                          confirmText: 'Xóa',
                          isDestructive: true,
                          onConfirm: async () => {
                            if (!selectedAccount) return
                            await bunnyApi.deleteVideo(selectedAccount, v.guid)
                            await persist(selectedAccount.id, { ...activeCache, videos: activeCache.videos.filter((x) => x.guid !== v.guid) })
                          },
                        })
                      }
                      className="p-1.5 rounded-lg hover:bg-rose-500/10 text-rose-400"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {activeTab === 'upload' && (
        <form
          onSubmit={async (e) => {
            e.preventDefault()
            if (!selectedAccount || !upTitle.trim()) return
            setUploading(true)
            try {
              if (uploadMode === 'file') {
                const created = await bunnyApi.uploadLocalFile(selectedAccount, file!, { title: upTitle.trim(), collectionId: upCol || undefined })
                await persist(selectedAccount.id, { ...activeCache, videos: [created, ...activeCache.videos] })
              } else {
                await bunnyApi.fetchFromUrl(selectedAccount, { url: remoteUrl.trim(), title: upTitle.trim(), collectionId: upCol || undefined })
              }
              addToast({ type: 'success', message: 'Đã gửi video lên Bunny Stream!' })
              setFile(null); setRemoteUrl(''); setUpTitle(''); setActiveTab('videos')
            } catch (err: any) {
              addToast({ type: 'error', title: 'Lỗi', message: err?.message || 'Thất bại' })
            } finally {
              setUploading(false)
            }
          }}
          className="max-w-2xl p-6 rounded-2xl glass-card space-y-4"
        >
          <div className="flex gap-2">
            <button type="button" onClick={() => setUploadMode('file')} className={`px-3 py-1.5 rounded-lg text-xs font-medium ${uploadMode === 'file' ? 'bg-amber-600 text-white' : 'bg-[var(--bg-elevated)]'}`}>Upload File</button>
            <button type="button" onClick={() => setUploadMode('url')} className={`px-3 py-1.5 rounded-lg text-xs font-medium ${uploadMode === 'url' ? 'bg-amber-600 text-white' : 'bg-[var(--bg-elevated)]'}`}>Fetch từ URL</button>
          </div>
          {uploadMode === 'file' ? (
            <input type="file" accept="video/*" onChange={(e) => { const f = e.target.files?.[0] || null; setFile(f); if (f && !upTitle.trim()) setUpTitle(f.name.replace(/\.[^.]+$/, '')) }} className="w-full text-xs" required />
          ) : (
            <input type="url" placeholder="https://..." value={remoteUrl} onChange={(e) => setRemoteUrl(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] text-xs font-mono" required />
          )}
          <input type="text" placeholder="Tiêu đề video" value={upTitle} onChange={(e) => setUpTitle(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] text-xs" required />
          <select value={upCol} onChange={(e) => setUpCol(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] text-xs">
            <option value="">-- Không chọn Collection --</option>
            {activeCache.collections.map((c) => <option key={c.guid} value={c.guid}>{c.name}</option>)}
          </select>
          <button type="submit" disabled={uploading} className="w-full py-2.5 rounded-xl bg-amber-600 text-white text-xs font-medium flex items-center justify-center gap-2">
            {uploading ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
            <span>{uploading ? 'Đang gửi...' : 'Upload lên Bunny Stream'}</span>
          </button>
        </form>
      )}

      {activeTab === 'collections' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form
            onSubmit={async (e) => {
              e.preventDefault()
              if (!selectedAccount || !colName.trim()) return
              const created = await bunnyApi.createCollection(selectedAccount, colName.trim())
              await persist(selectedAccount.id, { ...activeCache, collections: [created, ...activeCache.collections] })
              setColName('')
            }}
            className="p-5 rounded-2xl glass-card space-y-3 h-fit"
          >
            <h3 className="text-xs font-semibold flex items-center gap-2"><Plus size={14} className="text-amber-400" /> Tạo Collection</h3>
            <input type="text" placeholder="Tên Collection..." value={colName} onChange={(e) => setColName(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] text-xs" required />
            <button type="submit" className="w-full py-2 rounded-xl bg-amber-600 text-white text-xs font-medium">Tạo Collection</button>
          </form>
          <div className="lg:col-span-2 space-y-2.5">
            {activeCache.collections.map((c) => (
              <div key={c.guid} className="p-4 rounded-2xl glass-card flex justify-between items-center">
                <div>
                  <h4 className="text-xs font-semibold">{c.name}</h4>
                  <p className="text-[11px] text-[var(--text-muted)]">{c.videoCount} videos • {formatBytes(c.totalSize)}</p>
                </div>
                <button
                  onClick={async () => {
                    if (!selectedAccount) return
                    await bunnyApi.deleteCollection(selectedAccount, c.guid)
                    await persist(selectedAccount.id, { ...activeCache, collections: activeCache.collections.filter((x) => x.guid !== c.guid) })
                  }}
                  className="p-1.5 rounded-lg hover:bg-rose-500/10 text-rose-400"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {editing && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault()
              if (!selectedAccount) return
              await bunnyApi.updateVideo(selectedAccount, editing.guid, { title: editTitle, collectionId: editCol || undefined })
              await persist(selectedAccount.id, {
                ...activeCache,
                videos: activeCache.videos.map((x) => (x.guid === editing.guid ? { ...x, title: editTitle, collectionId: editCol || undefined } : x)),
              })
              setEditing(null)
              addToast({ type: 'success', message: 'Đã cập nhật Bunny video' })
            }}
            className="w-full max-w-md p-6 rounded-2xl glass-card bg-[var(--bg-card)] space-y-3"
          >
            <div className="flex justify-between items-center">
              <h3 className="text-sm font-semibold">Sửa video Bunny</h3>
              <button type="button" onClick={() => setEditing(null)}><X size={16} /></button>
            </div>
            <input type="text" value={editTitle} onChange={(e) => setEditTitle(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] text-xs" required />
            <select value={editCol} onChange={(e) => setEditCol(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] text-xs">
              <option value="">-- Không chọn Collection --</option>
              {activeCache.collections.map((c) => <option key={c.guid} value={c.guid}>{c.name}</option>)}
            </select>
            <button type="submit" className="w-full py-2 rounded-xl bg-amber-600 text-white text-xs font-medium">Lưu</button>
          </form>
        </div>
      )}
    </div>
  )
}
