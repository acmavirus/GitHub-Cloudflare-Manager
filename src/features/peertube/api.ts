import { http } from '../../lib/http'
import { PeerTubeAccount, PeerTubePlaylist, PeerTubeVideo } from '../../types'

export function normalizePeerTubeInstance(raw: string): string {
  let clean = raw.trim().replace(/\/+$/, '')
  if (!/^https?:\/\//i.test(clean)) clean = `https://${clean}`
  return clean
}

async function parsePt(res: Response, fallback: string): Promise<any> {
  if (res.status === 204) return { success: true }
  const data = await res.json().catch(() => ({}))
  if (!res.ok || data?.error) {
    throw new Error(data?.detail || data?.error_description || data?.error || `${fallback} (${res.status})`)
  }
  return data
}

function mapPtVideo(raw: any, baseUrl: string): PeerTubeVideo {
  const uuid = String(raw.uuid || raw.id || '')
  const thumbPath = raw.thumbnailPath || raw.previewPath
  return {
    id: Number(raw.id || 0),
    uuid,
    title: raw.name || 'Untitled Video',
    description: raw.description || '',
    privacyId: Number(raw.privacy?.id || 1),
    privacyLabel: raw.privacy?.label || 'Public',
    duration: Number(raw.duration || 0),
    views: Number(raw.views || 0),
    likes: Number(raw.likes || 0),
    thumbnailUrl: thumbPath ? `${baseUrl}${thumbPath}` : undefined,
    url: raw.url || `${baseUrl}/w/${uuid}`,
    embedUrl: raw.embedUrl || `${baseUrl}/videos/embed/${uuid}`,
    publishedAt: raw.publishedAt || raw.createdAt,
  }
}

function mapPtPlaylist(raw: any, baseUrl: string): PeerTubePlaylist {
  const uuid = String(raw.uuid || raw.id || '')
  return {
    id: Number(raw.id || 0),
    uuid,
    displayName: raw.displayName || 'Untitled Playlist',
    description: raw.description || '',
    videosLength: Number(raw.videosLength || 0),
    privacyId: Number(raw.privacy?.id || 1),
    thumbnailUrl: raw.thumbnailPath ? `${baseUrl}${raw.thumbnailPath}` : undefined,
    url: `${baseUrl}/w/p/${uuid}`,
  }
}

export const peertubeApi = {
  authenticate: async (params: {
    instanceUrl: string
    username?: string
    password?: string
    accessToken?: string
  }): Promise<{
    instanceUrl: string
    accessToken: string
    refreshToken?: string
    expiresAt?: number
    channelId?: number
    channelName?: string
    username?: string
  }> => {
    const base = normalizePeerTubeInstance(params.instanceUrl)
    let accessToken = params.accessToken?.trim() || ''
    let refreshToken: string | undefined
    let expiresAt: number | undefined

    if (!accessToken) {
      if (!params.username?.trim() || !params.password) {
        throw new Error('Nhập Username & Password hoặc Access Token PeerTube.')
      }
      const clientRes = await http.get(`${base}/api/v1/oauth-clients/local`)
      const client = await parsePt(clientRes, 'Không lấy được OAuth client từ instance PeerTube')
      const tokenBody = new URLSearchParams({
        client_id: client.client_id,
        client_secret: client.client_secret,
        grant_type: 'password',
        response_type: 'code',
        username: params.username.trim(),
        password: params.password,
      }).toString()
      const tokenRes = await http.post(`${base}/api/v1/users/token`, tokenBody, {
        'Content-Type': 'application/x-www-form-urlencoded',
      })
      const tData = await parsePt(tokenRes, 'Đăng nhập PeerTube thất bại')
      accessToken = tData.access_token
      refreshToken = tData.refresh_token
      expiresAt = Date.now() + (Number(tData.expires_in) || 86400) * 1000
    }

    const meRes = await http.get(`${base}/api/v1/users/me`, {
      Authorization: `Bearer ${accessToken}`,
    })
    const me = await parsePt(meRes, 'Không xác thực được tài khoản PeerTube')
    const ch = Array.isArray(me.videoChannels) ? me.videoChannels[0] : null
    return {
      instanceUrl: base,
      accessToken,
      refreshToken,
      expiresAt,
      channelId: ch?.id,
      channelName: ch?.displayName || ch?.name,
      username: me.username || params.username,
    }
  },

  getMyVideos: async (account: PeerTubeAccount, count = 50): Promise<PeerTubeVideo[]> => {
    const base = normalizePeerTubeInstance(account.instanceUrl)
    const res = await http.get(`${base}/api/v1/users/me/videos?count=${count}&sort=-createdAt`, {
      Authorization: `Bearer ${account.accessToken}`,
    })
    const data = await parsePt(res, 'Không thể tải video PeerTube')
    return (Array.isArray(data.data) ? data.data : []).map((v: any) => mapPtVideo(v, base))
  },

  updateVideo: async (
    account: PeerTubeAccount,
    videoId: number,
    updates: { name?: string; description?: string; privacy?: number }
  ): Promise<boolean> => {
    const base = normalizePeerTubeInstance(account.instanceUrl)
    const res = await http.put(`${base}/api/v1/videos/${videoId}`, updates, {
      Authorization: `Bearer ${account.accessToken}`,
    })
    await parsePt(res, 'Lỗi cập nhật video PeerTube')
    return true
  },

  deleteVideo: async (account: PeerTubeAccount, videoId: number): Promise<boolean> => {
    const base = normalizePeerTubeInstance(account.instanceUrl)
    const res = await http.delete(`${base}/api/v1/videos/${videoId}`, undefined, {
      Authorization: `Bearer ${account.accessToken}`,
    })
    await parsePt(res, 'Lỗi xóa video PeerTube')
    return true
  },

  uploadLocalFile: async (
    account: PeerTubeAccount,
    file: File,
    payload: { name: string; description?: string; privacy: number }
  ): Promise<any> => {
    const base = normalizePeerTubeInstance(account.instanceUrl)
    if (!account.channelId) throw new Error('Không tìm thấy channelId trên tài khoản PeerTube.')
    const form = new FormData()
    form.append('videofile', file)
    form.append('channelId', String(account.channelId))
    form.append('name', payload.name)
    form.append('privacy', String(payload.privacy))
    if (payload.description?.trim()) form.append('description', payload.description.trim())

    const res = await http.post(`${base}/api/v1/videos/upload`, form, {
      Authorization: `Bearer ${account.accessToken}`,
    })
    return parsePt(res, 'Upload file PeerTube thất bại')
  },

  importFromUrl: async (
    account: PeerTubeAccount,
    payload: { targetUrl: string; name: string; description?: string; privacy: number }
  ): Promise<any> => {
    const base = normalizePeerTubeInstance(account.instanceUrl)
    if (!account.channelId) throw new Error('Không tìm thấy channelId trên tài khoản PeerTube.')
    const res = await http.post(
      `${base}/api/v1/videos/imports`,
      {
        targetUrl: payload.targetUrl,
        channelId: account.channelId,
        name: payload.name,
        description: payload.description || '',
        privacy: payload.privacy,
      },
      { Authorization: `Bearer ${account.accessToken}` }
    )
    return parsePt(res, 'Import video từ URL lên PeerTube thất bại')
  },

  getMyPlaylists: async (account: PeerTubeAccount): Promise<PeerTubePlaylist[]> => {
    const base = normalizePeerTubeInstance(account.instanceUrl)
    const res = await http.get(`${base}/api/v1/users/me/video-playlists?count=50`, {
      Authorization: `Bearer ${account.accessToken}`,
    })
    const data = await parsePt(res, 'Không thể tải playlists PeerTube')
    return (Array.isArray(data.data) ? data.data : []).map((p: any) => mapPtPlaylist(p, base))
  },

  createPlaylist: async (
    account: PeerTubeAccount,
    payload: { displayName: string; description?: string; privacy: number }
  ): Promise<PeerTubePlaylist> => {
    const base = normalizePeerTubeInstance(account.instanceUrl)
    const res = await http.post(
      `${base}/api/v1/video-playlists`,
      {
        displayName: payload.displayName,
        description: payload.description || '',
        privacy: payload.privacy,
        ...(account.channelId ? { videoChannelId: account.channelId } : {}),
      },
      { Authorization: `Bearer ${account.accessToken}` }
    )
    const d = await parsePt(res, 'Lỗi tạo playlist PeerTube')
    return {
      id: Number(d.videoPlaylist?.id || 0),
      uuid: String(d.videoPlaylist?.uuid || ''),
      displayName: payload.displayName,
      description: payload.description,
      videosLength: 0,
      privacyId: payload.privacy,
      url: `${base}/w/p/${d.videoPlaylist?.uuid || d.videoPlaylist?.id || ''}`,
    }
  },

  deletePlaylist: async (account: PeerTubeAccount, playlistId: number): Promise<boolean> => {
    const base = normalizePeerTubeInstance(account.instanceUrl)
    const res = await http.delete(`${base}/api/v1/video-playlists/${playlistId}`, undefined, {
      Authorization: `Bearer ${account.accessToken}`,
    })
    await parsePt(res, 'Lỗi xóa playlist PeerTube')
    return true
  },

  searchPublicVideos: async (instanceUrl: string, query: string): Promise<PeerTubeVideo[]> => {
    const base = normalizePeerTubeInstance(instanceUrl)
    const params = new URLSearchParams({
      search: query.trim() || 'tutorial',
      count: '24',
      sort: '-views',
    })
    const res = await http.get(`${base}/api/v1/search/videos?${params.toString()}`)
    const data = await parsePt(res, 'Lỗi tìm kiếm PeerTube')
    return (Array.isArray(data.data) ? data.data : []).map((v: any) => mapPtVideo(v, base))
  },
}
