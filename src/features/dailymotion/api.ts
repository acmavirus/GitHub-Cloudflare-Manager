import { http } from '../../lib/http'
import { DailymotionAccount, DailymotionPlaylist, DailymotionProfile, DailymotionVideo } from '../../types'

const DM_V1 = 'https://api.dailymotion.com'
const DM_V2 = 'https://api.dailymotion.com/v2'

const V1_VIDEO_FIELDS =
  'id,title,description,channel,tags,published,private,status,duration,views_total,likes_total,thumbnail_480_url,thumbnail_url,url,embed_url,created_time'

const V1_PLAYLIST_FIELDS = 'id,name,description,videos_total,private,thumbnail_360_url,url'

function mapVideo(raw: any): DailymotionVideo {
  const id = String(raw.video_id || raw.id || '')
  const visibility = typeof raw.visibility === 'string' ? raw.visibility.toLowerCase() : ''
  const isPrivate = visibility ? visibility === 'private' || visibility === 'password' : Boolean(raw.private)
  const isPublished =
    raw.is_published !== undefined ? Boolean(raw.is_published) : raw.published !== false

  let createdTime: number | undefined
  if (raw.created_time) {
    createdTime = Number(raw.created_time)
  } else if (raw.created_at) {
    const parsed = Date.parse(String(raw.created_at))
    if (!Number.isNaN(parsed)) createdTime = Math.floor(parsed / 1000)
  }

  const thumb =
    raw.thumbnail_480_url ||
    raw.thumbnail_url ||
    (typeof raw.thumbnail === 'string' ? raw.thumbnail : undefined) ||
    raw.thumbnails?.['480'] ||
    raw.thumbnails?.large ||
    raw.thumbnails?.medium

  return {
    id,
    title: raw.title || 'Untitled Video',
    description: raw.description || '',
    channel: raw.channel || '',
    tags: Array.isArray(raw.tags) ? raw.tags : [],
    published: isPublished,
    private: isPrivate,
    status: raw.status || (visibility || 'published'),
    duration: Number(raw.duration || 0),
    views_total: Number(raw.views_total || 0),
    likes_total: Number(raw.likes_total || 0),
    thumbnail_url: thumb || undefined,
    url: raw.url || `https://www.dailymotion.com/video/${id}`,
    embed_url: raw.embed_url || `https://www.dailymotion.com/embed/video/${id}`,
    created_time: createdTime,
  }
}

function mapPlaylist(raw: any): DailymotionPlaylist {
  const id = String(raw.playlist_id || raw.id || '')
  const thumb =
    raw.thumbnail_360_url ||
    raw.thumbnail_url ||
    (typeof raw.thumbnail === 'string' ? raw.thumbnail : undefined)

  return {
    id,
    name: raw.name || raw.title || 'Untitled Playlist',
    description: raw.description || '',
    videos_total: Number(raw.videos_total ?? raw.video_count ?? 0),
    private: Boolean(raw.private),
    thumbnail_url: thumb || undefined,
    url: raw.url || `https://www.dailymotion.com/playlist/${id}`,
  }
}

function extractApiError(data: any, status: number, fallback: string): string {
  const base =
    data?.error_description ||
    data?.error?.message ||
    (typeof data?.error === 'string' ? data.error : undefined) ||
    data?.message ||
    `${fallback} (${status})`

  const missing = data?.error?.details?.missing_permissions
  const required = data?.error?.details?.required_permissions
  const code = data?.error?.code

  const extras: string[] = []
  if (Array.isArray(missing) && missing.length > 0) {
    extras.push(`Thiếu quyền: ${missing.join(', ')}`)
  } else if (Array.isArray(required) && required.length > 0) {
    extras.push(`Yêu cầu quyền: ${required.join(', ')}`)
  }
  if (code && !String(base).includes(String(code))) {
    extras.push(String(code))
  }

  return extras.length > 0 ? `${base} [${extras.join(' | ')}]` : base
}

async function parseOrThrow(res: Response, fallback: string): Promise<any> {
  if (res.status === 204) return { success: true }
  const data = await res.json().catch(() => ({}))
  if (!res.ok || data?.error) {
    throw new Error(extractApiError(data, res.status, fallback))
  }
  return data
}

