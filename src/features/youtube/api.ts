import { http, universalFetch, isTauri } from '../../lib/http'
import { YouTubeChannel, YouTubePlaylist, YouTubeVideo } from '../../types'

const YT_BASE = 'https://www.googleapis.com/youtube/v3'
const YT_UPLOAD = 'https://www.googleapis.com/upload/youtube/v3/videos'

function parseIsoDuration(iso?: string): number {
  if (!iso) return 0
  const m = iso.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/)
  if (!m) return 0
  return Number(m[1] || 0) * 3600 + Number(m[2] || 0) * 60 + Number(m[3] || 0)
}

function extractYtError(data: any, status: number, fallback: string): string {
  const rawMsg = data?.error?.message || data?.message || `${fallback} (${status})`
  if (status === 403 && /insufficient|scope|permission/i.test(rawMsg)) {
    return `${rawMsg} — Hãy vào Settings → Social Studio → YouTube và bấm "Cấp quyền YouTube (Google OAuth)" để cập nhật scope.`
  }
  return rawMsg
}

async function parseYtJson(res: Response, fallback: string): Promise<any> {
  if (res.status === 204) return { success: true }
  const data = await res.json().catch(() => ({}))
  if (!res.ok || data?.error) {
    throw new Error(extractYtError(data, res.status, fallback))
  }
  return data
}

function mapYtVideo(raw: any): YouTubeVideo {
  const id = String(typeof raw.id === 'object' ? raw.id.videoId : raw.id || '')
  const sn = raw.snippet || {}
  const st = raw.statistics || {}
  const status = raw.status || {}
  const cd = raw.contentDetails || {}
  const thumb =
    sn.thumbnails?.medium?.url ||
    sn.thumbnails?.high?.url ||
    sn.thumbnails?.default?.url ||
    undefined

  return {
    id,
    title: sn.title || 'Untitled Video',
    description: sn.description || '',
    tags: Array.isArray(sn.tags) ? sn.tags : [],
    categoryId: sn.categoryId || '22',
    privacyStatus: (status.privacyStatus as YouTubeVideo['privacyStatus']) || 'public',
    durationSec: parseIsoDuration(cd.duration),
    viewCount: Number(st.viewCount || 0),
    likeCount: Number(st.likeCount || 0),
    commentCount: Number(st.commentCount || 0),
    thumbnailUrl: thumb,
    publishedAt: sn.publishedAt,
    url: `https://www.youtube.com/watch?v=${id}`,
    embedUrl: `https://www.youtube.com/embed/${id}`,
  }
}

function mapYtPlaylist(raw: any): YouTubePlaylist {
  const id = String(raw.id || '')
  const sn = raw.snippet || {}
  const status = raw.status || {}
  const cd = raw.contentDetails || {}
  return {
    id,
    title: sn.title || 'Untitled Playlist',
    description: sn.description || '',
    privacyStatus: (status.privacyStatus as YouTubePlaylist['privacyStatus']) || 'public',
    itemCount: Number(cd.itemCount || 0),
    thumbnailUrl: sn.thumbnails?.medium?.url || sn.thumbnails?.default?.url,
    url: `https://www.youtube.com/playlist?list=${id}`,
  }
}

