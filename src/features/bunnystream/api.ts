import { http, universalFetch, isTauri } from '../../lib/http'
import { BunnyAccount, BunnyCollection, BunnyVideo } from '../../types'

const BUNNY_BASE = 'https://video.bunnycdn.com/library'

function bunnyHeaders(apiKey: string, extra: Record<string, string> = {}) {
  return {
    AccessKey: apiKey.trim(),
    Accept: 'application/json',
    ...extra,
  }
}

async function parseBunny(res: Response, fallback: string): Promise<any> {
  if (res.status === 204) return { success: true }
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new Error(data?.Message || data?.message || data?.error || `${fallback} (${res.status})`)
  }
  return data
}

function mapBunnyVideo(raw: any, account: BunnyAccount): BunnyVideo {
  const guid = String(raw.guid || '')
  const cdn = account.cdnHostname?.trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '')
  return {
    guid,
    title: raw.title || 'Untitled Video',
    collectionId: raw.collectionId || undefined,
    status: Number(raw.status || 0),
    lengthSec: Number(raw.length || 0),
    views: Number(raw.views || 0),
    storageSize: Number(raw.storageSize || 0),
    encodeProgress: Number(raw.encodeProgress || 0),
    thumbnailFileName: raw.thumbnailFileName || undefined,
    dateUploaded: raw.dateUploaded,
    embedUrl: `https://iframe.mediadelivery.net/embed/${account.libraryId}/${guid}`,
    hlsUrl: cdn ? `https://${cdn}/${guid}/playlist.m3u8` : undefined,
  }
}

function mapBunnyCollection(raw: any): BunnyCollection {
  return {
    guid: String(raw.guid || ''),
    name: raw.name || 'Untitled Collection',
    videoCount: Number(raw.videoCount || 0),
    totalSize: Number(raw.totalSize || 0),
  }
}

export const bunnyApi = {
  getVideos: async (account: BunnyAccount, itemsPerPage = 50): Promise<BunnyVideo[]> => {
    const res = await http.get(
      `${BUNNY_BASE}/${account.libraryId}/videos?itemsPerPage=${itemsPerPage}&orderBy=date`,
      bunnyHeaders(account.apiKey)
    )
    const data = await parseBunny(res, 'Không thể tải danh sách video Bunny Stream')
    return (Array.isArray(data.items) ? data.items : []).map((v: any) => mapBunnyVideo(v, account))
  },

  getCollections: async (account: BunnyAccount): Promise<BunnyCollection[]> => {
    const res = await http.get(
      `${BUNNY_BASE}/${account.libraryId}/collections?itemsPerPage=50`,
      bunnyHeaders(account.apiKey)
    )
    const data = await parseBunny(res, 'Không thể tải Collections Bunny Stream')
    return (Array.isArray(data.items) ? data.items : []).map(mapBunnyCollection)
  },

  createCollection: async (account: BunnyAccount, name: string): Promise<BunnyCollection> => {
    const res = await http.post(
      `${BUNNY_BASE}/${account.libraryId}/collections`,
      { name },
      bunnyHeaders(account.apiKey)
    )
    const data = await parseBunny(res, 'Lỗi tạo Collection Bunny Stream')
    return mapBunnyCollection(data)
  },

  deleteCollection: async (account: BunnyAccount, collectionId: string): Promise<boolean> => {
    const res = await http.delete(
      `${BUNNY_BASE}/${account.libraryId}/collections/${collectionId}`,
      undefined,
      bunnyHeaders(account.apiKey)
    )
    await parseBunny(res, 'Lỗi xóa Collection')
    return true
  },

  updateVideo: async (
    account: BunnyAccount,
    guid: string,
    updates: { title?: string; collectionId?: string }
  ): Promise<boolean> => {
    const res = await http.post(
      `${BUNNY_BASE}/${account.libraryId}/videos/${guid}`,
      updates,
      bunnyHeaders(account.apiKey)
    )
    await parseBunny(res, 'Lỗi cập nhật video Bunny Stream')
    return true
  },

  deleteVideo: async (account: BunnyAccount, guid: string): Promise<boolean> => {
    const res = await http.delete(
      `${BUNNY_BASE}/${account.libraryId}/videos/${guid}`,
      undefined,
      bunnyHeaders(account.apiKey)
    )
    await parseBunny(res, 'Lỗi xóa video Bunny Stream')
    return true
  },

  uploadLocalFile: async (
    account: BunnyAccount,
    file: File,
    payload: { title: string; collectionId?: string }
  ): Promise<BunnyVideo> => {
    const createRes = await http.post(
      `${BUNNY_BASE}/${account.libraryId}/videos`,
      {
        title: payload.title,
        ...(payload.collectionId ? { collectionId: payload.collectionId } : {}),
      },
      bunnyHeaders(account.apiKey)
    )
    const created = await parseBunny(createRes, 'Không khởi tạo được Video Object trên Bunny')
    const guid = created.guid
    if (!guid) throw new Error('Bunny không trả về video GUID.')

    const binary = new Uint8Array(await file.arrayBuffer())
    const headers = bunnyHeaders(account.apiKey, { 'Content-Type': 'application/octet-stream' })
    const uploadUrl = `${BUNNY_BASE}/${account.libraryId}/videos/${guid}`
    const putRes = await (isTauri()
      ? universalFetch(uploadUrl, { method: 'PUT', headers, body: binary as any })
      : http.put(uploadUrl, binary, headers))

    await parseBunny(putRes, 'Upload file nhị phân lên Bunny Stream thất bại')
    return mapBunnyVideo(created, account)
  },

  fetchFromUrl: async (
    account: BunnyAccount,
    payload: { url: string; title: string; collectionId?: string }
  ): Promise<boolean> => {
    const res = await http.post(
      `${BUNNY_BASE}/${account.libraryId}/videos/fetch`,
      {
        url: payload.url,
        title: payload.title,
        ...(payload.collectionId ? { collectionId: payload.collectionId } : {}),
      },
      bunnyHeaders(account.apiKey)
    )
    await parseBunny(res, 'Lỗi fetch video từ URL lên Bunny Stream')
    return true
  },
}
