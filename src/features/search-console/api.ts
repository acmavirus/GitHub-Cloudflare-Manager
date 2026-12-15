import { http } from '../../lib/http'
import { GscSearchRow, GscSite, GscSitemap } from '../../types'

const GSC_V3 = 'https://www.googleapis.com/webmasters/v3'
const GSC_V1 = 'https://searchconsole.googleapis.com/v1'

const authHeaders = (token: string) => ({
  Authorization: `Bearer ${token}`,
})

function formatIsoDate(d: Date): string {
  return d.toISOString().split('T')[0]
}

export const gscApi = {
  getSites: async (token: string): Promise<GscSite[]> => {
    const res = await http.get(`${GSC_V3}/sites`, authHeaders(token))
    const data = await res.json().catch(() => ({}))
    if (!res.ok) {
      throw new Error(data.error?.message || `Search Console API lỗi (${res.status})`)
    }
    return data.siteEntry || []
  },

  querySearchAnalytics: async (
    token: string,
    siteUrl: string,
    days: 7 | 28 | 90,
    dimension: 'query' | 'page'
  ): Promise<GscSearchRow[]> => {
    const end = new Date()
    const start = new Date()
    start.setDate(end.getDate() - days)

    const res = await http.post(
      `${GSC_V3}/sites/${encodeURIComponent(siteUrl)}/searchAnalytics/query`,
      {
        startDate: formatIsoDate(start),
        endDate: formatIsoDate(end),
        dimensions: [dimension],
        rowLimit: 50,
      },
      authHeaders(token)
    )
    const data = await res.json().catch(() => ({}))
    if (!res.ok) {
      throw new Error(data.error?.message || `Lỗi truy vấn Search Analytics (${res.status})`)
    }
    return data.rows || []
  },

  getSitemaps: async (token: string, siteUrl: string): Promise<GscSitemap[]> => {
    const res = await http.get(
      `${GSC_V3}/sites/${encodeURIComponent(siteUrl)}/sitemaps`,
      authHeaders(token)
    )
    const data = await res.json().catch(() => ({}))
    if (!res.ok) {
      throw new Error(data.error?.message || `Lỗi tải sitemaps (${res.status})`)
    }
    return data.sitemap || []
  },

  submitSitemap: async (token: string, siteUrl: string, feedpath: string) => {
    const res = await http.put(
      `${GSC_V3}/sites/${encodeURIComponent(siteUrl)}/sitemaps/${encodeURIComponent(feedpath)}`,
      undefined,
      authHeaders(token)
    )
    if (!res.ok && res.status !== 204) {
      const data = await res.json().catch(() => ({}))
      throw new Error(data.error?.message || `Lỗi gửi sitemap (${res.status})`)
    }
    return true
  },

  inspectUrl: async (token: string, siteUrl: string, inspectionUrl: string) => {
    const res = await http.post(
      `${GSC_V1}/urlInspection/index:inspect`,
      {
        inspectionUrl: inspectionUrl.trim(),
        siteUrl,
      },
      authHeaders(token)
    )
    const data = await res.json().catch(() => ({}))
    if (!res.ok) {
      throw new Error(data.error?.message || `Lỗi URL Inspection (${res.status})`)
    }
    return data.inspectionResult
  },
}
