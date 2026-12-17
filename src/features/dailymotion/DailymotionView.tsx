import React, { useState, useEffect, useMemo, useCallback } from 'react'
import {
  Video,
  Upload,
  ListVideo,
  Compass,
  RotateCw,
  Search,
  Eye,
  Heart,
  Clock,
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
  Check,
  FolderPlus,
} from 'lucide-react'
import { useAppStore } from '../../lib/useAppStore'
import {
  DailymotionPlaylist,
  DailymotionProfile,
  DailymotionVideo,
} from '../../types'
import { DAILYMOTION_CHANNELS, dailymotionApi } from './api'
import { copyToClipboard, openExternalUrl } from '../../lib/utils'
import { localDb, formatSyncedAt } from '../../lib/db'

type DmTab = 'videos' | 'upload' | 'playlists' | 'explore'
type VideoFilter = 'all' | 'public' | 'private'

interface DailymotionAccountCache {
  profile: DailymotionProfile | null
  videos: DailymotionVideo[]
  playlists: DailymotionPlaylist[]
  syncedAt?: string
}

function formatVideoDuration(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '0:00'
  const h = Math.floor(sec / 3600)
  const m = Math.floor((sec % 3600) / 60)
  const s = Math.floor(sec % 60)
  if (h > 0) return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`
  return `${m}:${s.toString().padStart(2, '0')}`
}

export const DailymotionView: React.FC = () => {
  const {
    dailymotionAccounts,
    updateDailymotionAccount,
    openSettings,
    addToast,
    showConfirm,
  } = useAppStore()

  const [selectedAccountId, setSelectedAccountId] = useState<string>(dailymotionAccounts[0]?.id || '')
  const [activeTab, setActiveTab] = useState<DmTab>('videos')
  const [cacheMap, setCacheMap] = useState<Record<string, DailymotionAccountCache>>({})
  const [syncing, setSyncing] = useState(false)

  // Video list filters
  const [videoSearch, setVideoSearch] = useState('')
  const [videoFilter, setVideoFilter] = useState<VideoFilter>('all')

  // Edit Video Modal
  const [editingVideo, setEditingVideo] = useState<DailymotionVideo | null>(null)
  const [editTitle, setEditTitle] = useState('')
  const [editDesc, setEditDesc] = useState('')
  const [editChannel, setEditChannel] = useState('tech')
  const [editTags, setEditTags] = useState('')
  const [editPrivate, setEditPrivate] = useState(false)
  const [savingEdit, setSavingEdit] = useState(false)

  // Upload Video state
  const [uploadMode, setUploadMode] = useState<'file' | 'url'>('file')
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [remoteVideoUrl, setRemoteVideoUrl] = useState('')
  const [upTitle, setUpTitle] = useState('')
  const [upDesc, setUpDesc] = useState('')
  const [upChannel, setUpChannel] = useState('tech')
  const [upTags, setUpTags] = useState('')
  const [upPrivate, setUpPrivate] = useState(false)
  const [upKids, setUpKids] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [uploadStage, setUploadStage] = useState<string>('')

  // Playlists state
  const [newPlName, setNewPlName] = useState('')
  const [newPlDesc, setNewPlDesc] = useState('')
  const [newPlPrivate, setNewPlPrivate] = useState(false)
  const [creatingPl, setCreatingPl] = useState(false)
  const [activePlaylist, setActivePlaylist] = useState<DailymotionPlaylist | null>(null)
  const [playlistVideos, setPlaylistVideos] = useState<DailymotionVideo[]>([])
  const [loadingPlVideos, setLoadingPlVideos] = useState(false)

  // Add video to playlist modal
  const [addToPlVideo, setAddToPlVideo] = useState<DailymotionVideo | null>(null)

  // Public Explore state
  const [exploreQuery, setExploreQuery] = useState('')
  const [exploreSort, setExploreSort] = useState<'trending' | 'recent' | 'visited' | 'relevance'>('trending')
  const [exploreVideos, setExploreVideos] = useState<DailymotionVideo[]>([])
  const [loadingExplore, setLoadingExplore] = useState(false)
  const [exploreSyncedAt, setExploreSyncedAt] = useState<string | null>(null)

  useEffect(() => {
    if (!selectedAccountId && dailymotionAccounts.length > 0) {
      setSelectedAccountId(dailymotionAccounts[0].id)
    } else if (selectedAccountId && !dailymotionAccounts.some((a) => a.id === selectedAccountId)) {
      setSelectedAccountId(dailymotionAccounts[0]?.id || '')
    }
  }, [dailymotionAccounts, selectedAccountId])

  // Load cached Dailymotion data from SQLite DB
  useEffect(() => {
    let active = true
    localDb.getNamespaceCache<any>('dailymotion').then((entries) => {
      if (!active) return
      const nextMap: Record<string, DailymotionAccountCache> = {}
      for (const [key, rec] of Object.entries(entries)) {
        if (key.startsWith('account:')) {
          nextMap[key.slice(8)] = { ...rec.data, syncedAt: rec.syncedAt }
        } else if (key === 'explore') {
          setExploreVideos(Array.isArray(rec.data) ? rec.data : [])
          setExploreSyncedAt(rec.syncedAt)
        }
      }
      setCacheMap(nextMap)
    })
    return () => {
      active = false
    }
  }, [dailymotionAccounts.length])

  const selectedAccount = dailymotionAccounts.find((a) => a.id === selectedAccountId)
  const activeCache = cacheMap[selectedAccountId]

  const getActiveSession = useCallback(
    async (forceRefresh = false) => {
      if (!selectedAccount) throw new Error('Chưa chọn tài khoản Dailymotion.')
      return dailymotionApi.ensureSession(
        selectedAccount,
        (updates) => {
          updateDailymotionAccount(selectedAccount.id, updates)
        },
        forceRefresh
      )
    },
    [selectedAccount, updateDailymotionAccount]
  )

  const syncAccountData = async () => {
    if (!selectedAccount) return
    setSyncing(true)
    try {
      const session = await getActiveSession(true)
      const [profile, videos, playlists] = await Promise.all([
        dailymotionApi.getProfile(session).catch(() => null),
        dailymotionApi.getMyVideos(session, 50),
        dailymotionApi.getMyPlaylists(session, 50).catch(() => [] as DailymotionPlaylist[]),
      ])

      const payload: DailymotionAccountCache = { profile, videos, playlists }
      const ts = await localDb.setCache('dailymotion', `account:${selectedAccount.id}`, payload)
      setCacheMap((prev) => ({
        ...prev,
        [selectedAccount.id]: { ...payload, syncedAt: ts },
      }))
      addToast({
        type: 'success',
        title: 'Đã đồng bộ Dailymotion',
        message: `Đã lưu ${videos.length} video và ${playlists.length} playlists vào DB local.`,
      })
    } catch (err: any) {
      addToast({
        type: 'error',
        title: 'Lỗi đồng bộ Dailymotion',
        message: err?.message || 'Không thể kết nối tới Dailymotion API',
      })
    } finally {
      setSyncing(false)
    }
  }

  const persistAccountCache = async (accountId: string, updated: DailymotionAccountCache) => {
    const ts = await localDb.setCache('dailymotion', `account:${accountId}`, updated)
    setCacheMap((prev) => ({
      ...prev,
      [accountId]: { ...updated, syncedAt: ts },
    }))
  }

  const filteredVideos = useMemo(() => {
    const list = activeCache?.videos || []
    const q = videoSearch.trim().toLowerCase()
    return list.filter((v) => {
      if (videoFilter === 'public' && v.private) return false
      if (videoFilter === 'private' && !v.private) return false
      if (q) {
        const matchTitle = v.title.toLowerCase().includes(q)
        const matchId = v.id.toLowerCase().includes(q)
        const matchTags = (v.tags || []).some((t) => t.toLowerCase().includes(q))
        if (!matchTitle && !matchId && !matchTags) return false
      }
      return true
    })
  }, [activeCache, videoSearch, videoFilter])

  const openEditModal = (v: DailymotionVideo) => {
    setEditingVideo(v)
    setEditTitle(v.title)
    setEditDesc(v.description || '')
    setEditChannel(v.channel || 'tech')
    setEditTags((v.tags || []).join(', '))
    setEditPrivate(v.private)
  }

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!editingVideo || !selectedAccount) return
    setSavingEdit(true)
    try {
      const session = await getActiveSession()
      const updated = await dailymotionApi.updateVideo(session, editingVideo.id, {
        title: editTitle.trim(),
        description: editDesc,
        channel: editChannel,
        tags: editTags,
        private: editPrivate,
        published: true,
      })

      if (activeCache) {
        const nextVideos = activeCache.videos.map((v) => (v.id === updated.id ? { ...v, ...updated } : v))
        await persistAccountCache(selectedAccount.id, { ...activeCache, videos: nextVideos })
      }
      setEditingVideo(null)
      addToast({ type: 'success', message: `Đã cập nhật video "${updated.title}"` })
    } catch (err: any) {
      addToast({ type: 'error', title: 'Lỗi cập nhật video', message: err?.message })
    } finally {
      setSavingEdit(false)
    }
  }

  const handleDeleteVideo = (v: DailymotionVideo) => {
    if (!selectedAccount) return
    showConfirm({
      title: `Xóa vĩnh viễn "${v.title}"?`,
      message: 'Video này sẽ bị xóa khỏi kênh Dailymotion của bạn và không thể khôi phục.',
      confirmText: 'Xóa video',
      isDestructive: true,
      onConfirm: async () => {
        try {
          const session = await getActiveSession()
          await dailymotionApi.deleteVideo(session, v.id)
          if (activeCache) {
            const nextVideos = activeCache.videos.filter((item) => item.id !== v.id)
            await persistAccountCache(selectedAccount.id, { ...activeCache, videos: nextVideos })
          }
          addToast({ type: 'info', message: `Đã xóa video ${v.id}` })
        } catch (err: any) {
          addToast({ type: 'error', title: 'Lỗi xóa video', message: err?.message })
        }
      },
    })
  }

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedAccount || !upTitle.trim()) return

    if (uploadMode === 'file' && !selectedFile) {
      addToast({ type: 'warning', message: 'Vui lòng chọn file video cần upload.' })
      return
    }
    if (uploadMode === 'url' && !/^https?:\/\//i.test(remoteVideoUrl.trim())) {
      addToast({ type: 'warning', message: 'Vui lòng nhập URL video hợp lệ (http/https).' })
      return
    }

    setUploading(true)
    setUploadStage('Đang chuẩn bị phiên upload...')
    try {
      const session = await getActiveSession()
      let created: DailymotionVideo

      if (uploadMode === 'file' && selectedFile) {
        created = await dailymotionApi.uploadLocalFileAndPublish(
          session,
          selectedFile,
          {
            title: upTitle.trim(),
            description: upDesc,
            channel: upChannel,
            tags: upTags,
            published: true,
            private: upPrivate,
            isCreatedForKids: upKids,
          },
          (stage) => {
            if (stage === 'session') setUploadStage('Đang tạo phiên upload...')
            else if (stage === 'uploading') setUploadStage('Đang tải file video lên máy chủ Dailymotion...')
            else setUploadStage('Đang xuất bản video lên kênh...')
          }
        )
      } else {
        setUploadStage('Đang gửi URL video tới Dailymotion...')
        created = await dailymotionApi.publishVideoByUrl(session, {
          url: remoteVideoUrl.trim(),
          title: upTitle.trim(),
          description: upDesc,
          channel: upChannel,
          tags: upTags,
          published: true,
          private: upPrivate,
          isCreatedForKids: upKids,
        })
      }

      const prevCache: DailymotionAccountCache = activeCache || {
        profile: null,
        videos: [],
        playlists: [],
      }
      await persistAccountCache(selectedAccount.id, {
        ...prevCache,
        videos: [created, ...prevCache.videos],
      })

      setSelectedFile(null)
      setRemoteVideoUrl('')
      setUpTitle('')
      setUpDesc('')
      setUpTags('')
      setActiveTab('videos')
      addToast({
        type: 'success',
        title: 'Đăng video thành công',
        message: `Video "${created.title}" (${created.id}) đã được gửi lên Dailymotion.`,
      })
    } catch (err: any) {
      addToast({ type: 'error', title: 'Lỗi đăng video', message: err?.message })
    } finally {
      setUploading(false)
      setUploadStage('')
    }
  }

  const handleCreatePlaylist = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedAccount || !newPlName.trim()) return
    setCreatingPl(true)
    try {
      const session = await getActiveSession()
      const created = await dailymotionApi.createPlaylist(session, {
        name: newPlName.trim(),
        description: newPlDesc.trim(),
        private: newPlPrivate,
      })
      const prevCache: DailymotionAccountCache = activeCache || {
        profile: null,
        videos: [],
        playlists: [],
      }
      await persistAccountCache(selectedAccount.id, {
        ...prevCache,
        playlists: [created, ...prevCache.playlists],
      })
      setNewPlName('')
      setNewPlDesc('')
      addToast({ type: 'success', message: `Đã tạo playlist "${created.name}"` })
    } catch (err: any) {
      addToast({ type: 'error', title: 'Lỗi tạo playlist', message: err?.message })
    } finally {
      setCreatingPl(false)
    }
  }

  const handleSelectPlaylist = async (pl: DailymotionPlaylist) => {
    setActivePlaylist(pl)
    if (!selectedAccount) return
    setLoadingPlVideos(true)
    try {
      const session = await getActiveSession()
      const list = await dailymotionApi.getPlaylistVideos(session, pl.id)
      setPlaylistVideos(list)
    } catch (err: any) {
      addToast({ type: 'error', message: err?.message || 'Không tải được video trong playlist' })
    } finally {
      setLoadingPlVideos(false)
    }
  }

  const handleDeletePlaylist = (pl: DailymotionPlaylist) => {
    if (!selectedAccount) return
    showConfirm({
      title: `Xóa playlist "${pl.name}"?`,
      message: 'Playlist sẽ bị xóa (các video bên trong vẫn được giữ lại trên kênh).',
      confirmText: 'Xóa playlist',
      isDestructive: true,
      onConfirm: async () => {
        try {
          const session = await getActiveSession()
          await dailymotionApi.deletePlaylist(session, pl.id)
          if (activeCache) {
            await persistAccountCache(selectedAccount.id, {
              ...activeCache,
              playlists: activeCache.playlists.filter((p) => p.id !== pl.id),
            })
          }
          if (activePlaylist?.id === pl.id) {
            setActivePlaylist(null)
            setPlaylistVideos([])
          }
          addToast({ type: 'info', message: `Đã xóa playlist "${pl.name}"` })
        } catch (err: any) {
          addToast({ type: 'error', message: err?.message })
        }
      },
    })
  }

  const handleAddVideoToPlaylist = async (playlistId: string) => {
    if (!addToPlVideo || !selectedAccount) return
    try {
      const session = await getActiveSession()
      await dailymotionApi.addVideoToPlaylist(session, playlistId, addToPlVideo.id)
      addToast({ type: 'success', message: `Đã thêm video vào playlist.` })
      setAddToPlVideo(null)
      if (activePlaylist?.id === playlistId) {
        handleSelectPlaylist(activePlaylist)
      }
    } catch (err: any) {
      addToast({ type: 'error', message: err?.message })
    }
  }

  const handleRemoveFromPlaylist = async (playlistId: string, videoId: string) => {
    if (!selectedAccount) return
    try {
      const session = await getActiveSession()
      await dailymotionApi.removeVideoFromPlaylist(session, playlistId, videoId)
      setPlaylistVideos((prev) => prev.filter((v) => v.id !== videoId))
      addToast({ type: 'info', message: 'Đã gỡ video khỏi playlist' })
    } catch (err: any) {
      addToast({ type: 'error', message: err?.message })
    }
  }

  const handleSearchExplore = async (e?: React.FormEvent) => {
    e?.preventDefault()
    setLoadingExplore(true)
    try {
      const list = await dailymotionApi.searchPublicVideos(exploreQuery, exploreSort, 30)
      setExploreVideos(list)
      const ts = await localDb.setCache('dailymotion', 'explore', list)
      setExploreSyncedAt(ts)
    } catch (err: any) {
      addToast({ type: 'error', title: 'Lỗi tìm kiếm Dailymotion', message: err?.message })
    } finally {
      setLoadingExplore(false)
    }
  }

  const copyEmbedCode = async (video: DailymotionVideo) => {
    const code = `<iframe frameborder="0" type="text/html" src="${video.embed_url}" width="100%" height="360" allowfullscreen></iframe>`
    await copyToClipboard(code)
    addToast({ type: 'success', message: 'Đã sao chép mã nhúng <iframe>' })
  }

  if (dailymotionAccounts.length === 0 && activeTab !== 'explore') {
    return (
      <div className="flex-1 h-full flex items-center justify-center p-6 animate-fade-in">
        <div className="max-w-md p-6 rounded-2xl glass-card text-center space-y-4">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-violet-500/15 border border-violet-500/30 flex items-center justify-center text-violet-400">
            <Video size={24} />
          </div>
          <div className="space-y-1.5">
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              Chưa cấu hình Dailymotion API Key
            </h3>
            <p className="text-xs text-[var(--text-muted)]">
              Thêm API Key & Secret từ Dailymotion Studio trong Settings để quản lý video, upload và playlists, hoặc mở mục Khám phá để tìm video công khai.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              onClick={() => openSettings('social')}
              className="px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-medium inline-flex items-center gap-2 transition-colors"
            >
              <Settings size={14} />
              <span>Mở Settings → Social Studio</span>
            </button>
            <button
              onClick={() => setActiveTab('explore')}
              className="px-4 py-2 rounded-lg bg-[var(--bg-elevated)] hover:bg-[var(--bg-card)] border border-[var(--border-mid)] text-[var(--text-primary)] text-xs font-medium inline-flex items-center gap-2 transition-colors"
            >
              <Compass size={14} />
              <span>Khám phá công khai</span>
            </button>
          </div>
        </div>
      </div>
    )
  }

  const profile = activeCache?.profile
  const totalViews = (activeCache?.videos || []).reduce((s, v) => s + v.views_total, 0)
  const totalFollowers = profile?.followersTotal ?? 0

  return (
    <div className="flex-1 h-full p-5 overflow-hidden flex flex-col gap-4 animate-fade-in select-none">
      {/* Top KPI + Account Controls */}
      <div className="flex flex-wrap xl:flex-nowrap items-stretch gap-3 shrink-0">
        <div className="flex-1 grid grid-cols-2 sm:grid-cols-4 gap-3 min-w-0">
          {[
            {
              label: 'Kênh Dailymotion',
              val: profile?.displayName || selectedAccount?.name || 'Khám phá',
              icon: Video,
              color: 'text-violet-400',
            },
            {
              label: 'Videos (DB)',
              val: (activeCache?.videos.length ?? 0).toLocaleString(),
              icon: ListVideo,
              color: 'text-indigo-400',
            },
            {
              label: 'Tổng Lượt xem',
              val: (profile?.viewsTotal || totalViews).toLocaleString(),
              icon: Eye,
              color: 'text-emerald-400',
            },
            {
              label: 'Followers',
              val: totalFollowers.toLocaleString(),
              icon: Users,
              color: 'text-amber-400',
            },
          ].map((k) => {
            const Icon = k.icon
            return (
              <div key={k.label} className="px-3.5 py-2.5 rounded-xl glass-card flex items-center justify-between min-w-0">
                <div className="min-w-0">
                  <div className="text-[10px] text-[var(--text-muted)] truncate">{k.label}</div>
                  <div className="text-sm font-bold font-mono text-[var(--text-primary)] truncate">{k.val}</div>
                </div>
                <Icon size={17} className={`${k.color} shrink-0 ml-2`} />
              </div>
            )
          })}
        </div>

        <div className="px-3 py-2 rounded-xl glass-card flex items-center gap-2 shrink-0">
          {dailymotionAccounts.length > 0 && (
            <select
              value={selectedAccountId}
              onChange={(e) => setSelectedAccountId(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg bg-[var(--bg-base)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] outline-none max-w-[170px]"
            >
              {dailymotionAccounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          )}

          <button
            onClick={() => openSettings('social')}
            title="Cài đặt Dailymotion API Keys"
            className="p-1.5 rounded-lg bg-[var(--bg-base)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-violet-400 shrink-0"
          >
            <Settings size={13} />
          </button>

          {selectedAccount && (
            <button
              onClick={syncAccountData}
              disabled={syncing}
              title="Cập nhật dữ liệu kênh vào DB local"
              className="px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white text-[11px] font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <RotateCw size={12} className={syncing ? 'animate-spin' : ''} />
              <span>Cập nhật</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Studio Container */}
      <div className="flex-1 flex flex-col overflow-hidden glass-card rounded-2xl p-5 gap-4">
        {/* Sub-tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--border-subtle)] shrink-0">
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: 'videos', label: 'Video của tôi', icon: Video, badge: activeCache?.videos.length },
              { id: 'upload', label: 'Upload / Đăng Video', icon: Upload },
              { id: 'playlists', label: 'Playlists', icon: ListVideo, badge: activeCache?.playlists.length },
              { id: 'explore', label: 'Khám phá Dailymotion', icon: Compass },
            ].map((tab) => {
              const Icon = tab.icon
              const isActive = activeTab === tab.id
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id as DmTab)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-all ${
                    isActive
                      ? 'bg-violet-600/20 text-violet-400 border border-violet-500/30 font-semibold'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-base)] border border-transparent'
                  }`}
                >
                  <Icon size={13} />
                  <span>{tab.label}</span>
                  {tab.badge !== undefined && tab.badge > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full bg-[var(--bg-base)] text-[10px] font-mono text-[var(--text-muted)]">
                      {tab.badge}
                    </span>
                  )}
                </button>
              )
            })}
          </div>

          {activeCache?.syncedAt && activeTab !== 'explore' && (
            <span className="text-[10px] font-mono text-[var(--text-muted)]">
              DB: {formatSyncedAt(activeCache.syncedAt)}
            </span>
          )}
        </div>

        {/* Tab Body */}
        <div className="flex-1 overflow-y-auto pr-1">
          {activeTab === 'videos' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="relative flex-1 min-w-[220px] max-w-md">
                  <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
                  <input
                    type="text"
                    placeholder="Tìm video theo tiêu đề, ID, tags..."
                    value={videoSearch}
                    onChange={(e) => setVideoSearch(e.target.value)}
                    className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] focus:border-violet-500 text-xs text-[var(--text-primary)] outline-none"
                  />
                </div>

                <div className="flex items-center gap-1 bg-[var(--bg-base)] p-0.5 rounded-lg border border-[var(--border-subtle)] text-[11px]">
                  {(['all', 'public', 'private'] as const).map((f) => (
                    <button
                      key={f}
                      onClick={() => setVideoFilter(f)}
                      className={`px-2.5 py-1 rounded-md capitalize ${
                        videoFilter === f ? 'bg-violet-600/20 text-violet-400 font-semibold' : 'text-[var(--text-muted)]'
                      }`}
                    >
                      {f === 'all' ? 'Tất cả' : f === 'public' ? 'Công khai' : 'Riêng tư'}
                    </button>
                  ))}
                </div>
              </div>

              {!activeCache ? (
                <div className="py-16 text-center text-xs text-[var(--text-muted)] space-y-3">
                  <div>Chưa có danh sách video của kênh này trong DB local.</div>
                  <button
                    onClick={syncAccountData}
                    disabled={syncing}
                    className="px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-medium inline-flex items-center gap-1.5"
                  >
                    <RotateCw size={13} className={syncing ? 'animate-spin' : ''} />
                    <span>Cập nhật từ Dailymotion</span>
                  </button>
                </div>
              ) : filteredVideos.length === 0 ? (
                <div className="py-14 text-center text-xs text-[var(--text-muted)]">
                  Không có video nào khớp bộ lọc.
                </div>
              ) : (
                <div className="space-y-2.5 pb-2">
                  {filteredVideos.map((v) => (
                    <div
                      key={v.id}
                      className="p-3 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] hover:border-[var(--border-mid)] flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors"
                    >
                      <div className="flex items-center gap-3.5 min-w-0 flex-1">
                        <div className="relative w-28 h-16 rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)] overflow-hidden shrink-0 flex items-center justify-center">
                          {v.thumbnail_url ? (
                            <img src={v.thumbnail_url} alt={v.title} className="w-full h-full object-cover" />
                          ) : (
                            <Video size={20} className="text-[var(--text-muted)]" />
                          )}
                          <span className="absolute bottom-1 right-1 px-1 py-0.5 rounded bg-black/80 text-white text-[9px] font-mono">
                            {formatVideoDuration(v.duration)}
                          </span>
                        </div>

                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="text-xs font-semibold text-[var(--text-primary)] truncate">
                              {v.title}
                            </span>
                            <span
                              className={`px-1.5 py-0.5 rounded text-[9px] font-mono shrink-0 flex items-center gap-1 ${
                                v.private
                                  ? 'bg-amber-500/10 text-amber-400 border border-amber-500/20'
                                  : 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                              }`}
                            >
                              {v.private ? <Lock size={9} /> : <Globe size={9} />}
                              <span>{v.private ? 'Private' : 'Public'}</span>
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-3 text-[10px] font-mono text-[var(--text-muted)]">
                            <span>ID: {v.id}</span>
                            {v.channel && <span className="text-violet-400">#{v.channel}</span>}
                            <span className="flex items-center gap-1">
                              <Eye size={10} />
                              <span>{v.views_total.toLocaleString()}</span>
                            </span>
                            <span className="flex items-center gap-1">
                              <Heart size={10} />
                              <span>{v.likes_total.toLocaleString()}</span>
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          onClick={() => openExternalUrl(v.url)}
                          title="Mở trên Dailymotion"
                          className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:text-violet-400"
                        >
                          <ExternalLink size={13} />
                        </button>
                        <button
                          onClick={async () => {
                            await copyToClipboard(v.url)
                            addToast({ type: 'success', message: `Đã copy link video ${v.id}` })
                          }}
                          title="Copy link video"
                          className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:text-sky-400"
                        >
                          <Copy size={13} />
                        </button>
                        <button
                          onClick={() => copyEmbedCode(v)}
                          title="Copy mã nhúng <iframe>"
                          className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:text-emerald-400"
                        >
                          <Code2 size={13} />
                        </button>
                        <button
                          onClick={() => setAddToPlVideo(v)}
                          title="Thêm vào Playlist"
                          className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:text-indigo-400"
                        >
                          <FolderPlus size={13} />
                        </button>
                        <button
                          onClick={() => openEditModal(v)}
                          title="Chỉnh sửa metadata"
                          className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:text-amber-400"
                        >
                          <Edit2 size={13} />
                        </button>
                        <button
                          onClick={() => handleDeleteVideo(v)}
                          title="Xóa video"
                          className="p-1.5 rounded-lg hover:bg-rose-500/15 text-[var(--text-muted)] hover:text-rose-400"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === 'upload' && (
            <form onSubmit={handleUploadSubmit} className="max-w-2xl space-y-4 pb-4">
              <div className="flex items-center gap-2 bg-[var(--bg-base)] p-1 rounded-xl border border-[var(--border-subtle)] w-fit text-xs">
                <button
                  type="button"
                  onClick={() => setUploadMode('file')}
                  className={`px-3 py-1.5 rounded-lg font-medium transition-colors ${
                    uploadMode === 'file' ? 'bg-violet-600/20 text-violet-400 font-semibold' : 'text-[var(--text-muted)]'
                  }`}
                >
                  Upload file từ máy
                </button>
                <button
                  type="button"
                  onClick={() => setUploadMode('url')}
                  className={`px-3 py-1.5 rounded-lg font-medium transition-colors ${
                    uploadMode === 'url' ? 'bg-violet-600/20 text-violet-400 font-semibold' : 'text-[var(--text-muted)]'
                  }`}
                >
                  Import từ URL Video
                </button>
              </div>

              {uploadMode === 'file' ? (
                <div className="space-y-1.5">
                  <label className="text-[11px] font-medium text-[var(--text-secondary)]">
                    Chọn file video (MP4, MOV, MKV, WebM...)
                  </label>
                  <input
                    type="file"
                    accept="video/*"
                    onChange={(e) => {
                      const f = e.target.files?.[0] || null
                      setSelectedFile(f)
                      if (f && !upTitle.trim()) {
                        setUpTitle(f.name.replace(/\.[^.]+$/, ''))
                      }
                    }}
                    className="w-full p-2.5 rounded-xl bg-[var(--bg-base)] border border-dashed border-[var(--border-mid)] text-xs text-[var(--text-secondary)] file:mr-3 file:py-1 file:px-3 file:rounded-lg file:border-0 file:bg-violet-600/20 file:text-violet-400 file:text-xs file:font-medium"
                  />
                </div>
              ) : (
                <div className="space-y-1.5">
                  <label className="text-[11px] font-medium text-[var(--text-secondary)]">
                    Direct Video File URL (https://.../video.mp4)
                  </label>
                  <input
                    type="url"
                    placeholder="https://example.com/media/clip.mp4"
                    value={remoteVideoUrl}
                    onChange={(e) => setRemoteVideoUrl(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] focus:border-violet-500 text-xs font-mono text-[var(--text-primary)] outline-none"
                    required
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <label className="text-[11px] font-medium text-[var(--text-secondary)]">Tiêu đề video</label>
                <input
                  type="text"
                  placeholder="Nhập tiêu đề..."
                  value={upTitle}
                  onChange={(e) => setUpTitle(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] focus:border-violet-500 text-xs text-[var(--text-primary)] outline-none"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-medium text-[var(--text-secondary)]">Mô tả</label>
                <textarea
                  rows={3}
                  placeholder="Mô tả nội dung video..."
                  value={upDesc}
                  onChange={(e) => setUpDesc(e.target.value)}
                  className="w-full p-3 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] focus:border-violet-500 text-xs text-[var(--text-primary)] outline-none resize-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-[11px] font-medium text-[var(--text-secondary)]">Danh mục (Channel)</label>
                  <select
                    value={upChannel}
                    onChange={(e) => setUpChannel(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] outline-none"
                  >
                    {DAILYMOTION_CHANNELS.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-medium text-[var(--text-secondary)]">
                    Tags (phân cách bằng dấu phẩy)
                  </label>
                  <input
                    type="text"
                    placeholder="tutorial, review, tech"
                    value={upTags}
                    onChange={(e) => setUpTags(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] outline-none"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--text-secondary)]">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={upPrivate}
                    onChange={(e) => setUpPrivate(e.target.checked)}
                    className="accent-violet-500"
                  />
                  <span>Đặt ở chế độ Riêng tư (Private)</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={upKids}
                    onChange={(e) => setUpKids(e.target.checked)}
                    className="accent-violet-500"
                  />
                  <span>Nội dung dành cho trẻ em</span>
                </label>
              </div>

              {uploadStage && (
                <div className="p-3 rounded-xl bg-violet-500/10 border border-violet-500/20 text-xs text-violet-300 flex items-center gap-2">
                  <Loader2 size={14} className="animate-spin" />
                  <span>{uploadStage}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={uploading}
                className="px-5 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white text-xs font-medium flex items-center gap-2 transition-colors"
              >
                {uploading ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
                <span>{uploading ? 'Đang tải lên...' : 'Đăng video lên Dailymotion'}</span>
              </button>
            </form>
          )}

          {activeTab === 'playlists' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 pb-4">
              <div className="lg:col-span-5 space-y-4">
                <form
                  onSubmit={handleCreatePlaylist}
                  className="p-4 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] space-y-3"
                >
                  <h4 className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                    <Plus size={14} className="text-violet-400" />
                    <span>Tạo Playlist mới</span>
                  </h4>
                  <input
                    type="text"
                    placeholder="Tên playlist..."
                    value={newPlName}
                    onChange={(e) => setNewPlName(e.target.value)}
                    className="w-full px-3 py-1.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] outline-none"
                    required
                  />
                  <input
                    type="text"
                    placeholder="Mô tả ngắn (tùy chọn)"
                    value={newPlDesc}
                    onChange={(e) => setNewPlDesc(e.target.value)}
                    className="w-full px-3 py-1.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] outline-none"
                  />
                  <div className="flex items-center justify-between">
                    <label className="flex items-center gap-2 text-[11px] text-[var(--text-secondary)] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={newPlPrivate}
                        onChange={(e) => setNewPlPrivate(e.target.checked)}
                        className="accent-violet-500"
                      />
                      <span>Riêng tư</span>
                    </label>
                    <button
                      type="submit"
                      disabled={creatingPl}
                      className="px-3.5 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white text-xs font-medium"
                    >
                      {creatingPl ? 'Đang tạo...' : 'Tạo Playlist'}
                    </button>
                  </div>
                </form>

                <div className="space-y-2">
                  {(activeCache?.playlists || []).length === 0 ? (
                    <div className="py-8 text-center text-xs text-[var(--text-muted)]">
                      Chưa có playlist nào trong DB local.
                    </div>
                  ) : (
                    (activeCache?.playlists || []).map((pl) => (
                      <div
                        key={pl.id}
                        onClick={() => handleSelectPlaylist(pl)}
                        className={`p-3 rounded-xl border cursor-pointer flex items-center justify-between gap-2 transition-colors ${
                          activePlaylist?.id === pl.id
                            ? 'bg-violet-500/15 border-violet-500/40'
                            : 'bg-[var(--bg-base)] border-[var(--border-subtle)] hover:border-[var(--border-mid)]'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[var(--text-primary)] truncate">{pl.name}</div>
                          <div className="text-[10px] font-mono text-[var(--text-muted)]">
                            {pl.videos_total} videos • {pl.private ? 'Private' : 'Public'}
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation()
                              openExternalUrl(pl.url)
                            }}
                            className="p-1 rounded hover:bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:text-violet-400"
                          >
                            <ExternalLink size={12} />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation()
                              handleDeletePlaylist(pl)
                            }}
                            className="p-1 rounded hover:bg-rose-500/15 text-[var(--text-muted)] hover:text-rose-400"
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="lg:col-span-7 p-4 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)]">
                {!activePlaylist ? (
                  <div className="py-16 text-center text-xs text-[var(--text-muted)]">
                    Chọn một playlist bên trái để xem và quản lý danh sách video.
                  </div>
                ) : loadingPlVideos ? (
                  <div className="py-16 flex flex-col items-center justify-center gap-2 text-xs text-[var(--text-muted)]">
                    <Loader2 size={20} className="animate-spin text-violet-400" />
                    <span>Đang tải video trong "{activePlaylist.name}"...</span>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between pb-2 border-b border-[var(--border-subtle)]">
                      <h4 className="text-xs font-semibold text-[var(--text-primary)]">
                        {activePlaylist.name} ({playlistVideos.length})
                      </h4>
                    </div>
                    {playlistVideos.length === 0 ? (
                      <div className="py-10 text-center text-xs text-[var(--text-muted)]">
                        Playlist này chưa có video nào. Hãy vào tab "Video của tôi" để thêm video.
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {playlistVideos.map((pv) => (
                          <div
                            key={pv.id}
                            className="p-2.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)] flex items-center justify-between gap-3 text-xs"
                          >
                            <span className="truncate text-[var(--text-primary)]">{pv.title}</span>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="font-mono text-[10px] text-[var(--text-muted)]">
                                {formatVideoDuration(pv.duration)}
                              </span>
                              <button
                                onClick={() => handleRemoveFromPlaylist(activePlaylist.id, pv.id)}
                                title="Gỡ khỏi playlist"
                                className="p-1 rounded hover:bg-rose-500/15 text-[var(--text-muted)] hover:text-rose-400"
                              >
                                <X size={12} />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === 'explore' && (
            <div className="space-y-4 pb-4">
              <form onSubmit={handleSearchExplore} className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 min-w-[220px] max-w-lg">
                  <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
                  <input
                    type="text"
                    placeholder="Tìm video công khai trên Dailymotion..."
                    value={exploreQuery}
                    onChange={(e) => setExploreQuery(e.target.value)}
                    className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] focus:border-violet-500 text-xs text-[var(--text-primary)] outline-none"
                  />
                </div>
                <select
                  value={exploreSort}
                  onChange={(e) => setExploreSort(e.target.value as any)}
                  className="px-3 py-1.5 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] outline-none"
                >
                  <option value="trending">Đang thịnh hành</option>
                  <option value="recent">Mới nhất</option>
                  <option value="visited">Xem nhiều nhất</option>
                  <option value="relevance">Liên quan nhất</option>
                </select>
                <button
                  type="submit"
                  disabled={loadingExplore}
                  className="px-3.5 py-1.5 rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white text-xs font-medium flex items-center gap-1.5"
                >
                  {loadingExplore ? <Loader2 size={13} className="animate-spin" /> : <RotateCw size={13} />}
                  <span>Cập nhật</span>
                </button>
                {exploreSyncedAt && (
                  <span className="text-[10px] font-mono text-[var(--text-muted)]">
                    DB: {formatSyncedAt(exploreSyncedAt)}
                  </span>
                )}
              </form>

              {exploreVideos.length === 0 ? (
                <div className="py-16 text-center text-xs text-[var(--text-muted)]">
                  Bấm "Cập nhật" để tải video thịnh hành hoặc tìm kiếm trên Dailymotion.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {exploreVideos.map((ev) => (
                    <div
                      key={ev.id}
                      className="p-3 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] space-y-2.5 flex flex-col justify-between"
                    >
                      <div className="space-y-2">
                        <div className="relative h-32 rounded-lg bg-[var(--bg-card)] overflow-hidden flex items-center justify-center">
                          {ev.thumbnail_url ? (
                            <img src={ev.thumbnail_url} alt={ev.title} className="w-full h-full object-cover" />
                          ) : (
                            <Video size={22} className="text-[var(--text-muted)]" />
                          )}
                          <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/80 text-white text-[10px] font-mono">
                            {formatVideoDuration(ev.duration)}
                          </span>
                        </div>
                        <div className="text-xs font-semibold text-[var(--text-primary)] line-clamp-2">{ev.title}</div>
                      </div>

                      <div className="flex items-center justify-between pt-2 border-t border-[var(--border-subtle)] text-[10px] font-mono text-[var(--text-muted)]">
                        <span className="flex items-center gap-1">
                          <Eye size={10} />
                          <span>{ev.views_total.toLocaleString()}</span>
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => openExternalUrl(ev.url)}
                            title="Mở video"
                            className="p-1 rounded hover:bg-[var(--bg-elevated)] hover:text-violet-400"
                          >
                            <ExternalLink size={12} />
                          </button>
                          <button
                            onClick={async () => {
                              await copyToClipboard(ev.url)
                              addToast({ type: 'success', message: 'Đã copy link video' })
                            }}
                            title="Copy URL"
                            className="p-1 rounded hover:bg-[var(--bg-elevated)] hover:text-sky-400"
                          >
                            <Copy size={12} />
                          </button>
                          <button
                            onClick={() => copyEmbedCode(ev)}
                            title="Copy Embed"
                            className="p-1 rounded hover:bg-[var(--bg-elevated)] hover:text-emerald-400"
                          >
                            <Code2 size={12} />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Edit Metadata Modal */}
      {editingVideo && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEdit}
            className="w-full max-w-lg p-5 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-mid)] space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Chỉnh sửa Video ({editingVideo.id})
              </h3>
              <button
                type="button"
                onClick={() => setEditingVideo(null)}
                className="p-1 rounded-lg hover:bg-[var(--bg-elevated)] text-[var(--text-muted)]"
              >
                <X size={15} />
              </button>
            </div>

            <div className="space-y-3">
              <div className="space-y-1">
                <label className="text-[11px] text-[var(--text-secondary)]">Tiêu đề</label>
                <input
                  type="text"
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-lg bg-[var(--bg-base)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] outline-none"
                  required
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] text-[var(--text-secondary)]">Mô tả</label>
                <textarea
                  rows={3}
                  value={editDesc}
                  onChange={(e) => setEditDesc(e.target.value)}
                  className="w-full p-2.5 rounded-lg bg-[var(--bg-base)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] outline-none resize-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[11px] text-[var(--text-secondary)]">Danh mục</label>
                  <select
                    value={editChannel}
                    onChange={(e) => setEditChannel(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--bg-base)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] outline-none"
                  >
                    {DAILYMOTION_CHANNELS.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] text-[var(--text-secondary)]">Tags</label>
                  <input
                    type="text"
                    value={editTags}
                    onChange={(e) => setEditTags(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--bg-base)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] outline-none"
                  />
                </div>
              </div>
              <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={editPrivate}
                  onChange={(e) => setEditPrivate(e.target.checked)}
                  className="accent-violet-500"
                />
                <span>Video riêng tư (Private)</span>
              </label>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingVideo(null)}
                className="px-3.5 py-1.5 rounded-lg bg-[var(--bg-base)] border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)]"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="px-4 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white text-xs font-medium flex items-center gap-1.5"
              >
                {savingEdit ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />}
                <span>Lưu thay đổi</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add to Playlist Modal */}
      {addToPlVideo && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm p-5 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-mid)] space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-[var(--text-primary)] truncate">
                Thêm "{addToPlVideo.title}" vào Playlist
              </h3>
              <button
                onClick={() => setAddToPlVideo(null)}
                className="p-1 rounded-lg hover:bg-[var(--bg-elevated)] text-[var(--text-muted)]"
              >
                <X size={14} />
              </button>
            </div>
            <div className="space-y-1.5 max-h-60 overflow-y-auto">
              {(activeCache?.playlists || []).length === 0 ? (
                <div className="py-6 text-center text-xs text-[var(--text-muted)]">
                  Chưa có playlist nào. Hãy tạo playlist ở tab Playlists trước.
                </div>
              ) : (
                (activeCache?.playlists || []).map((pl) => (
                  <button
                    key={pl.id}
                    onClick={() => handleAddVideoToPlaylist(pl.id)}
                    className="w-full p-2.5 rounded-lg bg-[var(--bg-base)] hover:bg-violet-500/15 border border-[var(--border-subtle)] text-left text-xs text-[var(--text-primary)] flex items-center justify-between"
                  >
                    <span className="truncate">{pl.name}</span>
                    <span className="text-[10px] font-mono text-[var(--text-muted)]">{pl.videos_total}</span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
