import { http } from '../../lib/http'

export interface GaOverviewMetrics {
  activeUsers: number
  newUsers: number
  sessions: number
  screenPageViews: number
  engagementRate: number
  averageSessionDuration: number // seconds
  eventCount: number
}

export interface GaTopPageRow {
  path: string
  views: number
  users: number
  avgDuration?: number
  engagementRate?: number
}

export interface GaChannelRow {
  channel: string
  sessions: number
  users: number
  engagementRate?: number
}

export interface GaEventRow {
  eventName: string
  count: number
  users: number
}

export interface GaDailyPoint {
  date: string
  activeUsers: number
  sessions: number
  views?: number
}

export interface GaDimensionMetric {
  label: string
  sessions: number
  users: number
}

export interface GaRealtimeReport {
  activeUsers: number
  topPages: { label: string; users: number }[]
  countries: { label: string; users: number }[]
  fetchedAt: string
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

export function formatDurationSeconds(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '0s'
  const total = Math.round(sec)
  const mins = Math.floor(total / 60)
  const rem = total % 60
  if (mins === 0) return `${rem}s`
  return `${mins}m ${rem.toString().padStart(2, '0')}s`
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
    osList: GaDimensionMetric[]
    countries: GaDimensionMetric[]
    topPages: GaTopPageRow[]
    channels: GaChannelRow[]
    sources: GaChannelRow[]
    events: GaEventRow[]
  }> => {
    const dateRanges = [{ startDate: `${days}daysAgo`, endDate: 'today' }]

    const [
      overviewRes,
      dailyRes,
      devicesRes,
      osRes,
      countriesRes,
      pagesRes,
      channelsRes,
      sourcesRes,
      eventsRes,
    ] = await Promise.all([
      runGaReport(token, propertyId, {
        dateRanges,
        metrics: [
          { name: 'activeUsers' },
          { name: 'newUsers' },
          { name: 'sessions' },
          { name: 'screenPageViews' },
          { name: 'engagementRate' },
          { name: 'averageSessionDuration' },
          { name: 'eventCount' },
        ],
      }),
      runGaReport(token, propertyId, {
        dateRanges,
        dimensions: [{ name: 'date' }],
        metrics: [{ name: 'activeUsers' }, { name: 'sessions' }, { name: 'screenPageViews' }],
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
        dimensions: [{ name: 'operatingSystem' }],
        metrics: [{ name: 'sessions' }, { name: 'activeUsers' }],
        orderBys: [{ metric: { metricName: 'sessions' }, desc: true }],
        limit: 8,
      }).catch(() => ({ rows: [] })),
      runGaReport(token, propertyId, {
        dateRanges,
        dimensions: [{ name: 'country' }],
        metrics: [{ name: 'sessions' }, { name: 'activeUsers' }],
        orderBys: [{ metric: { metricName: 'sessions' }, desc: true }],
        limit: 12,
      }),
      runGaReport(token, propertyId, {
        dateRanges,
        dimensions: [{ name: 'pagePath' }],
        metrics: [
          { name: 'screenPageViews' },
          { name: 'activeUsers' },
          { name: 'averageSessionDuration' },
          { name: 'engagementRate' },
        ],
        orderBys: [{ metric: { metricName: 'screenPageViews' }, desc: true }],
        limit: 100,
      }),
      runGaReport(token, propertyId, {
        dateRanges,
        dimensions: [{ name: 'sessionDefaultChannelGroup' }],
        metrics: [{ name: 'sessions' }, { name: 'activeUsers' }, { name: 'engagementRate' }],
        orderBys: [{ metric: { metricName: 'sessions' }, desc: true }],
        limit: 12,
      }),
      runGaReport(token, propertyId, {
        dateRanges,
        dimensions: [{ name: 'sessionSourceMedium' }],
        metrics: [{ name: 'sessions' }, { name: 'activeUsers' }, { name: 'engagementRate' }],
        orderBys: [{ metric: { metricName: 'sessions' }, desc: true }],
        limit: 20,
      }).catch(() => ({ rows: [] })),
      runGaReport(token, propertyId, {
        dateRanges,
        dimensions: [{ name: 'eventName' }],
        metrics: [{ name: 'eventCount' }, { name: 'totalUsers' }],
        orderBys: [{ metric: { metricName: 'eventCount' }, desc: true }],
        limit: 25,
      }).catch(() => ({ rows: [] })),
    ])

    const ovVals = overviewRes.rows?.[0]?.metricValues || []
    const overview: GaOverviewMetrics = {
      activeUsers: Number(ovVals[0]?.value || 0),
      newUsers: Number(ovVals[1]?.value || 0),
      sessions: Number(ovVals[2]?.value || 0),
      screenPageViews: Number(ovVals[3]?.value || 0),
      engagementRate: Number(ovVals[4]?.value || 0),
      averageSessionDuration: Number(ovVals[5]?.value || 0),
      eventCount: Number(ovVals[6]?.value || 0),
    }

    const daily: GaDailyPoint[] = (dailyRes.rows || []).map((r: any) => ({
      date: formatGaDate(String(r.dimensionValues?.[0]?.value || '')),
      activeUsers: Number(r.metricValues?.[0]?.value || 0),
      sessions: Number(r.metricValues?.[1]?.value || 0),
      views: Number(r.metricValues?.[2]?.value || 0),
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
      avgDuration: Number(r.metricValues?.[2]?.value || 0),
      engagementRate: Number(r.metricValues?.[3]?.value || 0),
    }))

    const mapChannel = (res: any, fallback: string): GaChannelRow[] =>
      (res.rows || []).map((r: any) => ({
        channel: r.dimensionValues?.[0]?.value || fallback,
        sessions: Number(r.metricValues?.[0]?.value || 0),
        users: Number(r.metricValues?.[1]?.value || 0),
        engagementRate: Number(r.metricValues?.[2]?.value || 0),
      }))

    const events: GaEventRow[] = (eventsRes.rows || []).map((r: any) => ({
      eventName: r.dimensionValues?.[0]?.value || 'unknown',
      count: Number(r.metricValues?.[0]?.value || 0),
      users: Number(r.metricValues?.[1]?.value || 0),
    }))

    return {
      overview,
      daily,
      devices: mapDim(devicesRes),
      osList: mapDim(osRes),
      countries: mapDim(countriesRes),
      topPages,
      channels: mapChannel(channelsRes, '(other)'),
      sources: mapChannel(sourcesRes, '(direct) / (none)'),
      events,
    }
  },

