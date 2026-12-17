import React, { useState, useEffect, useMemo } from 'react'
import {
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
import { YouTubeIcon } from '../../components/common/Icons'
import { useAppStore } from '../../lib/useAppStore'
import { YouTubeChannel, YouTubePlaylist, YouTubeVideo } from '../../types'
import { youtubeApi } from './api'
import { copyToClipboard, openExternalUrl, formatDuration } from '../../lib/utils'
import { localDb, formatSyncedAt } from '../../lib/db'

type YtTab = 'videos' | 'upload' | 'playlists' | 'explore'
type YtFilter = 'all' | 'public' | 'unlisted' | 'private'

interface YouTubeCache {
  channel: YouTubeChannel | null
  videos: YouTubeVideo[]
  playlists: YouTubePlaylist[]
  syncedAt?: string
}

export const YouTubeView: React.FC = () => {
  const { googleAuth, getValidGoogleToken, youtubeApiKey, openSettings, addToast, showConfirm } =
    useAppStore()

  const [activeTab, setActiveTab] = useState<YtTab>('videos')
  const [cache, setCache] = useState<YouTubeCache>({ channel: null, videos: [], playlists: [] })
  const [syncing, setSyncing] = useState(false)

  const [videoSearch, setVideoSearch] = useState('')
  const [videoFilter, setVideoFilter] = useState<YtFilter>('all')

  // Edit Video Modal
  const [editingVideo, setEditingVideo] = useState<YouTubeVideo | null>(null)
  const [editTitle, setEditTitle] = useState('')
  const [editDesc, setEditDesc] = useState('')
  const [editTags, setEditTags] = useState('')
  const [editPrivacy, setEditPrivacy] = useState<'public' | 'unlisted' | 'private'>('public')
  const [savingEdit, setSavingEdit] = useState(false)

  // Upload Video
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [upTitle, setUpTitle] = useState('')
  const [upDesc, setUpDesc] = useState('')
  const [upTags, setUpTags] = useState('')
  const [upPrivacy, setUpPrivacy] = useState<'public' | 'unlisted' | 'private'>('private')
  const [uploading, setUploading] = useState(false)
  const [uploadStage, setUploadStage] = useState('')

  // Playlists
  const [newPlTitle, setNewPlTitle] = useState('')
  const [newPlDesc, setNewPlDesc] = useState('')
  const [newPlPrivacy, setNewPlPrivacy] = useState<'public' | 'unlisted' | 'private'>('public')
  const [creatingPl, setCreatingPl] = useState(false)
  const [activePlaylist, setActivePlaylist] = useState<YouTubePlaylist | null>(null)
  const [playlistVideos, setPlaylistVideos] = useState<YouTubeVideo[]>([])
  const [loadingPlVideos, setLoadingPlVideos] = useState(false)
  const [addToPlVideo, setAddToPlVideo] = useState<YouTubeVideo | null>(null)

  // Explore
  const [exploreQuery, setExploreQuery] = useState('')
  const [exploreOrder, setExploreOrder] = useState<'relevance' | 'date' | 'viewCount' | 'rating'>('relevance')
  const [exploreVideos, setExploreVideos] = useState<YouTubeVideo[]>([])
  const [loadingExplore, setLoadingExplore] = useState(false)
  const [exploreSyncedAt, setExploreSyncedAt] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    localDb.getNamespaceCache<any>('youtube').then((entries) => {
      if (!active) return
      if (entries.channel_data?.data) {
        setCache({ ...entries.channel_data.data, syncedAt: entries.channel_data.syncedAt })
      }
      if (entries.explore?.data) {
        setExploreVideos(Array.isArray(entries.explore.data) ? entries.explore.data : [])
        setExploreSyncedAt(entries.explore.syncedAt)
      }
    })
    return () => {
      active = false
    }
  }, [])

  const persistCache = async (updated: YouTubeCache) => {
    const ts = await localDb.setCache('youtube', 'channel_data', updated)
    setCache({ ...updated, syncedAt: ts })
  }

  const syncChannelData = async () => {
    setSyncing(true)
    try {
      const token = await getValidGoogleToken()
      const channel = await youtubeApi.getMyChannel(token)
      const [videos, playlists] = await Promise.all([
        youtubeApi.getMyVideos(token, channel.uploadsPlaylistId, 50),
        youtubeApi.getMyPlaylists(token).catch(() => [] as YouTubePlaylist[]),
      ])
      await persistCache({ channel, videos, playlists })
      addToast({
        type: 'success',
        title: 'Đã đồng bộ YouTube Studio',
        message: `Đã lưu ${videos.length} video và ${playlists.length} playlists vào DB local.`,
      })
    } catch (err: any) {
      addToast({
        type: 'error',
        title: 'Lỗi đồng bộ YouTube',
        message: err?.message || 'Không thể kết nối tới YouTube Data API v3',
      })
    } finally {
      setSyncing(false)
    }
  }

  const filteredVideos = useMemo(() => {
    const q = videoSearch.trim().toLowerCase()
    return cache.videos.filter((v) => {
      if (videoFilter !== 'all' && v.privacyStatus !== videoFilter) return false
      if (!q) return true
      return (
        v.title.toLowerCase().includes(q) ||
        v.id.toLowerCase().includes(q) ||
        (v.tags || []).some((t) => t.toLowerCase().includes(q))
      )
    })
  }, [cache.videos, videoSearch, videoFilter])

  const openEditModal = (v: YouTubeVideo) => {
    setEditingVideo(v)
    setEditTitle(v.title)
    setEditDesc(v.description || '')
    setEditTags((v.tags || []).join(', '))
    setEditPrivacy(v.privacyStatus)
  }

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!editingVideo || !editTitle.trim()) return
    setSavingEdit(true)
    try {
      const token = await getValidGoogleToken()
      const updated = await youtubeApi.updateVideo(token, editingVideo.id, {
        title: editTitle.trim(),
        description: editDesc,
        tags: editTags
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
        categoryId: editingVideo.categoryId,
        privacyStatus: editPrivacy,
      })
      await persistCache({
        ...cache,
        videos: cache.videos.map((v) => (v.id === updated.id ? updated : v)),
      })
      setEditingVideo(null)
      addToast({ type: 'success', message: 'Đã cập nhật video YouTube' })
    } catch (err: any) {
      addToast({ type: 'error', title: 'Lỗi cập nhật', message: err?.message || 'Không thành công' })
    } finally {
      setSavingEdit(false)
    }
  }

  const handleDeleteVideo = (v: YouTubeVideo) => {
    showConfirm({
      title: `Xóa video "${v.title}" trên YouTube?`,
      message: 'Thao tác này sẽ xóa vĩnh viễn video khỏi kênh YouTube của bạn.',
      confirmText: 'Xóa vĩnh viễn',
      isDestructive: true,
      onConfirm: async () => {
        try {
          const token = await getValidGoogleToken()
          await youtubeApi.deleteVideo(token, v.id)
          await persistCache({
            ...cache,
            videos: cache.videos.filter((x) => x.id !== v.id),
          })
          addToast({ type: 'info', message: `Đã xóa video ${v.id}` })
        } catch (err: any) {
          addToast({ type: 'error', title: 'Lỗi xóa video', message: err?.message || 'Không thành công' })
        }
      },
    })
  }

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedFile || !upTitle.trim()) return
    setUploading(true)
    try {
      const token = await getValidGoogleToken()
      const created = await youtubeApi.uploadVideo(
        token,
        selectedFile,
        {
          title: upTitle.trim(),
          description: upDesc,
          tags: upTags
            .split(',')
            .map((t) => t.trim())
            .filter(Boolean),
          privacyStatus: upPrivacy,
        },
        (stage) => {
          setUploadStage(stage === 'init' ? 'Đang khởi tạo phiên upload...' : 'Đang tải file lên YouTube...')
        }
      )
      await persistCache({
        ...cache,
        videos: [created, ...cache.videos],
      })
      setSelectedFile(null)
      setUpTitle('')
      setUpDesc('')
      setUpTags('')
      setActiveTab('videos')
      addToast({ type: 'success', title: 'Upload YouTube thành công', message: `Video ID: ${created.id}` })
    } catch (err: any) {
      addToast({ type: 'error', title: 'Lỗi upload YouTube', message: err?.message || 'Upload thất bại' })
    } finally {
      setUploading(false)
      setUploadStage('')
    }
  }

  const handleCreatePlaylist = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newPlTitle.trim()) return
    setCreatingPl(true)
    try {
      const token = await getValidGoogleToken()
      const created = await youtubeApi.createPlaylist(token, {
        title: newPlTitle.trim(),
        description: newPlDesc.trim(),
        privacyStatus: newPlPrivacy,
      })
      await persistCache({ ...cache, playlists: [created, ...cache.playlists] })
      setNewPlTitle('')
      setNewPlDesc('')
      addToast({ type: 'success', message: `Đã tạo playlist "${created.title}"` })
    } catch (err: any) {
      addToast({ type: 'error', title: 'Lỗi tạo playlist', message: err?.message || 'Thất bại' })
    } finally {
      setCreatingPl(false)
    }
  }

  const handleDeletePlaylist = (pl: YouTubePlaylist) => {
    showConfirm({
      title: `Xóa playlist "${pl.title}"?`,
      message: 'Playlist sẽ bị xóa trên YouTube (các video bên trong vẫn được giữ lại).',
      confirmText: 'Xóa playlist',
      isDestructive: true,
      onConfirm: async () => {
        try {
          const token = await getValidGoogleToken()
          await youtubeApi.deletePlaylist(token, pl.id)
          await persistCache({
            ...cache,
            playlists: cache.playlists.filter((p) => p.id !== pl.id),
          })
          if (activePlaylist?.id === pl.id) {
            setActivePlaylist(null)
            setPlaylistVideos([])
          }
          addToast({ type: 'info', message: `Đã xóa playlist ${pl.title}` })
        } catch (err: any) {
          addToast({ type: 'error', title: 'Lỗi xóa playlist', message: err?.message || 'Thất bại' })
        }
      },
    })
  }

  const handleOpenPlaylist = async (pl: YouTubePlaylist) => {
    setActivePlaylist(pl)
    setLoadingPlVideos(true)
    try {
      const token = await getValidGoogleToken()
      const list = await youtubeApi.getPlaylistVideos(token, pl.id)
      setPlaylistVideos(list)
    } catch (err: any) {
      addToast({ type: 'error', title: 'Lỗi tải playlist', message: err?.message || 'Thất bại' })
    } finally {
      setLoadingPlVideos(false)
    }
  }

  const handleAddVideoToPlaylist = async (playlistId: string, video: YouTubeVideo) => {
    try {
      const token = await getValidGoogleToken()
      await youtubeApi.addVideoToPlaylist(token, playlistId, video.id)
      setAddToPlVideo(null)
      addToast({ type: 'success', message: `Đã thêm "${video.title}" vào playlist` })
    } catch (err: any) {
      addToast({ type: 'error', title: 'Lỗi thêm vào playlist', message: err?.message || 'Thất bại' })
    }
  }

  const handleExploreSearch = async (e?: React.FormEvent) => {
    e?.preventDefault()
    setLoadingExplore(true)
    try {
      let accessToken: string | undefined
      if (googleAuth?.accessToken) {
        accessToken = await getValidGoogleToken().catch(() => undefined)
      }
      const list = await youtubeApi.searchPublicVideos(
        exploreQuery,
        { accessToken, apiKey: youtubeApiKey },
        exploreOrder,
        24
      )
      setExploreVideos(list)
      const ts = await localDb.setCache('youtube', 'explore', list)
      setExploreSyncedAt(ts)
    } catch (err: any) {
      addToast({ type: 'error', title: 'Lỗi tìm kiếm YouTube', message: err?.message || 'Thất bại' })
    } finally {
      setLoadingExplore(false)
    }
  }

  if (!googleAuth && !youtubeApiKey) {
    return (
      <div className="flex-1 h-full flex items-center justify-center p-8 select-none">
        <div className="max-w-md w-full p-6 rounded-2xl glass-card text-center space-y-4">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-red-500/10 border border-red-500/20 flex items-center justify-center text-red-400">
            <YouTubeIcon size={28} />
          </div>
          <div className="space-y-1.5">
            <h3 className="text-base font-semibold text-[var(--text-primary)]">Chưa kết nối YouTube Studio</h3>
            <p className="text-xs text-[var(--text-secondary)]">
              Kết nối Google OAuth 2.0 (hoặc nhập YouTube API Key) trong Settings → Social Studio → YouTube để quản lý kênh, upload và playlists.
            </p>
          </div>
          <button
            onClick={() => openSettings('social')}
            className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-medium inline-flex items-center gap-2 transition-colors"
          >
            <Settings size={14} />
            <span>Mở Settings → Social Studio</span>
          </button>
        </div>
      </div>
    )
  }

  const totalViews = cache.channel?.viewCount || cache.videos.reduce((s, v) => s + v.viewCount, 0)

  return (
    <div className="flex-1 h-full overflow-y-auto p-6 space-y-6 animate-fade-in">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          {cache.channel && (
            <div className="px-3 py-1.5 rounded-xl glass-card text-xs font-medium text-[var(--text-primary)] flex items-center gap-2">
              {cache.channel.thumbnailUrl && (
                <img src={cache.channel.thumbnailUrl} alt="" className="w-5 h-5 rounded-full object-cover" />
              )}
              <span>{cache.channel.title}</span>
            </div>
          )}
          <button
            onClick={syncChannelData}
            disabled={syncing || !googleAuth}
            className="px-3.5 py-2 rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white text-xs font-medium flex items-center gap-2 transition-colors shadow-sm"
          >
            <RotateCw size={13} className={syncing ? 'animate-spin' : ''} />
            <span>{syncing ? 'Đang đồng bộ...' : 'Cập nhật'}</span>
          </button>
          <button
            onClick={() => openSettings('social')}
            className="px-3 py-2 rounded-xl bg-[var(--bg-elevated)] hover:bg-[var(--bg-card)] border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)] flex items-center gap-1.5"
          >
            <Settings size={13} />
            <span>Cấu hình YouTube</span>
          </button>
        </div>
        <div className="text-[11px] text-[var(--text-muted)]">
          DB local: <span className="font-mono text-[var(--text-secondary)]">{formatSyncedAt(cache.syncedAt)}</span>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl glass-card space-y-1">
          <div className="text-[11px] text-[var(--text-muted)] flex items-center justify-between">
            <span>Subscribers</span>
            <Users size={14} className="text-red-400" />
          </div>
          <div className="text-xl font-bold text-[var(--text-primary)]">
            {(cache.channel?.subscriberCount || 0).toLocaleString()}
          </div>
          <div className="text-[11px] text-[var(--text-secondary)] truncate">{cache.channel?.customUrl || 'YouTube Channel'}</div>
        </div>
        <div className="p-4 rounded-2xl glass-card space-y-1">
          <div className="text-[11px] text-[var(--text-muted)] flex items-center justify-between">
            <span>Video đã tải</span>
            <YouTubeIcon size={14} className="text-rose-400" />
          </div>
          <div className="text-xl font-bold text-[var(--text-primary)]">{cache.videos.length}</div>
          <div className="text-[11px] text-[var(--text-secondary)]">
            Tổng kênh: {(cache.channel?.videoCount || cache.videos.length).toLocaleString()}
          </div>
        </div>
        <div className="p-4 rounded-2xl glass-card space-y-1">
          <div className="text-[11px] text-[var(--text-muted)] flex items-center justify-between">
            <span>Tổng lượt xem</span>
            <Eye size={14} className="text-emerald-400" />
          </div>
          <div className="text-xl font-bold text-[var(--text-primary)]">{totalViews.toLocaleString()}</div>
          <div className="text-[11px] text-[var(--text-secondary)]">YouTube Statistics</div>
        </div>
        <div className="p-4 rounded-2xl glass-card space-y-1">
          <div className="text-[11px] text-[var(--text-muted)] flex items-center justify-between">
            <span>Playlists</span>
            <ListVideo size={14} className="text-sky-400" />
          </div>
          <div className="text-xl font-bold text-[var(--text-primary)]">{cache.playlists.length}</div>
          <div className="text-[11px] text-[var(--text-secondary)]">Danh sách phát kênh</div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border-subtle)] pb-3">
        {[
          { id: 'videos', label: 'Video của tôi', icon: YouTubeIcon, badge: cache.videos.length },
          { id: 'upload', label: 'Upload Video', icon: Upload },
          { id: 'playlists', label: 'Playlists', icon: ListVideo, badge: cache.playlists.length },
          { id: 'explore', label: 'Khám phá YouTube', icon: Compass },
        ].map((tab) => {
          const Icon = tab.icon
          const active = activeTab === tab.id
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as YtTab)}
              className={`px-3.5 py-2 rounded-xl text-xs font-medium flex items-center gap-2 transition-all ${
                active
                  ? 'bg-red-600 text-white shadow-sm'
                  : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Icon size={14} />
              <span>{tab.label}</span>
              {tab.badge !== undefined && (
                <span className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono ${active ? 'bg-white/20' : 'bg-[var(--bg-base)]'}`}>
                  {tab.badge}
                </span>
              )}
            </button>
          )
        })}
      </div>

      {/* Videos Tab */}
      {activeTab === 'videos' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[240px] max-w-md">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                type="text"
                placeholder="Tìm video theo tiêu đề, ID, tags..."
                value={videoSearch}
                onChange={(e) => setVideoSearch(e.target.value)}
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] focus:border-red-500 text-xs text-[var(--text-primary)] outline-none"
              />
            </div>
            <div className="flex items-center gap-1.5">
              {(['all', 'public', 'unlisted', 'private'] as YtFilter[]).map((f) => (
                <button
                  key={f}
                  onClick={() => setVideoFilter(f)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium capitalize ${
                    videoFilter === f
                      ? 'bg-red-500/20 text-red-400 border border-red-500/30'
                      : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>

          {filteredVideos.length === 0 ? (
            <div className="p-10 rounded-2xl glass-card text-center space-y-2">
              <p className="text-sm font-medium text-[var(--text-primary)]">
                {cache.videos.length === 0 ? 'Chưa có dữ liệu YouTube trong DB local' : 'Không tìm thấy video phù hợp'}
              </p>
              <p className="text-xs text-[var(--text-muted)]">
                Bấm nút "Cập nhật" để tải danh sách video từ kênh YouTube của bạn.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {filteredVideos.map((v) => (
                <div key={v.id} className="rounded-2xl glass-card overflow-hidden flex flex-col justify-between">
                  <div>
                    <div className="relative aspect-video bg-[var(--bg-base)]">
                      {v.thumbnailUrl ? (
                        <img src={v.thumbnailUrl} alt={v.title} className="w-full h-full object-cover" />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-[var(--text-muted)]">
                          <YouTubeIcon size={28} />
                        </div>
                      )}
                      <span className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-black/75 text-white text-[10px] font-mono">
                        {formatDuration(v.durationSec)}
                      </span>
                      <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full text-[10px] font-medium bg-black/75 text-white inline-flex items-center gap-1 capitalize">
                        {v.privacyStatus === 'private' ? <Lock size={10} /> : <Globe size={10} />}
                        {v.privacyStatus}
                      </span>
                    </div>
                    <div className="p-4 space-y-2">
                      <h4 className="text-xs font-semibold text-[var(--text-primary)] line-clamp-2">{v.title}</h4>
                      <div className="flex items-center gap-3 text-[11px] text-[var(--text-secondary)]">
                        <span className="inline-flex items-center gap-1"><Eye size={12} /> {v.viewCount.toLocaleString()}</span>
                        <span className="inline-flex items-center gap-1"><Heart size={12} /> {v.likeCount.toLocaleString()}</span>
                        <span className="font-mono text-[var(--text-muted)]">{v.id}</span>
                      </div>
                    </div>
                  </div>
                  <div className="px-4 py-2.5 border-t border-[var(--border-subtle)] bg-[var(--bg-base)]/40 flex items-center justify-between gap-1">
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => openExternalUrl(v.url)}
                        title="Mở trên YouTube"
                        className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-red-400"
                      >
                        <ExternalLink size={13} />
                      </button>
                      <button
                        onClick={async () => {
                          await copyToClipboard(v.url)
                          addToast({ type: 'success', message: 'Đã copy link YouTube' })
                        }}
                        title="Copy URL"
                        className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] text-[var(--text-secondary)]"
                      >
                        <Copy size={13} />
                      </button>
                      <button
                        onClick={async () => {
                          await copyToClipboard(`<iframe width="560" height="315" src="${v.embedUrl}" frameborder="0" allowfullscreen></iframe>`)
                          addToast({ type: 'success', message: 'Đã copy mã nhúng iframe' })
                        }}
                        title="Copy Embed"
                        className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] text-[var(--text-secondary)]"
                      >
                        <Code2 size={13} />
                      </button>
                      <button
                        onClick={() => setAddToPlVideo(v)}
                        title="Thêm vào playlist"
                        className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-sky-400"
                      >
                        <FolderPlus size={13} />
                      </button>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => openEditModal(v)}
                        title="Sửa video"
                        className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-amber-400"
                      >
                        <Edit2 size={13} />
                      </button>
                      <button
                        onClick={() => handleDeleteVideo(v)}
                        title="Xóa video"
                        className="p-1.5 rounded-lg hover:bg-rose-500/10 text-[var(--text-muted)] hover:text-rose-400"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Upload Tab */}
      {activeTab === 'upload' && (
        <form onSubmit={handleUploadSubmit} className="max-w-2xl p-6 rounded-2xl glass-card space-y-4">
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">Upload Video lên YouTube</h3>
          <div className="space-y-1.5">
            <label className="text-xs text-[var(--text-secondary)]">Chọn file video (MP4, MOV, MKV...)</label>
            <input
              type="file"
              accept="video/*"
              onChange={(e) => {
                const f = e.target.files?.[0] || null
                setSelectedFile(f)
                if (f && !upTitle.trim()) setUpTitle(f.name.replace(/\.[^.]+$/, ''))
              }}
              className="w-full text-xs text-[var(--text-secondary)] file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-red-600 file:text-white file:text-xs"
              required
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs text-[var(--text-secondary)]">Tiêu đề video</label>
            <input
              type="text"
              value={upTitle}
              onChange={(e) => setUpTitle(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] outline-none"
              required
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs text-[var(--text-secondary)]">Mô tả</label>
            <textarea
              rows={3}
              value={upDesc}
              onChange={(e) => setUpDesc(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] outline-none"
            />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs text-[var(--text-secondary)]">Tags (cách nhau dấu phẩy)</label>
              <input
                type="text"
                value={upTags}
                onChange={(e) => setUpTags(e.target.value)}
                placeholder="tutorial, tech, seo"
                className="w-full px-3 py-2 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] outline-none"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs text-[var(--text-secondary)]">Chế độ hiển thị</label>
              <select
                value={upPrivacy}
                onChange={(e) => setUpPrivacy(e.target.value as any)}
                className="w-full px-3 py-2 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] outline-none"
              >
                <option value="private">Private (Riêng tư)</option>
                <option value="unlisted">Unlisted (Không công khai)</option>
                <option value="public">Public (Công khai)</option>
              </select>
            </div>
          </div>
          <button
            type="submit"
            disabled={uploading || !selectedFile || !upTitle.trim()}
            className="w-full py-2.5 rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white text-xs font-medium flex items-center justify-center gap-2"
          >
            {uploading ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
            <span>{uploading ? uploadStage || 'Đang upload...' : 'Upload lên YouTube'}</span>
          </button>
        </form>
      )}

      {/* Playlists Tab */}
      {activeTab === 'playlists' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form onSubmit={handleCreatePlaylist} className="p-5 rounded-2xl glass-card space-y-3 h-fit">
            <h3 className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-2">
              <Plus size={14} className="text-red-400" />
              <span>Tạo Playlist YouTube</span>
            </h3>
            <input
              type="text"
              value={newPlTitle}
              onChange={(e) => setNewPlTitle(e.target.value)}
              placeholder="Tên playlist..."
              className="w-full px-3 py-2 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] outline-none"
              required
            />
            <textarea
              rows={2}
              value={newPlDesc}
              onChange={(e) => setNewPlDesc(e.target.value)}
              placeholder="Mô tả..."
              className="w-full px-3 py-2 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] outline-none"
            />
            <select
              value={newPlPrivacy}
              onChange={(e) => setNewPlPrivacy(e.target.value as any)}
              className="w-full px-3 py-2 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] outline-none"
            >
              <option value="public">Public</option>
              <option value="unlisted">Unlisted</option>
              <option value="private">Private</option>
            </select>
            <button
              type="submit"
              disabled={creatingPl || !newPlTitle.trim()}
              className="w-full py-2 rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white text-xs font-medium"
            >
              {creatingPl ? 'Đang tạo...' : 'Tạo Playlist'}
            </button>
          </form>

          <div className="lg:col-span-2 space-y-3">
            {cache.playlists.map((pl) => (
              <div
                key={pl.id}
                onClick={() => handleOpenPlaylist(pl)}
                className={`p-4 rounded-2xl glass-card cursor-pointer flex items-center justify-between gap-3 ${
                  activePlaylist?.id === pl.id ? 'border border-red-500/40' : ''
                }`}
              >
                <div className="min-w-0">
                  <h4 className="text-xs font-semibold text-[var(--text-primary)] truncate">{pl.title}</h4>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    {pl.itemCount} videos • {pl.privacyStatus} • {pl.id}
                  </p>
                </div>
                <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                  <button
                    onClick={() => openExternalUrl(pl.url)}
                    className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] text-[var(--text-secondary)]"
                  >
                    <ExternalLink size={13} />
                  </button>
                  <button
                    onClick={() => handleDeletePlaylist(pl)}
                    className="p-1.5 rounded-lg hover:bg-rose-500/10 text-[var(--text-muted)] hover:text-rose-400"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            ))}

            {activePlaylist && (
              <div className="p-4 rounded-2xl glass-card space-y-3">
                <h4 className="text-xs font-semibold text-[var(--text-primary)]">
                  Video trong "{activePlaylist.title}"
                </h4>
                {loadingPlVideos ? (
                  <div className="text-xs text-[var(--text-muted)] flex items-center gap-2">
                    <Loader2 size={14} className="animate-spin" /> Đang tải...
                  </div>
                ) : playlistVideos.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)]">Chưa có video nào trong playlist.</p>
                ) : (
                  <div className="space-y-2">
                    {playlistVideos.map((pv) => (
                      <div key={pv.id} className="p-2.5 rounded-xl bg-[var(--bg-base)] flex items-center justify-between gap-2">
                        <span className="text-xs text-[var(--text-primary)] truncate">{pv.title}</span>
                        <button
                          onClick={() => openExternalUrl(pv.url)}
                          className="text-[11px] text-red-400 hover:underline shrink-0"
                        >
                          Mở
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Explore Tab */}
      {activeTab === 'explore' && (
        <div className="space-y-4">
          <form onSubmit={handleExploreSearch} className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={exploreQuery}
              onChange={(e) => setExploreQuery(e.target.value)}
              placeholder="Tìm video công khai trên YouTube..."
              className="flex-1 min-w-[220px] px-3 py-2 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] outline-none"
            />
            <select
              value={exploreOrder}
              onChange={(e) => setExploreOrder(e.target.value as any)}
              className="px-3 py-2 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] outline-none"
            >
              <option value="relevance">Liên quan nhất</option>
              <option value="viewCount">Nhiều lượt xem</option>
              <option value="date">Mới nhất</option>
              <option value="rating">Đánh giá cao</option>
            </select>
            <button
              type="submit"
              disabled={loadingExplore}
              className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-medium flex items-center gap-2"
            >
              {loadingExplore ? <Loader2 size={14} className="animate-spin" /> : <Search size={14} />}
              <span>Tìm kiếm</span>
            </button>
            {exploreSyncedAt && (
              <span className="text-[11px] text-[var(--text-muted)]">Cache: {formatSyncedAt(exploreSyncedAt)}</span>
            )}
          </form>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {exploreVideos.map((v) => (
              <div key={v.id} className="rounded-2xl glass-card overflow-hidden">
                <div className="relative aspect-video bg-[var(--bg-base)]">
                  {v.thumbnailUrl && <img src={v.thumbnailUrl} alt={v.title} className="w-full h-full object-cover" />}
                  <span className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-black/75 text-white text-[10px] font-mono">
                    {formatDuration(v.durationSec)}
                  </span>
                </div>
                <div className="p-3.5 space-y-2">
                  <h4 className="text-xs font-semibold text-[var(--text-primary)] line-clamp-2">{v.title}</h4>
                  <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
                    <span>{v.viewCount.toLocaleString()} views</span>
                    <button onClick={() => openExternalUrl(v.url)} className="text-red-400 hover:underline">
                      Xem video
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Edit Modal */}
      {editingVideo && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form onSubmit={handleSaveEdit} className="w-full max-w-lg p-6 rounded-2xl glass-card bg-[var(--bg-card)] space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">Chỉnh sửa video YouTube</h3>
              <button type="button" onClick={() => setEditingVideo(null)} className="p-1 text-[var(--text-muted)]">
                <X size={16} />
              </button>
            </div>
            <input
              type="text"
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] outline-none"
              required
            />
            <textarea
              rows={3}
              value={editDesc}
              onChange={(e) => setEditDesc(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] outline-none"
            />
            <div className="grid grid-cols-2 gap-3">
              <input
                type="text"
                value={editTags}
                onChange={(e) => setEditTags(e.target.value)}
                placeholder="Tags..."
                className="w-full px-3 py-2 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] outline-none"
              />
              <select
                value={editPrivacy}
                onChange={(e) => setEditPrivacy(e.target.value as any)}
                className="w-full px-3 py-2 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] outline-none"
              >
                <option value="public">Public</option>
                <option value="unlisted">Unlisted</option>
                <option value="private">Private</option>
              </select>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEditingVideo(null)} className="px-4 py-2 rounded-xl bg-[var(--bg-elevated)] text-xs">
                Hủy
              </button>
              <button type="submit" disabled={savingEdit} className="px-4 py-2 rounded-xl bg-red-600 text-white text-xs font-medium">
                {savingEdit ? 'Đang lưu...' : 'Lưu thay đổi'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add to Playlist Modal */}
      {addToPlVideo && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md p-5 rounded-2xl glass-card bg-[var(--bg-card)] space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">Thêm vào Playlist</h3>
              <button onClick={() => setAddToPlVideo(null)} className="p-1 text-[var(--text-muted)]">
                <X size={16} />
              </button>
            </div>
            {cache.playlists.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">Chưa có playlist nào. Hãy tạo ở tab Playlists.</p>
            ) : (
              <div className="space-y-2 max-h-64 overflow-y-auto">
                {cache.playlists.map((pl) => (
                  <button
                    key={pl.id}
                    onClick={() => handleAddVideoToPlaylist(pl.id, addToPlVideo)}
                    className="w-full p-3 rounded-xl bg-[var(--bg-base)] hover:bg-[var(--bg-elevated)] text-left flex items-center justify-between text-xs text-[var(--text-primary)]"
                  >
                    <span className="truncate">{pl.title}</span>
                    <span className="text-[11px] text-red-400">+ Thêm</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
