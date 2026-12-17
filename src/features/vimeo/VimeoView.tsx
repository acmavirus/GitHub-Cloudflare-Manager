import React, { useState, useEffect, useMemo } from 'react'
import {
  Film,
  Upload,
  ListVideo,
  Compass,
  RotateCw,
  Search,
  Eye,
  Heart,
  Users,
  ExternalLink,
  Copy,
  Code2,
  Edit2,
  Trash2,
  Plus,
  Loader2,
  Settings,
  Lock,
  Globe,
  X,
  FolderPlus,
} from 'lucide-react'
import { useAppStore } from '../../lib/useAppStore'
import { VimeoAlbum, VimeoVideo } from '../../types'
import { vimeoApi, VimeoProfileInfo } from './api'
import { copyToClipboard, openExternalUrl, formatDuration } from '../../lib/utils'
import { localDb, formatSyncedAt } from '../../lib/db'

type VimeoTab = 'videos' | 'upload' | 'albums' | 'explore'

interface VimeoAccountCache {
  profile: VimeoProfileInfo | null
  videos: VimeoVideo[]
  albums: VimeoAlbum[]
  syncedAt?: string
}

export const VimeoView: React.FC = () => {
  const { vimeoAccounts, openSettings, addToast, showConfirm } = useAppStore()
  const [selectedId, setSelectedId] = useState(vimeoAccounts[0]?.id || '')
  const [activeTab, setActiveTab] = useState<VimeoTab>('videos')
  const [cacheMap, setCacheMap] = useState<Record<string, VimeoAccountCache>>({})
  const [syncing, setSyncing] = useState(false)
  const [search, setSearch] = useState('')

  // Edit
  const [editing, setEditing] = useState<VimeoVideo | null>(null)
  const [editTitle, setEditTitle] = useState('')
  const [editDesc, setEditDesc] = useState('')
  const [editPrivacy, setEditPrivacy] = useState('anybody')
  const [savingEdit, setSavingEdit] = useState(false)

  // Upload
  const [uploadMode, setUploadMode] = useState<'file' | 'url'>('file')
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [remoteUrl, setRemoteUrl] = useState('')
  const [upTitle, setUpTitle] = useState('')
  const [upDesc, setUpDesc] = useState('')
  const [upPrivacy, setUpPrivacy] = useState('anybody')
  const [uploading, setUploading] = useState(false)

  // Albums
  const [newAlbumName, setNewAlbumName] = useState('')
  const [newAlbumDesc, setNewAlbumDesc] = useState('')
  const [activeAlbum, setActiveAlbum] = useState<VimeoAlbum | null>(null)
  const [albumVideos, setAlbumVideos] = useState<VimeoVideo[]>([])
  const [addToAlbumVideo, setAddToAlbumVideo] = useState<VimeoVideo | null>(null)

  // Explore
  const [exploreQuery, setExploreQuery] = useState('')
  const [exploreSort, setExploreSort] = useState<'relevant' | 'date' | 'plays' | 'likes'>('relevant')
  const [exploreVideos, setExploreVideos] = useState<VimeoVideo[]>([])
  const [loadingExplore, setLoadingExplore] = useState(false)

  useEffect(() => {
    if (!selectedId && vimeoAccounts[0]) setSelectedId(vimeoAccounts[0].id)
    else if (selectedId && !vimeoAccounts.some((a) => a.id === selectedId)) {
      setSelectedId(vimeoAccounts[0]?.id || '')
    }
  }, [vimeoAccounts, selectedId])

  useEffect(() => {
    let active = true
    localDb.getNamespaceCache<any>('vimeo').then((entries) => {
      if (!active) return
      const next: Record<string, VimeoAccountCache> = {}
      for (const [k, rec] of Object.entries(entries)) {
        if (k.startsWith('account:')) next[k.slice(8)] = { ...rec.data, syncedAt: rec.syncedAt }
        else if (k === 'explore') setExploreVideos(Array.isArray(rec.data) ? rec.data : [])
      }
      setCacheMap(next)
    })
    return () => {
      active = false
    }
  }, [vimeoAccounts.length])

  const selectedAccount = vimeoAccounts.find((a) => a.id === selectedId)
  const activeCache = cacheMap[selectedId] || { profile: null, videos: [], albums: [] }

  const persist = async (accountId: string, payload: VimeoAccountCache) => {
    const ts = await localDb.setCache('vimeo', `account:${accountId}`, payload)
    setCacheMap((prev) => ({ ...prev, [accountId]: { ...payload, syncedAt: ts } }))
  }

  const syncData = async () => {
    if (!selectedAccount) return
    setSyncing(true)
    try {
      const [profile, videos, albums] = await Promise.all([
        vimeoApi.getProfile(selectedAccount.accessToken),
        vimeoApi.getMyVideos(selectedAccount.accessToken, 50),
        vimeoApi.getAlbums(selectedAccount.accessToken).catch(() => [] as VimeoAlbum[]),
      ])
      await persist(selectedAccount.id, { profile, videos, albums })
      addToast({
        type: 'success',
        title: 'Đã đồng bộ Vimeo',
        message: `Đã lưu ${videos.length} video và ${albums.length} Showcases vào DB local.`,
      })
    } catch (err: any) {
      addToast({ type: 'error', title: 'Lỗi đồng bộ Vimeo', message: err?.message || 'Thất bại' })
    } finally {
      setSyncing(false)
    }
  }

  const filteredVideos = useMemo(() => {
    const q = search.trim().toLowerCase()
    return activeCache.videos.filter(
      (v) => !q || v.title.toLowerCase().includes(q) || v.id.toLowerCase().includes(q)
    )
  }, [activeCache.videos, search])

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedAccount || !editing || !editTitle.trim()) return
    setSavingEdit(true)
    try {
      const updated = await vimeoApi.updateVideo(selectedAccount.accessToken, editing.id, {
        name: editTitle.trim(),
        description: editDesc,
        privacyView: editPrivacy,
      })
      await persist(selectedAccount.id, {
        ...activeCache,
        videos: activeCache.videos.map((v) => (v.id === updated.id ? updated : v)),
      })
      setEditing(null)
      addToast({ type: 'success', message: 'Đã cập nhật video Vimeo' })
    } catch (err: any) {
      addToast({ type: 'error', title: 'Lỗi cập nhật', message: err?.message || 'Thất bại' })
    } finally {
      setSavingEdit(false)
    }
  }

  const handleDelete = (v: VimeoVideo) => {
    if (!selectedAccount) return
    showConfirm({
      title: `Xóa video "${v.title}"?`,
      message: 'Video sẽ bị xóa vĩnh viễn trên Vimeo.',
      confirmText: 'Xóa',
      isDestructive: true,
      onConfirm: async () => {
        try {
          await vimeoApi.deleteVideo(selectedAccount.accessToken, v.id)
          await persist(selectedAccount.id, {
            ...activeCache,
            videos: activeCache.videos.filter((x) => x.id !== v.id),
          })
          addToast({ type: 'info', message: 'Đã xóa video Vimeo' })
        } catch (err: any) {
          addToast({ type: 'error', title: 'Lỗi xóa', message: err?.message || 'Thất bại' })
        }
      },
    })
  }

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedAccount || !upTitle.trim()) return
    setUploading(true)
    try {
      const created =
        uploadMode === 'file'
          ? await vimeoApi.uploadLocalFile(selectedAccount.accessToken, selectedFile!, {
              name: upTitle.trim(),
              description: upDesc,
              privacyView: upPrivacy,
            })
          : await vimeoApi.pullVideoFromUrl(selectedAccount.accessToken, {
              link: remoteUrl.trim(),
              name: upTitle.trim(),
              description: upDesc,
              privacyView: upPrivacy,
            })
      await persist(selectedAccount.id, {
        ...activeCache,
        videos: [created, ...activeCache.videos],
      })
      setSelectedFile(null)
      setRemoteUrl('')
      setUpTitle('')
      setUpDesc('')
      setActiveTab('videos')
      addToast({ type: 'success', message: `Đã đăng "${created.title}" lên Vimeo` })
    } catch (err: any) {
      addToast({ type: 'error', title: 'Lỗi đăng Vimeo', message: err?.message || 'Thất bại' })
    } finally {
      setUploading(false)
    }
  }

  const handleCreateAlbum = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedAccount || !newAlbumName.trim()) return
    try {
      const created = await vimeoApi.createAlbum(selectedAccount.accessToken, {
        name: newAlbumName.trim(),
        description: newAlbumDesc.trim(),
      })
      await persist(selectedAccount.id, {
        ...activeCache,
        albums: [created, ...activeCache.albums],
      })
      setNewAlbumName('')
      setNewAlbumDesc('')
      addToast({ type: 'success', message: `Đã tạo Showcase "${created.name}"` })
    } catch (err: any) {
      addToast({ type: 'error', title: 'Lỗi tạo Showcase', message: err?.message || 'Thất bại' })
    }
  }

  const handleExplore = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedAccount) return
    setLoadingExplore(true)
    try {
      const list = await vimeoApi.searchPublicVideos(selectedAccount.accessToken, exploreQuery, exploreSort)
      setExploreVideos(list)
      await localDb.setCache('vimeo', 'explore', list)
    } catch (err: any) {
      addToast({ type: 'error', title: 'Lỗi tìm kiếm Vimeo', message: err?.message || 'Thất bại' })
    } finally {
      setLoadingExplore(false)
    }
  }

  if (vimeoAccounts.length === 0) {
    return (
      <div className="flex-1 h-full flex items-center justify-center p-8 select-none">
        <div className="max-w-md w-full p-6 rounded-2xl glass-card text-center space-y-4">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-cyan-500/10 border border-cyan-500/20 flex items-center justify-center text-cyan-400">
            <Film size={28} />
          </div>
          <div className="space-y-1.5">
            <h3 className="text-base font-semibold text-[var(--text-primary)]">Chưa kết nối Vimeo</h3>
            <p className="text-xs text-[var(--text-secondary)]">
              Thêm Vimeo Personal Access Token trong Settings → Social Studio → Vimeo để quản lý video, upload TUS/URL và Showcases.
            </p>
          </div>
          <button
            onClick={() => openSettings('social')}
            className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-medium inline-flex items-center gap-2"
          >
            <Settings size={14} />
            <span>Mở Settings → Social Studio</span>
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="flex-1 h-full overflow-y-auto p-6 space-y-6 animate-fade-in">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={selectedId}
            onChange={(e) => setSelectedId(e.target.value)}
            className="px-3 py-2 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-primary)] outline-none"
          >
            {vimeoAccounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} ({a.userName || a.accountType || 'Vimeo'})
              </option>
            ))}
          </select>
          <button
            onClick={syncData}
            disabled={syncing}
            className="px-3.5 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white text-xs font-medium flex items-center gap-2"
          >
            <RotateCw size={13} className={syncing ? 'animate-spin' : ''} />
            <span>{syncing ? 'Đang đồng bộ...' : 'Cập nhật'}</span>
          </button>
          <button
            onClick={() => openSettings('social')}
            className="px-3 py-2 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)] flex items-center gap-1.5"
          >
            <Settings size={13} />
            <span>Token Vimeo</span>
          </button>
        </div>
        <div className="text-[11px] text-[var(--text-muted)]">
          DB local: <span className="font-mono text-[var(--text-secondary)]">{formatSyncedAt(activeCache.syncedAt)}</span>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl glass-card space-y-1">
          <div className="text-[11px] text-[var(--text-muted)] flex justify-between">
            <span>Followers</span><Users size={14} className="text-cyan-400" />
          </div>
          <div className="text-xl font-bold text-[var(--text-primary)]">
            {(activeCache.profile?.followers || 0).toLocaleString()}
          </div>
          <div className="text-[11px] text-[var(--text-secondary)]">{activeCache.profile?.accountType || 'Vimeo'}</div>
        </div>
        <div className="p-4 rounded-2xl glass-card space-y-1">
          <div className="text-[11px] text-[var(--text-muted)] flex justify-between">
            <span>Videos</span><Film size={14} className="text-indigo-400" />
          </div>
          <div className="text-xl font-bold text-[var(--text-primary)]">{activeCache.videos.length}</div>
          <div className="text-[11px] text-[var(--text-secondary)]">Tổng kênh: {activeCache.profile?.videosTotal || activeCache.videos.length}</div>
        </div>
        <div className="p-4 rounded-2xl glass-card space-y-1">
          <div className="text-[11px] text-[var(--text-muted)] flex justify-between">
            <span>Tổng Plays</span><Eye size={14} className="text-emerald-400" />
          </div>
          <div className="text-xl font-bold text-[var(--text-primary)]">
            {activeCache.videos.reduce((s, v) => s + v.plays, 0).toLocaleString()}
          </div>
          <div className="text-[11px] text-[var(--text-secondary)]">Video đã đồng bộ</div>
        </div>
        <div className="p-4 rounded-2xl glass-card space-y-1">
          <div className="text-[11px] text-[var(--text-muted)] flex justify-between">
            <span>Showcases</span><ListVideo size={14} className="text-sky-400" />
          </div>
          <div className="text-xl font-bold text-[var(--text-primary)]">{activeCache.albums.length}</div>
          <div className="text-[11px] text-[var(--text-secondary)]">Albums / Playlists</div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-[var(--border-subtle)] pb-3">
        {[
          { id: 'videos', label: 'Video của tôi', icon: Film, badge: activeCache.videos.length },
          { id: 'upload', label: 'Upload / Import URL', icon: Upload },
          { id: 'albums', label: 'Showcases', icon: ListVideo, badge: activeCache.albums.length },
          { id: 'explore', label: 'Khám phá Vimeo', icon: Compass },
        ].map((t) => {
          const Icon = t.icon
          const active = activeTab === t.id
          return (
            <button
              key={t.id}
              onClick={() => setActiveTab(t.id as VimeoTab)}
              className={`px-3.5 py-2 rounded-xl text-xs font-medium flex items-center gap-2 ${
                active ? 'bg-cyan-600 text-white' : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
              }`}
            >
              <Icon size={14} />
              <span>{t.label}</span>
              {t.badge !== undefined && <span className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-black/20">{t.badge}</span>}
            </button>
          )
        })}
      </div>

      {activeTab === 'videos' && (
        <div className="space-y-4">
          <div className="relative max-w-md">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              type="text"
              placeholder="Tìm video Vimeo..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] outline-none"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {filteredVideos.map((v) => (
              <div key={v.id} className="rounded-2xl glass-card overflow-hidden flex flex-col justify-between">
                <div>
                  <div className="relative aspect-video bg-[var(--bg-base)]">
                    {v.thumbnailUrl && <img src={v.thumbnailUrl} alt={v.title} className="w-full h-full object-cover" />}
                    <span className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-black/75 text-white text-[10px] font-mono">
                      {formatDuration(v.duration)}
                    </span>
                    <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full text-[10px] bg-black/75 text-white inline-flex items-center gap-1">
                      {v.privacyView === 'anybody' ? <Globe size={10} /> : <Lock size={10} />}
                      {v.privacyView}
                    </span>
                  </div>
                  <div className="p-4 space-y-1.5">
                    <h4 className="text-xs font-semibold text-[var(--text-primary)] line-clamp-2">{v.title}</h4>
                    <div className="flex items-center gap-3 text-[11px] text-[var(--text-secondary)]">
                      <span className="inline-flex items-center gap-1"><Eye size={12} /> {v.plays.toLocaleString()}</span>
                      <span className="inline-flex items-center gap-1"><Heart size={12} /> {v.likes.toLocaleString()}</span>
                      <span className="font-mono text-[var(--text-muted)]">{v.id}</span>
                    </div>
                  </div>
                </div>
                <div className="px-4 py-2.5 border-t border-[var(--border-subtle)] flex items-center justify-between">
                  <div className="flex items-center gap-1">
                    <button onClick={() => openExternalUrl(v.url)} className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] text-[var(--text-secondary)]"><ExternalLink size={13} /></button>
                    <button onClick={async () => { await copyToClipboard(v.url); addToast({ type: 'success', message: 'Đã copy URL Vimeo' }) }} className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] text-[var(--text-secondary)]"><Copy size={13} /></button>
                    <button onClick={async () => { await copyToClipboard(`<iframe src="${v.embedUrl}" width="640" height="360" frameborder="0" allowfullscreen></iframe>`); addToast({ type: 'success', message: 'Đã copy mã nhúng Vimeo' }) }} className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] text-[var(--text-secondary)]"><Code2 size={13} /></button>
                    <button onClick={() => setAddToAlbumVideo(v)} className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] text-[var(--text-secondary)]"><FolderPlus size={13} /></button>
                  </div>
                  <div className="flex items-center gap-1">
                    <button onClick={() => { setEditing(v); setEditTitle(v.title); setEditDesc(v.description || ''); setEditPrivacy(v.privacyView) }} className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] text-[var(--text-secondary)]"><Edit2 size={13} /></button>
                    <button onClick={() => handleDelete(v)} className="p-1.5 rounded-lg hover:bg-rose-500/10 text-[var(--text-muted)] hover:text-rose-400"><Trash2 size={13} /></button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {activeTab === 'upload' && (
        <form onSubmit={handleUpload} className="max-w-2xl p-6 rounded-2xl glass-card space-y-4">
          <div className="flex gap-2">
            <button type="button" onClick={() => setUploadMode('file')} className={`px-3 py-1.5 rounded-lg text-xs font-medium ${uploadMode === 'file' ? 'bg-cyan-600 text-white' : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)]'}`}>
              Upload File (TUS)
            </button>
            <button type="button" onClick={() => setUploadMode('url')} className={`px-3 py-1.5 rounded-lg text-xs font-medium ${uploadMode === 'url' ? 'bg-cyan-600 text-white' : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)]'}`}>
              Import từ URL (Pull)
            </button>
          </div>
          {uploadMode === 'file' ? (
            <input
              type="file"
              accept="video/*"
              onChange={(e) => {
                const f = e.target.files?.[0] || null
                setSelectedFile(f)
                if (f && !upTitle.trim()) setUpTitle(f.name.replace(/\.[^.]+$/, ''))
              }}
              className="w-full text-xs text-[var(--text-secondary)]"
              required
            />
          ) : (
            <input
              type="url"
              placeholder="https://example.com/video.mp4"
              value={remoteUrl}
              onChange={(e) => setRemoteUrl(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] text-xs font-mono text-[var(--text-primary)] outline-none"
              required
            />
          )}
          <input type="text" placeholder="Tiêu đề video" value={upTitle} onChange={(e) => setUpTitle(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] outline-none" required />
          <textarea rows={3} placeholder="Mô tả" value={upDesc} onChange={(e) => setUpDesc(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] outline-none" />
          <select value={upPrivacy} onChange={(e) => setUpPrivacy(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] outline-none">
            <option value="anybody">Public (Anybody)</option>
            <option value="unlisted">Unlisted</option>
            <option value="nobody">Private (Only me)</option>
          </select>
          <button type="submit" disabled={uploading} className="w-full py-2.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-medium flex items-center justify-center gap-2">
            {uploading ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
            <span>{uploading ? 'Đang tải lên Vimeo...' : 'Đăng lên Vimeo'}</span>
          </button>
        </form>
      )}

      {activeTab === 'albums' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form onSubmit={handleCreateAlbum} className="p-5 rounded-2xl glass-card space-y-3 h-fit">
            <h3 className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-2"><Plus size={14} className="text-cyan-400" /> Tạo Showcase</h3>
            <input type="text" placeholder="Tên Showcase..." value={newAlbumName} onChange={(e) => setNewAlbumName(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] outline-none" required />
            <textarea rows={2} placeholder="Mô tả..." value={newAlbumDesc} onChange={(e) => setNewAlbumDesc(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] outline-none" />
            <button type="submit" className="w-full py-2 rounded-xl bg-cyan-600 text-white text-xs font-medium">Tạo Showcase</button>
          </form>
          <div className="lg:col-span-2 space-y-3">
            {activeCache.albums.map((al) => (
              <div
                key={al.id}
                onClick={async () => {
                  setActiveAlbum(al)
                  if (selectedAccount) setAlbumVideos(await vimeoApi.getAlbumVideos(selectedAccount.accessToken, al.id).catch(() => []))
                }}
                className="p-4 rounded-2xl glass-card cursor-pointer flex items-center justify-between"
              >
                <div>
                  <h4 className="text-xs font-semibold text-[var(--text-primary)]">{al.name}</h4>
                  <p className="text-[11px] text-[var(--text-muted)]">{al.videosTotal} videos • {al.id}</p>
                </div>
                <button
                  onClick={(e) => {
                    e.stopPropagation()
                    if (selectedAccount) {
                      vimeoApi.deleteAlbum(selectedAccount.accessToken, al.id).then(() =>
                        persist(selectedAccount.id, { ...activeCache, albums: activeCache.albums.filter((x) => x.id !== al.id) })
                      )
                    }
                  }}
                  className="p-1.5 rounded-lg hover:bg-rose-500/10 text-[var(--text-muted)] hover:text-rose-400"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            ))}
            {activeAlbum && (
              <div className="p-4 rounded-2xl glass-card space-y-2">
                <h4 className="text-xs font-semibold text-[var(--text-primary)]">Video trong "{activeAlbum.name}"</h4>
                {albumVideos.map((v) => (
                  <div key={v.id} className="p-2 rounded-lg bg-[var(--bg-base)] flex justify-between text-xs">
                    <span className="truncate">{v.title}</span>
                    <button onClick={() => openExternalUrl(v.url)} className="text-cyan-400">Mở</button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'explore' && (
        <div className="space-y-4">
          <form onSubmit={handleExplore} className="flex flex-wrap gap-2">
            <input type="text" placeholder="Tìm video trên Vimeo..." value={exploreQuery} onChange={(e) => setExploreQuery(e.target.value)} className="flex-1 min-w-[200px] px-3 py-2 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] outline-none" />
            <select value={exploreSort} onChange={(e) => setExploreSort(e.target.value as any)} className="px-3 py-2 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]">
              <option value="relevant">Liên quan</option>
              <option value="plays">Nhiều lượt xem</option>
              <option value="likes">Nhiều lượt thích</option>
              <option value="date">Mới nhất</option>
            </select>
            <button type="submit" disabled={loadingExplore} className="px-4 py-2 rounded-xl bg-cyan-600 text-white text-xs font-medium">
              {loadingExplore ? 'Đang tìm...' : 'Tìm kiếm'}
            </button>
          </form>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {exploreVideos.map((v) => (
              <div key={v.id} className="rounded-2xl glass-card overflow-hidden">
                <div className="relative aspect-video bg-[var(--bg-base)]">
                  {v.thumbnailUrl && <img src={v.thumbnailUrl} alt={v.title} className="w-full h-full object-cover" />}
                </div>
                <div className="p-3.5 flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-[var(--text-primary)] truncate">{v.title}</span>
                  <button onClick={() => openExternalUrl(v.url)} className="text-xs text-cyan-400 shrink-0">Xem</button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {editing && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form onSubmit={handleSaveEdit} className="w-full max-w-md p-6 rounded-2xl glass-card bg-[var(--bg-card)] space-y-3">
            <div className="flex justify-between items-center">
              <h3 className="text-sm font-semibold">Sửa video Vimeo</h3>
              <button type="button" onClick={() => setEditing(null)}><X size={16} /></button>
            </div>
            <input type="text" value={editTitle} onChange={(e) => setEditTitle(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] text-xs" required />
            <textarea rows={3} value={editDesc} onChange={(e) => setEditDesc(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] text-xs" />
            <select value={editPrivacy} onChange={(e) => setEditPrivacy(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] text-xs">
              <option value="anybody">Public</option>
              <option value="unlisted">Unlisted</option>
              <option value="nobody">Private</option>
            </select>
            <button type="submit" disabled={savingEdit} className="w-full py-2 rounded-xl bg-cyan-600 text-white text-xs font-medium">
              {savingEdit ? 'Đang lưu...' : 'Lưu'}
            </button>
          </form>
        </div>
      )}

      {addToAlbumVideo && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="w-full max-w-md p-5 rounded-2xl glass-card bg-[var(--bg-card)] space-y-3">
            <div className="flex justify-between items-center">
              <h3 className="text-sm font-semibold">Thêm vào Showcase</h3>
              <button onClick={() => setAddToAlbumVideo(null)}><X size={16} /></button>
            </div>
            {activeCache.albums.map((al) => (
              <button
                key={al.id}
                onClick={async () => {
                  if (!selectedAccount) return
                  await vimeoApi.addVideoToAlbum(selectedAccount.accessToken, al.id, addToAlbumVideo.id)
                  setAddToAlbumVideo(null)
                  addToast({ type: 'success', message: `Đã thêm vào "${al.name}"` })
                }}
                className="w-full p-2.5 rounded-xl bg-[var(--bg-base)] hover:bg-[var(--bg-elevated)] text-left text-xs flex justify-between"
              >
                <span>{al.name}</span>
                <span className="text-cyan-400">+ Thêm</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
