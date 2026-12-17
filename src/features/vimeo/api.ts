import { http, universalFetch, isTauri } from '../../lib/http'
import { VimeoAlbum, VimeoVideo } from '../../types'

const VIMEO_API = 'https://api.vimeo.com'
const VIMEO_ACCEPT = 'application/vnd.vimeo.*+json;version=3.4'

function vimeoHeaders(token: string, extra: Record<string, string> = {}) {
  return {
    Authorization: `bearer ${token.trim()}`,
    Accept: VIMEO_ACCEPT,
    ...extra,
  }
}

async function parseVimeo(res: Response, fallback: string): Promise<any> {
  if (res.status === 204) return { success: true }
  const data = await res.json().catch(() => ({}))
  if (!res.ok || data?.error) {
    throw new Error(data?.developer_message || data?.error || `${fallback} (${res.status})`)
  }
  return data
}

function extractId(uri?: string): string {
  if (!uri) return ''
  const parts = uri.split('/').filter(Boolean)
  return parts[parts.length - 1] || ''
}

function mapVimeoVideo(raw: any): VimeoVideo {
  const uri = String(raw.uri || '')
  const id = extractId(uri)
  const sizes: any[] = raw.pictures?.sizes || []
  const thumb = sizes[2]?.link || sizes[1]?.link || sizes[0]?.link || raw.pictures?.base_link
  return {
    id,
    uri,
    title: raw.name || 'Untitled Video',
    description: raw.description || '',
    privacyView: raw.privacy?.view || 'anybody',
    status: raw.transcode?.status || raw.status || 'available',
    duration: Number(raw.duration || 0),
    plays: Number(raw.stats?.plays || 0),
    likes: Number(raw.metadata?.connections?.likes?.total || 0),
    thumbnailUrl: thumb,
    url: raw.link || `https://vimeo.com/${id}`,
    embedUrl: raw.player_embed_url || `https://player.vimeo.com/video/${id}`,
    createdTime: raw.created_time,
  }
}

function mapVimeoAlbum(raw: any): VimeoAlbum {
  const uri = String(raw.uri || '')
  const id = extractId(uri)
  return {
    id,
    uri,
    name: raw.name || 'Untitled Showcase',
    description: raw.description || '',
    videosTotal: Number(raw.metadata?.connections?.videos?.total || 0),
    privacyView: raw.privacy?.view || 'anybody',
    url: raw.link || `https://vimeo.com/showcase/${id}`,
  }
}

export interface VimeoProfileInfo {
  userId: string
  userName: string
  accountType: string
  followers: number
  videosTotal: number
  url?: string
}