async function requestOAuthToken(
  endpoint: string,
  params: Record<string, string>
): Promise<{
  access_token: string
  refresh_token?: string
  expires_in?: number
  scope?: string
}> {
  const body = new URLSearchParams(params).toString()
  const res = await http.post(endpoint, body, {
    Accept: 'application/json',
    'Content-Type': 'application/x-www-form-urlencoded',
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok || !data.access_token) {
    throw new Error(extractApiError(data, res.status, 'OAuth thất bại'))
  }
  return data
}

async function resolveV2Me(accessToken: string): Promise<{ profileId?: string; profileName?: string }> {
  const res = await http.get(`${DM_V2}/me?fields=user_id,username,profiles`, {
    Accept: 'application/json',
    Authorization: `Bearer ${accessToken}`,
  })
  const data = await parseOrThrow(res, 'Không thể xác định profile Dailymotion v2')
  const firstProfile = Array.isArray(data.profiles) ? data.profiles[0] : null
  return {
    profileId: firstProfile?.profile_id || data.user_id,
    profileName: firstProfile?.name || data.username,
  }
}

function buildV1VideoForm(payload: Record<string, string | boolean | undefined>): string {
  const params = new URLSearchParams()
  for (const [k, v] of Object.entries(payload)) {
    if (v !== undefined) params.set(k, String(v))
  }
  return params.toString()
}

export interface DailymotionAuthSession {
  accessToken: string
  refreshToken?: string
  expiresAt: number
  apiFlavor: 'v1' | 'v2'
  profileId?: string
  profileName?: string
  grantedScopes?: string
}

export const DAILYMOTION_CHANNELS = [
  { id: 'news', label: 'News' },
  { id: 'tech', label: 'Tech' },
  { id: 'music', label: 'Music' },
  { id: 'sport', label: 'Sport' },
  { id: 'videogames', label: 'Gaming' },
  { id: 'lifestyle', label: 'Lifestyle' },
  { id: 'fun', label: 'Entertainment & Fun' },
  { id: 'creation', label: 'Creation' },
  { id: 'shortfilms', label: 'Movies & Shortfilms' },
  { id: 'animals', label: 'Animals' },
  { id: 'auto', label: 'Auto' },
  { id: 'travel', label: 'Travel' },
] as const

export const dailymotionApi = {
  authenticate: async (account: DailymotionAccount): Promise<DailymotionAuthSession> => {
    const clientId = account.apiKey.trim()
    const clientSecret = account.apiSecret.trim()

    if (account.authMode === 'password') {
      if (!account.username?.trim() || !account.password) {
        throw new Error('Vui lòng nhập Username/Email và Password Dailymotion.')
      }
      const tokenData = await requestOAuthToken(`${DM_V1}/oauth/token`, {
        grant_type: 'password',
        client_id: clientId,
        client_secret: clientSecret,
        username: account.username.trim(),
        password: account.password,
        scope: 'manage_videos manage_playlists read write userinfo',
      })
      const expiresAt = Date.now() + (Number(tokenData.expires_in) || 36000) * 1000
      const meRes = await http.get(`${DM_V1}/me?fields=id,username,screenname`, {
        Authorization: `Bearer ${tokenData.access_token}`,
      })
      const meData = meRes.ok ? await meRes.json().catch(() => ({})) : {}
      return {
        accessToken: tokenData.access_token,
        refreshToken: tokenData.refresh_token,
        expiresAt,
        apiFlavor: 'v1',
        profileId: meData.id,
        profileName: meData.screenname || meData.username || account.name,
      }
    }

    // Client credentials: try V2 OAuth first (include account.read for /v2/me + progressive fallbacks)
    const attempts: Array<{ url: string; flavor: 'v1' | 'v2'; scope?: string }> = [
      {
        url: 'https://oauth2.dailymotion.com/v2/token',
        flavor: 'v2',
        scope: 'account.read profile.read video.read video.manage playlist.read playlist.manage',
      },
      {
        url: 'https://oauth2.dailymotion.com/v2/token',
        flavor: 'v2',
        scope: 'account.read video.read video.manage playlist.read playlist.manage',
      },
      {
        url: 'https://oauth2.dailymotion.com/v2/token',
        flavor: 'v2',
        scope: 'account.read video.read video.manage playlist.manage',
      },
      {
        url: 'https://oauth2.dailymotion.com/v2/token',
        flavor: 'v2',
        scope: 'account.read video.read video.manage',
      },
      {
        url: 'https://oauth2.dailymotion.com/v2/token',
        flavor: 'v2',
        scope: 'account.read video.read playlist.read',
      },
      {
        url: 'https://oauth2.dailymotion.com/v2/token',
        flavor: 'v2',
        scope: 'account.read video.read',
      },
      {
        url: 'https://oauth2.dailymotion.com/v2/token',
        flavor: 'v2',
        scope: 'video.read video.manage playlist.manage',
      },
      {
        url: 'https://oauth2.dailymotion.com/v2/token',
        flavor: 'v2',
        scope: 'manage_videos manage_playlists userinfo',
      },
      {
        url: 'https://oauth2.dailymotion.com/v2/token',
        flavor: 'v2',
      },
      {
        url: `${DM_V1}/oauth/token`,
        flavor: 'v1',
        scope: 'manage_videos manage_playlists read write userinfo',
      },
    ]

    let resolvedToken: {
      access_token: string
      refresh_token?: string
      expires_in?: number
      scope?: string
    } | null = null
    let resolvedFlavor: 'v1' | 'v2' = 'v2'
    let requestedScope: string | undefined
    let lastError = 'Không thể xác thực Dailymotion API.'

    for (const attempt of attempts) {
      try {
        const params: Record<string, string> = {
          grant_type: 'client_credentials',
          client_id: clientId,
          client_secret: clientSecret,
        }
        if (attempt.scope) params.scope = attempt.scope
        resolvedToken = await requestOAuthToken(attempt.url, params)
        resolvedFlavor = attempt.flavor
        requestedScope = resolvedToken.scope || attempt.scope
        break
      } catch (err: any) {
        lastError = err?.message || lastError
      }
    }

    if (!resolvedToken) {
      throw new Error(lastError)
    }

    const token = resolvedToken.access_token
    const expiresAt = Date.now() + (Number(resolvedToken.expires_in) || 36000) * 1000

    if (resolvedFlavor === 'v2') {
      try {
        const me = await resolveV2Me(token)
        return {
          accessToken: token,
          refreshToken: resolvedToken.refresh_token,
          expiresAt,
          apiFlavor: 'v2',
          profileId: me.profileId,
          profileName: me.profileName || account.name,
          grantedScopes: requestedScope,
        }
      } catch {
        return {
          accessToken: token,
          refreshToken: resolvedToken.refresh_token,
          expiresAt,
          apiFlavor: 'v2',
          profileName: account.name,
          grantedScopes: requestedScope,
        }
      }
    }

    const v1Res = await http.get(`${DM_V1}/me?fields=id,username,screenname`, {
      Authorization: `Bearer ${token}`,
    })
    const v1Data = v1Res.ok ? await v1Res.json().catch(() => ({})) : {}
    return {
      accessToken: token,
      refreshToken: resolvedToken.refresh_token,
      expiresAt,
      apiFlavor: 'v1',
      profileId: v1Data.id,
      profileName: v1Data.screenname || v1Data.username || account.name,
    }
  },

  ensureSession: async (
    account: DailymotionAccount,
    onUpdate?: (updates: Partial<DailymotionAccount>) => void,
    forceRefresh = false
  ): Promise<DailymotionAuthSession> => {
    const stillValid =
      !forceRefresh &&
      Boolean(account.accessToken) &&
      Boolean(account.profileId) &&
      (!account.expiresAt || Date.now() < account.expiresAt - 120_000)

    if (stillValid && account.accessToken) {
      return {
        accessToken: account.accessToken,
        refreshToken: account.refreshToken,
        expiresAt: account.expiresAt || Date.now() + 3600_000,
        apiFlavor: account.apiFlavor || 'v2',
        profileId: account.profileId,
        profileName: account.profileName,
      }
    }

    const fresh = await dailymotionApi.authenticate(account)
    const mergedProfileId = fresh.profileId || account.profileId
    const mergedProfileName = fresh.profileName || account.profileName
    onUpdate?.({
      accessToken: fresh.accessToken,
      refreshToken: fresh.refreshToken,
      expiresAt: fresh.expiresAt,
      apiFlavor: fresh.apiFlavor,
      profileId: mergedProfileId,
      profileName: mergedProfileName,
    })
    return {
      ...fresh,
      profileId: mergedProfileId,
      profileName: mergedProfileName,
    }
  },

  getProfile: async (session: DailymotionAuthSession): Promise<DailymotionProfile> => {
    if (session.apiFlavor === 'v2') {
      let profileId = session.profileId
      let profileName = session.profileName
      if (!profileId) {
        const me = await resolveV2Me(session.accessToken)
        profileId = me.profileId
        profileName = me.profileName || profileName
      }
      if (!profileId) {
        throw new Error('Không tìm thấy profile_id trong tài khoản Dailymotion v2.')
      }

      const v2Res = await http.get(`${DM_V2}/profiles/${profileId}`, {
        Accept: 'application/json',
        Authorization: `Bearer ${session.accessToken}`,
      })
      const d = await parseOrThrow(v2Res, 'Không thể tải thông tin kênh Dailymotion v2')

      // Optionally enrich public counters via unauthenticated public v1 user endpoint (no V2 token sent)
      let publicStats: any = null
      const handle = d.name || profileName || profileId
      try {
        const pubRes = await http.get(
          `${DM_V1}/user/${encodeURIComponent(handle)}?fields=id,username,screenname,avatar_240_url,followers_total,videos_total,views_total,url`
        )
        if (pubRes.ok) publicStats = await pubRes.json().catch(() => null)
      } catch {
        // optional enrichment
      }

      return {
        id: d.profile_id || profileId,
        username: d.name || publicStats?.username || profileName || '',
        displayName:
          d.display_name ||
          publicStats?.screenname ||
          d.name ||
          profileName ||
          'Dailymotion Channel',
        avatarUrl: publicStats?.avatar_240_url || undefined,
        followersTotal: Number(publicStats?.followers_total ?? d.followers_total ?? 0),
        videosTotal: Number(publicStats?.videos_total ?? d.videos_total ?? 0),
        viewsTotal: Number(publicStats?.views_total ?? d.views_total ?? 0),
        url: publicStats?.url || (d.name ? `https://www.dailymotion.com/${d.name}` : undefined),
      }
    }

    const res = await http.get(
      `${DM_V1}/me?fields=id,username,screenname,avatar_240_url,followers_total,videos_total,views_total,url`,
      { Authorization: `Bearer ${session.accessToken}` }
    )
    const d = await parseOrThrow(res, 'Không thể tải thông tin kênh')
    return {
      id: d.id || '',
      username: d.username || '',
      displayName: d.screenname || d.username || 'Dailymotion Channel',
      avatarUrl: d.avatar_240_url || undefined,
      followersTotal: Number(d.followers_total || 0),
      videosTotal: Number(d.videos_total || 0),
      viewsTotal: Number(d.views_total || 0),
      url: d.url || undefined,
    }
  },

  getMyVideos: async (session: DailymotionAuthSession, limit = 50): Promise<DailymotionVideo[]> => {
    if (session.apiFlavor === 'v2') {
      let profileId = session.profileId
      try {
        if (!profileId) {
          const me = await resolveV2Me(session.accessToken)
          profileId = me.profileId
        }
        if (!profileId) {
          throw new Error('Không tìm thấy profile_id để tải video Dailymotion v2.')
        }

        const res = await http.get(
          `${DM_V2}/profiles/${profileId}/videos?page=1&page_size=${limit}&sort=-created_at`,
          {
            Accept: 'application/json',
            Authorization: `Bearer ${session.accessToken}`,
          }
        )
        const data = await parseOrThrow(res, 'Không thể tải danh sách video')
        const items = Array.isArray(data.data) ? data.data : Array.isArray(data.list) ? data.list : []
        return items.map(mapVideo)
      } catch (err: any) {
        const msg = err?.message || 'Không thể tải danh sách video'
        if (/permission|403|scope/i.test(msg)) {
          throw new Error(
            `${msg} (Scope: ${session.grantedScopes || 'trống'} | Profile: ${profileId || 'chưa có'}).`
          )
        }
        throw err
      }
    }

    const res = await http.get(
      `${DM_V1}/me/videos?fields=${V1_VIDEO_FIELDS}&limit=${limit}&sort=recent`,
      { Authorization: `Bearer ${session.accessToken}` }
    )
    const data = await parseOrThrow(res, 'Không thể tải danh sách video')
    return (Array.isArray(data.list) ? data.list : []).map(mapVideo)
  },

  updateVideo: async (
    session: DailymotionAuthSession,
    videoId: string,
    updates: {
      title?: string
      description?: string
      channel?: string
      tags?: string
      published?: boolean
      private?: boolean
    }
  ): Promise<DailymotionVideo> => {
    if (session.apiFlavor === 'v2') {
      const payload: Record<string, unknown> = {}
      if (updates.title !== undefined) payload.title = updates.title
      if (updates.description !== undefined) payload.description = updates.description
      if (updates.channel !== undefined) payload.channel = updates.channel
      if (updates.published !== undefined) payload.is_published = updates.published
      if (updates.private !== undefined) payload.visibility = updates.private ? 'private' : 'public'
      if (typeof updates.tags === 'string') {
        payload.tags = updates.tags
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean)
      }

      const res = await http.patch(`${DM_V2}/videos/${videoId}`, payload, {
        Accept: 'application/json',
        Authorization: `Bearer ${session.accessToken}`,
      })
      const data = await parseOrThrow(res, 'Lỗi cập nhật video')
      return mapVideo(data)
    }

    const formBody = buildV1VideoForm(updates)
    const res = await http.post(`${DM_V1}/video/${videoId}?fields=${V1_VIDEO_FIELDS}`, formBody, {
      Authorization: `Bearer ${session.accessToken}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    })
    const data = await parseOrThrow(res, 'Lỗi cập nhật video')
    return mapVideo(data)
  },

  deleteVideo: async (session: DailymotionAuthSession, videoId: string): Promise<boolean> => {
    const endpoint =
      session.apiFlavor === 'v2' ? `${DM_V2}/videos/${videoId}` : `${DM_V1}/video/${videoId}`
    const res = await http.delete(endpoint, undefined, {
      Accept: 'application/json',
      Authorization: `Bearer ${session.accessToken}`,
    })
    await parseOrThrow(res, 'Lỗi xóa video')
    return true
  },

  publishVideoByUrl: async (
    session: DailymotionAuthSession,
    payload: {
      url: string
      title: string
      description?: string
      channel?: string
      tags?: string
      published: boolean
      private: boolean
      isCreatedForKids?: boolean
    }
  ): Promise<DailymotionVideo> => {
    if (session.apiFlavor === 'v2') {
      let profileId = session.profileId
      if (!profileId) {
        const me = await resolveV2Me(session.accessToken)
        profileId = me.profileId
      }
      if (!profileId) {
        throw new Error('Không tìm thấy profile_id để đăng video lên Dailymotion v2.')
      }

      const tagsList = payload.tags
        ?.split(',')
        .map((t) => t.trim())
        .filter(Boolean)

      const baseFields = {
        title: payload.title,
        description: payload.description || '',
        channel: payload.channel || 'tech',
        is_for_kids: Boolean(payload.isCreatedForKids),
        is_created_for_kids: Boolean(payload.isCreatedForKids),
        visibility: payload.private ? 'private' : 'public',
        is_published: payload.published,
        ...(tagsList && tagsList.length > 0 ? { tags: tagsList } : {}),
      }

      // API v2 uses either `source: { file_url }` or `url` depending on account/key flavor
      const primaryBody = { ...baseFields, source: { file_url: payload.url } }
      let res = await http.post(`${DM_V2}/profiles/${profileId}/videos`, primaryBody, {
        Accept: 'application/json',
        Authorization: `Bearer ${session.accessToken}`,
      })
      if (!res.ok) {
        const fallbackBody = { ...baseFields, url: payload.url }
        const res2 = await http.post(`${DM_V2}/profiles/${profileId}/videos`, fallbackBody, {
          Accept: 'application/json',
          Authorization: `Bearer ${session.accessToken}`,
        })
        res = res2
      }
      const data = await parseOrThrow(res, 'Lỗi đăng video')
      return mapVideo(data)
    }

    const formBody = buildV1VideoForm({
      url: payload.url,
      title: payload.title,
      channel: payload.channel || 'tech',
      published: payload.published,
      private: payload.private,
      is_created_for_kids: Boolean(payload.isCreatedForKids),
      description: payload.description?.trim() || undefined,
      tags: payload.tags?.trim() || undefined,
    })

    const res = await http.post(`${DM_V1}/me/videos?fields=${V1_VIDEO_FIELDS}`, formBody, {
      Authorization: `Bearer ${session.accessToken}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    })
    const data = await parseOrThrow(res, 'Lỗi đăng video')
    return mapVideo(data)
  },

  uploadLocalFileAndPublish: async (
    session: DailymotionAuthSession,
    file: File,
    metadata: {
      title: string
      description?: string
      channel?: string
      tags?: string
      published: boolean
      private: boolean
      isCreatedForKids?: boolean
    },
    onStage?: (stage: 'session' | 'uploading' | 'publishing') => void
  ): Promise<DailymotionVideo> => {
    onStage?.('session')
    const sesRes =
      session.apiFlavor === 'v2'
        ? await http.post(`${DM_V2}/files/upload_sessions`, undefined, {
            Accept: 'application/json',
            Authorization: `Bearer ${session.accessToken}`,
          })
        : await http.get(`${DM_V1}/file/upload`, {
            Accept: 'application/json',
            Authorization: `Bearer ${session.accessToken}`,
          })

    const sesData = await parseOrThrow(sesRes, 'Không lấy được Upload URL từ Dailymotion')
    const uploadUrl: string | undefined = sesData.upload_url || sesData.url
    if (!uploadUrl) {
      throw new Error('Dailymotion không trả về Upload URL.')
    }

    onStage?.('uploading')
    const formData = new FormData()
    formData.append('file', file)
    const upRes = await http.post(uploadUrl, formData)
    const upData = await parseOrThrow(upRes, 'Upload file thất bại')
    const fileUrl: string | undefined = upData.url
    if (!fileUrl) {
      throw new Error('Upload thành công nhưng không nhận được URL file tạm.')
    }

    onStage?.('publishing')
    return dailymotionApi.publishVideoByUrl(session, {
      ...metadata,
      url: fileUrl,
    })
  },

  getMyPlaylists: async (session: DailymotionAuthSession, limit = 50): Promise<DailymotionPlaylist[]> => {
    if (session.apiFlavor === 'v2') {
      let profileId = session.profileId
      if (!profileId) {
        const me = await resolveV2Me(session.accessToken)
        profileId = me.profileId
      }
      if (!profileId) {
        throw new Error('Không tìm thấy profile_id để tải playlists Dailymotion v2.')
      }

      const res = await http.get(
        `${DM_V2}/profiles/${profileId}/playlists?page=1&page_size=${limit}&sort=-created_at`,
        {
          Accept: 'application/json',
          Authorization: `Bearer ${session.accessToken}`,
        }
      )
      const data = await parseOrThrow(res, 'Không thể tải playlists')
      const items = Array.isArray(data.data) ? data.data : Array.isArray(data.list) ? data.list : []
      return items.map(mapPlaylist)
    }

    const res = await http.get(`${DM_V1}/me/playlists?fields=${V1_PLAYLIST_FIELDS}&limit=${limit}`, {
      Authorization: `Bearer ${session.accessToken}`,
    })
    const data = await parseOrThrow(res, 'Không thể tải playlists')
    return (Array.isArray(data.list) ? data.list : []).map(mapPlaylist)
  },

  createPlaylist: async (
    session: DailymotionAuthSession,
    payload: { name: string; description?: string; private?: boolean }
  ): Promise<DailymotionPlaylist> => {
    if (session.apiFlavor === 'v2') {
      let profileId = session.profileId
      if (!profileId) {
        const me = await resolveV2Me(session.accessToken)
        profileId = me.profileId
      }
      if (!profileId) {
        throw new Error('Không tìm thấy profile_id để tạo playlist Dailymotion v2.')
      }

      const res = await http.post(
        `${DM_V2}/profiles/${profileId}/playlists`,
        {
          name: payload.name,
          ...(payload.description?.trim() ? { description: payload.description.trim() } : {}),
          private: Boolean(payload.private),
        },
        {
          Accept: 'application/json',
          Authorization: `Bearer ${session.accessToken}`,
        }
      )
      const data = await parseOrThrow(res, 'Lỗi tạo playlist')
      return mapPlaylist(data)
    }

    const formBody = buildV1VideoForm({
      name: payload.name,
      private: Boolean(payload.private),
      description: payload.description?.trim() || undefined,
    })
    const res = await http.post(`${DM_V1}/me/playlists?fields=${V1_PLAYLIST_FIELDS}`, formBody, {
      Authorization: `Bearer ${session.accessToken}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    })
    const data = await parseOrThrow(res, 'Lỗi tạo playlist')
    return mapPlaylist(data)
  },

  deletePlaylist: async (session: DailymotionAuthSession, playlistId: string): Promise<boolean> => {
    const endpoint =
      session.apiFlavor === 'v2' ? `${DM_V2}/playlists/${playlistId}` : `${DM_V1}/playlist/${playlistId}`
    const res = await http.delete(endpoint, undefined, {
      Accept: 'application/json',
      Authorization: `Bearer ${session.accessToken}`,
    })
    await parseOrThrow(res, 'Lỗi xóa playlist')
    return true
  },

  getPlaylistVideos: async (session: DailymotionAuthSession, playlistId: string): Promise<DailymotionVideo[]> => {
    const endpoint =
      session.apiFlavor === 'v2'
        ? `${DM_V2}/playlists/${playlistId}/videos?page=1&page_size=50`
        : `${DM_V1}/playlist/${playlistId}/videos?fields=${V1_VIDEO_FIELDS}&limit=50`

    const res = await http.get(endpoint, {
      Accept: 'application/json',
      Authorization: `Bearer ${session.accessToken}`,
    })
    const data = await parseOrThrow(res, 'Lỗi tải video trong playlist')
    const items = Array.isArray(data.data) ? data.data : Array.isArray(data.list) ? data.list : []
    return items.map(mapVideo)
  },

  addVideoToPlaylist: async (
    session: DailymotionAuthSession,
    playlistId: string,
    videoId: string
  ): Promise<boolean> => {
    const res =
      session.apiFlavor === 'v2'
        ? await http.post(
            `${DM_V2}/playlists/${playlistId}/videos`,
            { video_id: videoId },
            {
              Accept: 'application/json',
              Authorization: `Bearer ${session.accessToken}`,
            }
          )
        : await http.post(`${DM_V1}/playlist/${playlistId}/videos/${videoId}`, undefined, {
            Authorization: `Bearer ${session.accessToken}`,
          })

    await parseOrThrow(res, 'Lỗi thêm vào playlist')
    return true
  },

  removeVideoFromPlaylist: async (
    session: DailymotionAuthSession,
    playlistId: string,
    videoId: string
  ): Promise<boolean> => {
    const endpoint =
      session.apiFlavor === 'v2'
        ? `${DM_V2}/playlists/${playlistId}/videos/${videoId}`
        : `${DM_V1}/playlist/${playlistId}/videos/${videoId}`
    const res = await http.delete(endpoint, undefined, {
      Accept: 'application/json',
      Authorization: `Bearer ${session.accessToken}`,
    })
    await parseOrThrow(res, 'Lỗi gỡ khỏi playlist')
    return true
  },

  searchPublicVideos: async (
    query: string,
    sort: 'relevance' | 'trending' | 'recent' | 'visited' = 'trending',
    limit = 30
  ): Promise<DailymotionVideo[]> => {
    const params = new URLSearchParams({
      fields: V1_VIDEO_FIELDS,
      limit: String(limit),
      sort,
    })
    if (query.trim()) params.set('search', query.trim())

    const res = await http.get(`${DM_V1}/videos?${params.toString()}`)
    const data = await parseOrThrow(res, 'Lỗi tìm kiếm Dailymotion')
    return (data.list || []).map(mapVideo)
  },
}