  fetchRealtime: async (token: string, propertyId: string): Promise<GaRealtimeReport> => {
    const cleanId = propertyId.trim().replace(/^properties\//, '')
    const callRealtime = async (body: unknown) => {
      const res = await http.post(`${GA_DATA_BASE}/properties/${cleanId}:runRealtimeReport`, body, {
        Authorization: `Bearer ${token}`,
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(data.error?.message || `GA4 Realtime API lỗi (${res.status})`)
      }
      return data
    }

    const [totalRes, pagesRes, countryRes] = await Promise.all([
      callRealtime({ metrics: [{ name: 'activeUsers' }] }),
      callRealtime({
        dimensions: [{ name: 'unifiedScreenName' }],
        metrics: [{ name: 'activeUsers' }],
        limit: 8,
      }).catch(() => ({ rows: [] })),
      callRealtime({
        dimensions: [{ name: 'country' }],
        metrics: [{ name: 'activeUsers' }],
        limit: 6,
      }).catch(() => ({ rows: [] })),
    ])

    return {
      activeUsers: Number(totalRes.rows?.[0]?.metricValues?.[0]?.value || 0),
      topPages: (pagesRes.rows || []).map((r: any) => ({
        label: r.dimensionValues?.[0]?.value || '(not set)',
        users: Number(r.metricValues?.[0]?.value || 0),
      })),
      countries: (countryRes.rows || []).map((r: any) => ({
        label: r.dimensionValues?.[0]?.value || '(not set)',
        users: Number(r.metricValues?.[0]?.value || 0),
      })),
      fetchedAt: String(Date.now()),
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