export const vimeoApi = {
  getProfile: async (token: string): Promise<VimeoProfileInfo> => {
    const res = await http.get(`${VIMEO_API}/me`, vimeoHeaders(token))
    const d = await parseVimeo(res, 'Không thể xác thực Vimeo Token')
    return {
      userId: extractId(d.uri),
      userName: d.name || 'Vimeo User',
      accountType: d.account || 'basic',
      followers: Number(d.metadata?.connections?.followers?.total || 0),
      videosTotal: Number(d.metadata?.connections?.videos?.total || 0),
      url: d.link,
    }
  },

  getMyVideos: async (token: string, perPage = 50): Promise<VimeoVideo[]> => {
    const res = await http.get(
      `${VIMEO_API}/me/videos?per_page=${perPage}&sort=date`,
      vimeoHeaders(token)
    )
    const data = await parseVimeo(res, 'Không thể tải danh sách video Vimeo')
    return (Array.isArray(data.data) ? data.data : []).map(mapVimeoVideo)
  },

  updateVideo: async (
    token: string,
    videoId: string,
    updates: { name?: string; description?: string; privacyView?: string }
  ): Promise<VimeoVideo> => {
    const body: Record<string, any> = {}
    if (updates.name !== undefined) body.name = updates.name
    if (updates.description !== undefined) body.description = updates.description
    if (updates.privacyView !== undefined) body.privacy = { view: updates.privacyView }

    const res = await http.patch(`${VIMEO_API}/videos/${videoId}`, body, vimeoHeaders(token))
    const data = await parseVimeo(res, 'Lỗi cập nhật video Vimeo')
    return mapVimeoVideo(data)
  },

  deleteVideo: async (token: string, videoId: string): Promise<boolean> => {
    const res = await http.delete(`${VIMEO_API}/videos/${videoId}`, undefined, vimeoHeaders(token))
    await parseVimeo(res, 'Lỗi xóa video Vimeo')
    return true
  },

  pullVideoFromUrl: async (
    token: string,
    payload: { link: string; name: string; description?: string; privacyView: string }
  ): Promise<VimeoVideo> => {
    const res = await http.post(
      `${VIMEO_API}/me/videos`,
      {
        upload: { approach: 'pull', link: payload.link },
        name: payload.name,
        description: payload.description || '',
        privacy: { view: payload.privacyView },
      },
      vimeoHeaders(token)
    )
    const data = await parseVimeo(res, 'Lỗi import video từ URL lên Vimeo')
    return mapVimeoVideo(data)
  },

  uploadLocalFile: async (
    token: string,
    file: File,
    payload: { name: string; description?: string; privacyView: string },
    onStage?: (stage: 'ticket' | 'uploading') => void
  ): Promise<VimeoVideo> => {
    onStage?.('ticket')
    const initRes = await http.post(
      `${VIMEO_API}/me/videos`,
      {
        upload: { approach: 'tus', size: file.size },
        name: payload.name,
        description: payload.description || '',
        privacy: { view: payload.privacyView },
      },
      vimeoHeaders(token)
    )
    const ticket = await parseVimeo(initRes, 'Không khởi tạo được TUS upload Vimeo')
    const uploadLink: string | undefined = ticket.upload?.upload_link
    if (!uploadLink) {
      throw new Error('Vimeo không trả về upload_link (kiểm tra scope Upload của Token).')
    }

    onStage?.('uploading')
    const binary = new Uint8Array(await file.arrayBuffer())
    const headers = {
      'Tus-Resumable': '1.0.0',
      'Upload-Offset': '0',
      'Content-Type': 'application/offset+octet-stream',
    }
    const patchRes = await (isTauri()
      ? universalFetch(uploadLink, { method: 'PATCH', headers, body: binary as any })
      : http.patch(uploadLink, binary, headers))

    if (!patchRes.ok && patchRes.status !== 204) {
      throw new Error(`Upload TUS thất bại (${patchRes.status})`)
    }
    return mapVimeoVideo(ticket)
  },

  getAlbums: async (token: string): Promise<VimeoAlbum[]> => {
    const res = await http.get(`${VIMEO_API}/me/albums?per_page=50`, vimeoHeaders(token))
    const data = await parseVimeo(res, 'Không thể tải Vimeo Showcases')
    return (Array.isArray(data.data) ? data.data : []).map(mapVimeoAlbum)
  },

  createAlbum: async (
    token: string,
    payload: { name: string; description?: string; privacy?: string }
  ): Promise<VimeoAlbum> => {
    const res = await http.post(
      `${VIMEO_API}/me/albums`,
      {
        name: payload.name,
        description: payload.description || '',
        privacy: payload.privacy || 'anybody',
      },
      vimeoHeaders(token)
    )
    const data = await parseVimeo(res, 'Lỗi tạo Showcase Vimeo')
    return mapVimeoAlbum(data)
  },

  deleteAlbum: async (token: string, albumId: string): Promise<boolean> => {
    const res = await http.delete(`${VIMEO_API}/me/albums/${albumId}`, undefined, vimeoHeaders(token))
    await parseVimeo(res, 'Lỗi xóa Showcase Vimeo')
    return true
  },

  getAlbumVideos: async (token: string, albumId: string): Promise<VimeoVideo[]> => {
    const res = await http.get(
      `${VIMEO_API}/me/albums/${albumId}/videos?per_page=50`,
      vimeoHeaders(token)
    )
    const data = await parseVimeo(res, 'Lỗi tải video trong Showcase')
    return (Array.isArray(data.data) ? data.data : []).map(mapVimeoVideo)
  },

  addVideoToAlbum: async (token: string, albumId: string, videoId: string): Promise<boolean> => {
    const res = await http.put(
      `${VIMEO_API}/me/albums/${albumId}/videos/${videoId}`,
      undefined,
      vimeoHeaders(token)
    )
    await parseVimeo(res, 'Lỗi thêm video vào Showcase')
    return true
  },

  searchPublicVideos: async (
    token: string,
    query: string,
    sort: 'relevant' | 'date' | 'plays' | 'likes' = 'relevant'
  ): Promise<VimeoVideo[]> => {
    const params = new URLSearchParams({
      query: query.trim() || 'design',
      sort,
      per_page: '24',
    })
    const res = await http.get(`${VIMEO_API}/videos?${params.toString()}`, vimeoHeaders(token))
    const data = await parseVimeo(res, 'Lỗi tìm kiếm Vimeo')
    return (Array.isArray(data.data) ? data.data : []).map(mapVimeoVideo)
  },
}
