import { http } from '../../lib/http'
import { BingCrawlStat, BingQueryStat, BingQuota, BingSite, BingTrafficStat } from '../../types'

const BING_API = 'https://ssl.bing.com/webmaster/api.svc/json'

async function bingGet<T>(endpoint: string, apiKey: string, params: Record<string, string> = {}): Promise<T> {
  const qs = new URLSearchParams({ apikey: apiKey.trim(), ...params })
  const res = await http.get(`${BING_API}/${endpoint}?${qs.toString()}`)
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new Error(data.Message || data.ErrorCode || `Bing Webmaster API lỗi (${res.status})`)
  }
  return (data.d ?? data) as T
}

export function formatBingDate(raw: string): string {
  const match = raw.match(/\/Date\((\d+)/)
  if (match) {
    return new Date(Number(match[1])).toLocaleDateString('vi-VN')
  }
  return raw
}

export const bingApi = {
  getSites: (apiKey: string) => bingGet<BingSite[]>('GetUserSites', apiKey),

  getQuota: (apiKey: string, siteUrl: string) =>
    bingGet<BingQuota>('GetUrlSubmissionQuota', apiKey, { siteUrl }),

  getQueryStats: (apiKey: string, siteUrl: string) =>
    bingGet<BingQueryStat[]>('GetQueryStats', apiKey, { siteUrl }),

  getTrafficStats: (apiKey: string, siteUrl: string) =>
    bingGet<BingTrafficStat[]>('GetRankAndTrafficStats', apiKey, { siteUrl }),

  getCrawlStats: (apiKey: string, siteUrl: string) =>
    bingGet<BingCrawlStat[]>('GetCrawlStats', apiKey, { siteUrl }),

  submitUrlBatch: async (apiKey: string, siteUrl: string, urlList: string[]) => {
    const res = await http.post(
      `${BING_API}/SubmitUrlBatch?apikey=${encodeURIComponent(apiKey.trim())}`,
      { siteUrl, urlList }
    )
    const data = await res.json().catch(() => ({}))
    if (!res.ok) {
      throw new Error(data.Message || data.ErrorCode || `Lỗi gửi URL lên Bing (${res.status})`)
    }
    return data.d ?? data
  },
}