export const youtubeApi = {
  getMyChannel: async (accessToken: string): Promise<YouTubeChannel> => {
    const res = await http.get(
      `${YT_BASE}/channels?part=snippet,statistics,contentDetails&mine=true`,
      { Authorization: `Bearer ${accessToken}` }
    )
    const data = await parseYtJson(res, 'Không thể tải thông tin kênh YouTube')
    const ch = data.items?.[0]
    if (!ch) {
      throw new Error('Tài khoản Google này chưa có kênh YouTube.')
    }
    return {
      id: ch.id,
      title: ch.snippet?.title || 'YouTube Channel',
      customUrl: ch.snippet?.customUrl,
      thumbnailUrl: ch.snippet?.thumbnails?.medium?.url || ch.snippet?.thumbnails?.default?.url,
      subscriberCount: Number(ch.statistics?.subscriberCount || 0),
      videoCount: Number(ch.statistics?.videoCount || 0),
      viewCount: Number(ch.statistics?.viewCount || 0),
      uploadsPlaylistId: ch.contentDetails?.relatedPlaylists?.uploads,
    }
  },

  getVideosByIds: async (
    ids: string[],
    auth: { accessToken?: string; apiKey?: string | null }
  ): Promise<YouTubeVideo[]> => {
    if (ids.length === 0) return []
    const params = new URLSearchParams({
      part: 'snippet,statistics,status,contentDetails',
      id: ids.slice(0, 50).join(','),
    })
    const headers: Record<string, string> = {}
    if (auth.accessToken) headers.Authorization = `Bearer ${auth.accessToken}`
    else if (auth.apiKey) params.set('key', auth.apiKey)

    const res = await http.get(`${YT_BASE}/videos?${params.toString()}`, headers)
    const data = await parseYtJson(res, 'Không thể tải chi tiết video YouTube')
    return (data.items || []).map(mapYtVideo)
  },

  getMyVideos: async (
    accessToken: string,
    uploadsPlaylistId?: string,
    maxResults = 50
  ): Promise<YouTubeVideo[]> => {
    if (!uploadsPlaylistId) return []
    const plRes = await http.get(
      `${YT_BASE}/playlistItems?part=contentDetails&playlistId=${encodeURIComponent(uploadsPlaylistId)}&maxResults=${maxResults}`,
      { Authorization: `Bearer ${accessToken}` }
    )
    const plData = await parseYtJson(plRes, 'Không thể tải danh sách video YouTube')
    const ids = (plData.items || [])
      .map((item: any) => item.contentDetails?.videoId)
      .filter(Boolean) as string[]
    return youtubeApi.getVideosByIds(ids, { accessToken })
  },

  updateVideo: async (
    accessToken: string,
    videoId: string,
    updates: {
      title: string
      description: string
      tags?: string[]
      categoryId?: string
      privacyStatus: 'public' | 'unlisted' | 'private'
    }
  ): Promise<YouTubeVideo> => {
    const body = {
      id: videoId,
      snippet: {
        title: updates.title,
        description: updates.description,
        categoryId: updates.categoryId || '22',
        ...(updates.tags ? { tags: updates.tags } : {}),
      },
      status: {
        privacyStatus: updates.privacyStatus,
      },
    }
    const res = await http.put(`${YT_BASE}/videos?part=snippet,status`, body, {
      Authorization: `Bearer ${accessToken}`,
    })
    const data = await parseYtJson(res, 'Lỗi cập nhật video YouTube')
    return mapYtVideo(data)
  },

  deleteVideo: async (accessToken: string, videoId: string): Promise<boolean> => {
    const res = await http.delete(`${YT_BASE}/videos?id=${encodeURIComponent(videoId)}`, undefined, {
      Authorization: `Bearer ${accessToken}`,
    })
    await parseYtJson(res, 'Lỗi xóa video YouTube')
    return true
  },

  uploadVideo: async (
    accessToken: string,
    file: File,
    metadata: {
      title: string
      description?: string
      tags?: string[]
      categoryId?: string
      privacyStatus: 'public' | 'unlisted' | 'private'
    },
    onStage?: (stage: 'init' | 'uploading') => void
  ): Promise<YouTubeVideo> => {
    onStage?.('init')
    const initRes = await http.post(
      `${YT_UPLOAD}?uploadType=resumable&part=snippet,status`,
      {
        snippet: {
          title: metadata.title,
          description: metadata.description || '',
          categoryId: metadata.categoryId || '22',
          ...(metadata.tags && metadata.tags.length > 0 ? { tags: metadata.tags } : {}),
        },
        status: {
          privacyStatus: metadata.privacyStatus,
        },
      },
      {
        Authorization: `Bearer ${accessToken}`,
        'X-Upload-Content-Length': String(file.size),
        'X-Upload-Content-Type': file.type || 'video/mp4',
      }
    )

    if (!initRes.ok) {
      const errData = await initRes.json().catch(() => ({}))
      throw new Error(extractYtError(errData, initRes.status, 'Không khởi tạo được phiên upload YouTube'))
    }

    const uploadUrl = initRes.headers.get('location') || initRes.headers.get('Location')
    if (!uploadUrl) {
      throw new Error('YouTube không trả về Location upload URL.')
    }

    onStage?.('uploading')
    const binary = new Uint8Array(await file.arrayBuffer())
    const upRes = await (isTauri()
      ? universalFetch(uploadUrl, {
          method: 'PUT',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': file.type || 'video/mp4',
          },
          body: binary as any,
        })
      : http.put(uploadUrl, binary, {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': file.type || 'video/mp4',
        }))

    const data = await parseYtJson(upRes, 'Upload video lên YouTube thất bại')
    return mapYtVideo(data)
  },

  getMyPlaylists: async (accessToken: string): Promise<YouTubePlaylist[]> => {
    const res = await http.get(
      `${YT_BASE}/playlists?part=snippet,status,contentDetails&mine=true&maxResults=50`,
      { Authorization: `Bearer ${accessToken}` }
    )
    const data = await parseYtJson(res, 'Không thể tải playlists YouTube')
    return (data.items || []).map(mapYtPlaylist)
  },

  createPlaylist: async (
    accessToken: string,
    payload: { title: string; description?: string; privacyStatus: 'public' | 'unlisted' | 'private' }
  ): Promise<YouTubePlaylist> => {
    const res = await http.post(
      `${YT_BASE}/playlists?part=snippet,status,contentDetails`,
      {
        snippet: {
          title: payload.title,
          description: payload.description || '',
        },
        status: {
          privacyStatus: payload.privacyStatus,
        },
      },
      { Authorization: `Bearer ${accessToken}` }
    )
    const data = await parseYtJson(res, 'Lỗi tạo playlist YouTube')
    return mapYtPlaylist(data)
  },

  deletePlaylist: async (accessToken: string, playlistId: string): Promise<boolean> => {
    const res = await http.delete(
      `${YT_BASE}/playlists?id=${encodeURIComponent(playlistId)}`,
      undefined,
      { Authorization: `Bearer ${accessToken}` }
    )
    await parseYtJson(res, 'Lỗi xóa playlist YouTube')
    return true
  },

  getPlaylistVideos: async (accessToken: string, playlistId: string): Promise<YouTubeVideo[]> => {
    const res = await http.get(
      `${YT_BASE}/playlistItems?part=contentDetails&playlistId=${encodeURIComponent(playlistId)}&maxResults=50`,
      { Authorization: `Bearer ${accessToken}` }
    )
    const data = await parseYtJson(res, 'Lỗi tải video trong playlist YouTube')
    const ids = (data.items || [])
      .map((item: any) => item.contentDetails?.videoId)
      .filter(Boolean) as string[]
    return youtubeApi.getVideosByIds(ids, { accessToken })
  },

  addVideoToPlaylist: async (
    accessToken: string,
    playlistId: string,
    videoId: string
  ): Promise<boolean> => {
    const res = await http.post(
      `${YT_BASE}/playlistItems?part=snippet`,
      {
        snippet: {
          playlistId,
          resourceId: {
            kind: 'youtube#video',
            videoId,
          },
        },
      },
      { Authorization: `Bearer ${accessToken}` }
    )
    await parseYtJson(res, 'Lỗi thêm video vào playlist')
    return true
  },

  searchPublicVideos: async (
    query: string,
    auth: { accessToken?: string; apiKey?: string | null },
    order: 'relevance' | 'date' | 'viewCount' | 'rating' = 'relevance',
    maxResults = 25
  ): Promise<YouTubeVideo[]> => {
    const params = new URLSearchParams({
      part: 'snippet',
      type: 'video',
      q: query.trim() || 'trending technology',
      order,
      maxResults: String(maxResults),
    })
    const headers: Record<string, string> = {}
    if (auth.apiKey) params.set('key', auth.apiKey)
    else if (auth.accessToken) headers.Authorization = `Bearer ${auth.accessToken}`
    else throw new Error('Cần Google OAuth hoặc YouTube API Key để tìm kiếm.')

    const res = await http.get(`${YT_BASE}/search?${params.toString()}`, headers)
    const data = await parseYtJson(res, 'Lỗi tìm kiếm YouTube')
    const ids = (data.items || []).map((i: any) => i.id?.videoId).filter(Boolean) as string[]
    if (ids.length === 0) return []
    return youtubeApi.getVideosByIds(ids, auth)
  },
}
