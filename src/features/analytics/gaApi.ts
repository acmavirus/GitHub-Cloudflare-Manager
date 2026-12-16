import { http } from '../../lib/http'

export interface GaOverviewMetrics {
  activeUsers: number
  sessions: number
  screenPageViews: number
  engagementRate: number
}

export interface GaTopPageRow {
  path: string
  views: number
  users: number
}

export interface GaChannelRow {
  channel: string
  sessions: number
  users: number
}

export interface GaDailyPoint {
  date: string
  activeUsers: number
  sessions: number
}

export interface GaDimensionMetric {
  label: string
  sessions: number
  users: number
}

const GA_DATA_BASE = 'https://analyticsdata.googleapis.com/v1beta'
const GA_ADMIN_BASE = 'https://analyticsadmin.googleapis.com/v1beta'

export interface GaSyncedProperty {
  name: string
  propertyId: string
}

async function runGaReport(token: string, propertyId: string, body: unknown) {
  const cleanId = propertyId.trim().replace(/^properties\//, '')
  const res = await http.post(`${GA_DATA_BASE}/properties/${cleanId}:runReport`, body, {
    Authorization: `Bearer ${token}`,
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new Error(data.error?.message || `GA4 Data API lỗi (${res.status})`)
  }
  return data
}

function formatGaDate(yyyymmdd: string): string {
  if (yyyymmdd.length !== 8) return yyyymmdd
  return `${yyyymmdd.slice(6, 8)}/${yyyymmdd.slice(4, 6)}`
}

export const gaDataApi = {
  fetchDashboard: async (
    token: string,
    propertyId: string,
    days: 7 | 28 | 90
  ): Promise<{
    overview: GaOverviewMetrics
    daily: GaDailyPoint[]
    devices: GaDimensionMetric[]
    countries: GaDimensionMetric[]
    topPages: GaTopPageRow[]
    channels: GaChannelRow[]
  }> => {
    const dateRanges = [{ startDate: `${days}daysAgo`, endDate: 'today' }]

    const [overviewRes, dailyRes, devicesRes, countriesRes, pagesRes, channelsRes] = await Promise.all([
      runGaReport(token, propertyId, {
        dateRanges,
        metrics: [
          { name: 'activeUsers' },
          { name: 'sessions' },
          { name: 'screenPageViews' },
          { name: 'engagementRate' },
        ],
      }),
      runGaReport(token, propertyId, {
        dateRanges,
        dimensions: [{ name: 'date' }],
        metrics: [{ name: 'activeUsers' }, { name: 'sessions' }],
        orderBys: [{ dimension: { dimensionName: 'date' }, desc: false }],
        limit: 90,
      }),
      runGaReport(token, propertyId, {
        dateRanges,
        dimensions: [{ name: 'deviceCategory' }],
        metrics: [{ name: 'sessions' }, { name: 'activeUsers' }],
        orderBys: [{ metric: { metricName: 'sessions' }, desc: true }],
        limit: 10,
      }),
      runGaReport(token, propertyId, {
        dateRanges,
        dimensions: [{ name: 'country' }],
        metrics: [{ name: 'sessions' }, { name: 'activeUsers' }],
        orderBys: [{ metric: { metricName: 'sessions' }, desc: true }],
        limit: 8,
      }),
      runGaReport(token, propertyId, {
        dateRanges,
        dimensions: [{ name: 'pagePath' }],
        metrics: [{ name: 'screenPageViews' }, { name: 'activeUsers' }],
        orderBys: [{ metric: { metricName: 'screenPageViews' }, desc: true }],
        limit: 100,
      }),
      runGaReport(token, propertyId, {
        dateRanges,
        dimensions: [{ name: 'sessionDefaultChannelGroup' }],
        metrics: [{ name: 'sessions' }, { name: 'activeUsers' }],
        orderBys: [{ metric: { metricName: 'sessions' }, desc: true }],
        limit: 10,
      }),
    ])

    const ovVals = overviewRes.rows?.[0]?.metricValues || []
    const overview: GaOverviewMetrics = {
      activeUsers: Number(ovVals[0]?.value || 0),
      sessions: Number(ovVals[1]?.value || 0),
      screenPageViews: Number(ovVals[2]?.value || 0),
      engagementRate: Number(ovVals[3]?.value || 0),
    }

    const daily: GaDailyPoint[] = (dailyRes.rows || []).map((r: any) => ({
      date: formatGaDate(String(r.dimensionValues?.[0]?.value || '')),
      activeUsers: Number(r.metricValues?.[0]?.value || 0),
      sessions: Number(r.metricValues?.[1]?.value || 0),
    }))

    const mapDim = (res: any): GaDimensionMetric[] =>
      (res.rows || []).map((r: any) => ({
        label: r.dimensionValues?.[0]?.value || '(not set)',
        sessions: Number(r.metricValues?.[0]?.value || 0),
        users: Number(r.metricValues?.[1]?.value || 0),
      }))

    const topPages: GaTopPageRow[] = (pagesRes.rows || []).map((r: any) => ({
      path: r.dimensionValues?.[0]?.value || '/',
      views: Number(r.metricValues?.[0]?.value || 0),
      users: Number(r.metricValues?.[1]?.value || 0),
    }))

    const channels: GaChannelRow[] = (channelsRes.rows || []).map((r: any) => ({
      channel: r.dimensionValues?.[0]?.value || '(other)',
      sessions: Number(r.metricValues?.[0]?.value || 0),
      users: Number(r.metricValues?.[1]?.value || 0),
    }))

    return {
      overview,
      daily,
      devices: mapDim(devicesRes),
      countries: mapDim(countriesRes),
      topPages,
      channels,
    }
  },

  listAccountProperties: async (token: string): Promise<GaSyncedProperty[]> => {
    const res = await http.get(`${GA_ADMIN_BASE}/accountSummaries?pageSize=200`, {
      Authorization: `Bearer ${token}`,
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) {
      throw new Error(data.error?.message || `GA4 Admin API lỗi (${res.status})`)
    }
    const result: GaSyncedProperty[] = []
    for (const acc of data.accountSummaries || []) {
      for (const prop of acc.propertySummaries || []) {
        const rawId = String(prop.property || '').replace(/^properties\//, '')
        if (rawId) {
          result.push({
            name: prop.displayName || `GA4 ${rawId}`,
            propertyId: rawId,
          })
        }
      }
    }
    return result
  },
}
