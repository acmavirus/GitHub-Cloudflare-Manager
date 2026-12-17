import React, { useState, useEffect, useMemo } from 'react'
import {
  Tv,
  Upload,
  ListVideo,
  Compass,
  RotateCw,
  Search,
  Eye,
  Heart,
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
import { PeerTubePlaylist, PeerTubeVideo } from '../../types'
import { peertubeApi } from './api'
import { copyToClipboard, openExternalUrl, formatDuration } from '../../lib/utils'
import { localDb, formatSyncedAt } from '../../lib/db'

type PtTab = 'videos' | 'upload' | 'playlists' | 'explore'

interface PtCache {
  videos: PeerTubeVideo[]
  playlists: PeerTubePlaylist[]
  syncedAt?: string
}

export const PeerTubeView: React.FC = () => {
  const { peertubeAccounts, openSettings, addToast, showConfirm } = useAppStore()
  const [selectedId, setSelectedId] = useState(peertubeAccounts[0]?.id || '')
  const [activeTab, setActiveTab] = useState<PtTab>('videos')
  const [cacheMap, setCacheMap] = useState<Record<string, PtCache>>({})
  const [syncing, setSyncing] = useState(false)
  const [search, setSearch] = useState('')

  // Edit
  const [editing, setEditing] = useState<PeerTubeVideo | null>(null)
  const [editTitle, setEditTitle] = useState('')
  const [editDesc, setEditDesc] = useState('')
  const [editPrivacy, setEditPrivacy] = useState(1)

  // Upload
  const [uploadMode, setUploadMode] = useState<'file' | 'url'>('file')
  const [file, setFile] = useState<File | null>(null)
  const [remoteUrl, setRemoteUrl] = useState('')
  const [upTitle, setUpTitle] = useState('')
  const [upDesc, setUpDesc] = useState('')
  const [upPrivacy, setUpPrivacy] = useState(1)
  const [uploading, setUploading] = useState(false)

  // Playlists
  const [plName, setPlName] = useState('')
  const [plDesc, setPlDesc] = useState('')

  // Explore
  const [exploreQuery, setExploreQuery] = useState('')
  const [exploreVideos, setExploreVideos] = useState<PeerTubeVideo[]>([])
  const [loadingExplore, setLoadingExplore] = useState(false)

  useEffect(() => {
    if (!selectedId && peertubeAccounts[0]) setSelectedId(peertubeAccounts[0].id)
    else if (selectedId && !peertubeAccounts.some((a) => a.id === selectedId)) {
      setSelectedId(peertubeAccounts[0]?.id || '')
    }
  }, [peertubeAccounts, selectedId])

  useEffect(() => {
    let active = true
    localDb.getNamespaceCache<any>('peertube').then((entries) => {
      if (!active) return
      const next: Record<string, PtCache> = {}
      for (const [k, rec] of Object.entries(entries)) {
        if (k.startsWith('account:')) next[k.slice(8)] = { ...rec.data, syncedAt: rec.syncedAt }
        else if (k === 'explore') setExploreVideos(Array.isArray(rec.data) ? rec.data : [])
      }
      setCacheMap(next)
    })
    return () => {
      active = false
    }
  }, [peertubeAccounts.length])

  const selectedAccount = peertubeAccounts.find((a) => a.id === selectedId)
  const activeCache = cacheMap[selectedId] || { videos: [], playlists: [] }

  const persist = async (accountId: string, payload: PtCache) => {
    const ts = await localDb.setCache('peertube', `account:${accountId}`, payload)
    setCacheMap((prev) => ({ ...prev, [accountId]: { ...payload, syncedAt: ts } }))
  }

  const syncData = async () => {
    if (!selectedAccount) return
    setSyncing(true)
    try {
      const [videos, playlists] = await Promise.all([
        peertubeApi.getMyVideos(selectedAccount, 50),
        peertubeApi.getMyPlaylists(selectedAccount).catch(() => [] as PeerTubePlaylist[]),
      ])
      await persist(selectedAccount.id, { videos, playlists })
      addToast({ type: 'success', message: `Đã đồng bộ ${videos.length} video PeerTube vào DB local.` })
    } catch (err: any) {
      addToast({ type: 'error', title: 'Lỗi đồng bộ PeerTube', message: err?.message || 'Thất bại' })
    } finally {
      setSyncing(false)
    }
  }

  const filteredVideos = useMemo(() => {
    const q = search.trim().toLowerCase()
    return activeCache.videos.filter((v) => !q || v.title.toLowerCase().includes(q) || v.uuid.includes(q))
  }, [activeCache.videos, search])

  if (peertubeAccounts.length === 0) {
    return (
      <div className="flex-1 h-full flex items-center justify-center p-8 select-none">
        <div className="max-w-md w-full p-6 rounded-2xl glass-card text-center space-y-4">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-orange-500/10 border border-orange-500/20 flex items-center justify-center text-orange-400">
            <Tv size={28} />
          </div>
          <div className="space-y-1.5">
            <h3 className="text-base font-semibold text-[var(--text-primary)]">Chưa kết nối PeerTube</h3>
            <p className="text-xs text-[var(--text-secondary)]">
              Thêm tài khoản PeerTube instance trong Settings → Social Studio → PeerTube.
            </p>
          </div>
          <button onClick={() => openSettings('social')} className="px-4 py-2 rounded-xl bg-orange-600 text-white text-xs font-medium inline-flex items-center gap-2">
            <Settings size={14} /> <span>Mở Settings → Social Studio</span>
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="flex-1 h-full overflow-y-auto p-6 space-y-6 animate-fade-in">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <select value={selectedId} onChange={(e) => setSelectedId(e.target.value)} className="px-3 py-2 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs font-medium outline-none">
            {peertubeAccounts.map((a) => (
              <option key={a.id} value={a.id}>{a.name} ({a.instanceUrl})</option>
            ))}
          </select>
          <button onClick={syncData} disabled={syncing} className="px-3.5 py-2 rounded-xl bg-orange-600 hover:bg-orange-500 text-white text-xs font-medium flex items-center gap-2">
            <RotateCw size={13} className={syncing ? 'animate-spin' : ''} />
            <span>{syncing ? 'Đang đồng bộ...' : 'Cập nhật'}</span>
          </button>
        </div>
        <div className="text-[11px] text-[var(--text-muted)]">
          DB local: <span className="font-mono text-[var(--text-secondary)]">{formatSyncedAt(activeCache.syncedAt)}</span>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-[var(--border-subtle)] pb-3">
        {[
          { id: 'videos', label: 'Video của tôi', icon: Tv, badge: activeCache.videos.length },
          { id: 'upload', label: 'Upload / Import URL', icon: Upload },
          { id: 'playlists', label: 'Playlists', icon: ListVideo, badge: activeCache.playlists.length },
          { id: 'explore', label: 'Tìm trên Instance', icon: Compass },
        ].map((t) => {
          const Icon = t.icon
          const active = activeTab === t.id
          return (
            <button key={t.id} onClick={() => setActiveTab(t.id as PtTab)} className={`px-3.5 py-2 rounded-xl text-xs font-medium flex items-center gap-2 ${active ? 'bg-orange-600 text-white' : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)]'}`}>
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
            <input type="text" placeholder="Tìm video PeerTube..." value={search} onChange={(e) => setSearch(e.target.value)} className="w-full pl-9 pr-3 py-2 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs outline-none" />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {filteredVideos.map((v) => (
              <div key={v.uuid} className="rounded-2xl glass-card overflow-hidden flex flex-col justify-between">
                <div>
                  <div className="relative aspect-video bg-[var(--bg-base)]">
                    {v.thumbnailUrl && <img src={v.thumbnailUrl} alt={v.title} className="w-full h-full object-cover" />}
                    <span className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-black/75 text-white text-[10px] font-mono">{formatDuration(v.duration)}</span>
                  </div>
                  <div className="p-4 space-y-1.5">
                    <h4 className="text-xs font-semibold line-clamp-2">{v.title}</h4>
                    <div className="flex items-center gap-3 text-[11px] text-[var(--text-secondary)]">
                      <span className="inline-flex items-center gap-1"><Eye size={12} /> {v.views.toLocaleString()}</span>
                      <span className="inline-flex items-center gap-1"><Heart size={12} /> {v.likes.toLocaleString()}</span>
                      <span>{v.privacyLabel}</span>
                    </div>
                  </div>
                </div>
                <div className="px-4 py-2.5 border-t border-[var(--border-subtle)] flex justify-between">
                  <div className="flex gap-1">
                    <button onClick={() => openExternalUrl(v.url)} className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)]"><ExternalLink size={13} /></button>
                    <button onClick={async () => { await copyToClipboard(v.url); addToast({ type: 'success', message: 'Đã copy URL' }) }} className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)]"><Copy size={13} /></button>
                    <button onClick={async () => { await copyToClipboard(`<iframe src="${v.embedUrl}" width="560" height="315" frameborder="0" allowfullscreen></iframe>`); addToast({ type: 'success', message: 'Đã copy mã nhúng' }) }} className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)]"><Code2 size={13} /></button>
                  </div>
                  <div className="flex gap-1">
                    <button onClick={() => { setEditing(v); setEditTitle(v.title); setEditDesc(v.description || ''); setEditPrivacy(v.privacyId) }} className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)]"><Edit2 size={13} /></button>
                    <button
                      onClick={() =>
                        showConfirm({
                          title: `Xóa video "${v.title}"?`,
                          message: 'Video sẽ bị xóa khỏi server PeerTube.',
                          confirmText: 'Xóa',
                          isDestructive: true,
                          onConfirm: async () => {
                            if (!selectedAccount) return
                            await peertubeApi.deleteVideo(selectedAccount, v.id)
                            await persist(selectedAccount.id, { ...activeCache, videos: activeCache.videos.filter((x) => x.id !== v.id) })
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
                await peertubeApi.uploadLocalFile(selectedAccount, file!, { name: upTitle.trim(), description: upDesc, privacy: upPrivacy })
              } else {
                await peertubeApi.importFromUrl(selectedAccount, { targetUrl: remoteUrl.trim(), name: upTitle.trim(), description: upDesc, privacy: upPrivacy })
              }
              addToast({ type: 'success', message: 'Đã gửi video lên PeerTube! Nhấn Cập nhật sau vài giây.' })
              setFile(null); setRemoteUrl(''); setUpTitle(''); setUpDesc(''); setActiveTab('videos')
            } catch (err: any) {
              addToast({ type: 'error', title: 'Lỗi', message: err?.message || 'Thất bại' })
            } finally {
              setUploading(false)
            }
          }}
          className="max-w-2xl p-6 rounded-2xl glass-card space-y-4"
        >
          <div className="flex gap-2">
            <button type="button" onClick={() => setUploadMode('file')} className={`px-3 py-1.5 rounded-lg text-xs font-medium ${uploadMode === 'file' ? 'bg-orange-600 text-white' : 'bg-[var(--bg-elevated)]'}`}>Upload File</button>
            <button type="button" onClick={() => setUploadMode('url')} className={`px-3 py-1.5 rounded-lg text-xs font-medium ${uploadMode === 'url' ? 'bg-orange-600 text-white' : 'bg-[var(--bg-elevated)]'}`}>Import từ URL</button>
          </div>
          {uploadMode === 'file' ? (
            <input type="file" accept="video/*" onChange={(e) => { const f = e.target.files?.[0] || null; setFile(f); if (f && !upTitle.trim()) setUpTitle(f.name.replace(/\.[^.]+$/, '')) }} className="w-full text-xs" required />
          ) : (
            <input type="url" placeholder="https://..." value={remoteUrl} onChange={(e) => setRemoteUrl(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] text-xs font-mono" required />
          )}
          <input type="text" placeholder="Tiêu đề" value={upTitle} onChange={(e) => setUpTitle(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] text-xs" required />
          <textarea rows={3} placeholder="Mô tả" value={upDesc} onChange={(e) => setUpDesc(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] text-xs" />
          <select value={upPrivacy} onChange={(e) => setUpPrivacy(Number(e.target.value))} className="w-full px-3 py-2 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] text-xs">
            <option value={1}>Public</option>
            <option value={2}>Unlisted</option>
            <option value={3}>Private</option>
          </select>
          <button type="submit" disabled={uploading} className="w-full py-2.5 rounded-xl bg-orange-600 text-white text-xs font-medium flex items-center justify-center gap-2">
            {uploading ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
            <span>{uploading ? 'Đang gửi...' : 'Đăng lên PeerTube'}</span>
          </button>
        </form>
      )}

      {activeTab === 'playlists' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form
            onSubmit={async (e) => {
              e.preventDefault()
              if (!selectedAccount || !plName.trim()) return
              const created = await peertubeApi.createPlaylist(selectedAccount, { displayName: plName.trim(), description: plDesc, privacy: 1 })
              await persist(selectedAccount.id, { ...activeCache, playlists: [created, ...activeCache.playlists] })
              setPlName(''); setPlDesc('')
            }}
            className="p-5 rounded-2xl glass-card space-y-3 h-fit"
          >
            <h3 className="text-xs font-semibold flex items-center gap-2"><Plus size={14} className="text-orange-400" /> Tạo Playlist</h3>
            <input type="text" placeholder="Tên playlist" value={plName} onChange={(e) => setPlName(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] text-xs" required />
            <textarea rows={2} placeholder="Mô tả" value={plDesc} onChange={(e) => setPlDesc(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] text-xs" />
            <button type="submit" className="w-full py-2 rounded-xl bg-orange-600 text-white text-xs font-medium">Tạo Playlist</button>
          </form>
          <div className="lg:col-span-2 space-y-2.5">
            {activeCache.playlists.map((pl) => (
              <div key={pl.id} className="p-4 rounded-2xl glass-card flex justify-between items-center">
                <div>
                  <h4 className="text-xs font-semibold">{pl.displayName}</h4>
                  <p className="text-[11px] text-[var(--text-muted)]">{pl.videosLength} videos</p>
                </div>
                <button
                  onClick={async () => {
                    if (!selectedAccount) return
                    await peertubeApi.deletePlaylist(selectedAccount, pl.id)
                    await persist(selectedAccount.id, { ...activeCache, playlists: activeCache.playlists.filter((x) => x.id !== pl.id) })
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

      {activeTab === 'explore' && (
        <div className="space-y-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault()
              if (!selectedAccount) return
              setLoadingExplore(true)
              try {
                const list = await peertubeApi.searchPublicVideos(selectedAccount.instanceUrl, exploreQuery)
                setExploreVideos(list)
                await localDb.setCache('peertube', 'explore', list)
              } finally {
                setLoadingExplore(false)
              }
            }}
            className="flex gap-2"
          >
            <input type="text" placeholder="Tìm video trên instance..." value={exploreQuery} onChange={(e) => setExploreQuery(e.target.value)} className="flex-1 px-3 py-2 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs outline-none" />
            <button type="submit" disabled={loadingExplore} className="px-4 py-2 rounded-xl bg-orange-600 text-white text-xs font-medium">
              {loadingExplore ? 'Đang tìm...' : 'Tìm'}
            </button>
          </form>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {exploreVideos.map((v) => (
              <div key={v.uuid} className="rounded-2xl glass-card overflow-hidden">
                <div className="aspect-video bg-[var(--bg-base)]">
                  {v.thumbnailUrl && <img src={v.thumbnailUrl} alt={v.title} className="w-full h-full object-cover" />}
                </div>
                <div className="p-3.5 flex justify-between items-center gap-2">
                  <span className="text-xs font-medium truncate">{v.title}</span>
                  <button onClick={() => openExternalUrl(v.url)} className="text-xs text-orange-400 shrink-0">Xem</button>
                </div>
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
              await peertubeApi.updateVideo(selectedAccount, editing.id, { name: editTitle, description: editDesc, privacy: editPrivacy })
              await persist(selectedAccount.id, {
                ...activeCache,
                videos: activeCache.videos.map((x) => (x.id === editing.id ? { ...x, title: editTitle, description: editDesc, privacyId: editPrivacy } : x)),
              })
              setEditing(null)
              addToast({ type: 'success', message: 'Đã cập nhật video PeerTube' })
            }}
            className="w-full max-w-md p-6 rounded-2xl glass-card bg-[var(--bg-card)] space-y-3"
          >
            <div className="flex justify-between items-center">
              <h3 className="text-sm font-semibold">Sửa video PeerTube</h3>
              <button type="button" onClick={() => setEditing(null)}><X size={16} /></button>
            </div>
            <input type="text" value={editTitle} onChange={(e) => setEditTitle(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] text-xs" required />
            <textarea rows={3} value={editDesc} onChange={(e) => setEditDesc(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] text-xs" />
            <select value={editPrivacy} onChange={(e) => setEditPrivacy(Number(e.target.value))} className="w-full px-3 py-2 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] text-xs">
              <option value={1}>Public</option>
              <option value={2}>Unlisted</option>
              <option value={3}>Private</option>
            </select>
            <button type="submit" className="w-full py-2 rounded-xl bg-orange-600 text-white text-xs font-medium">Lưu</button>
          </form>
        </div>
      )}
    </div>
  )
}
