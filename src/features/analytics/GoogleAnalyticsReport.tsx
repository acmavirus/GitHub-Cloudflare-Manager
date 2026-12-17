import React, { useState, useEffect, useMemo, useCallback } from 'react'
import {
  BarChart3,
  Users,
  MousePointerClick,
  Eye,
  TrendingUp,
  RotateCw,
  Loader2,
  Settings,
  ExternalLink,
  RefreshCw,
  Search,
  Globe2,
  Monitor,
  Layers,
  FileText,
  Activity,
  Clock,
  Zap,
  Radio,
} from 'lucide-react'
import { useAppStore } from '../../lib/useAppStore'
import {
  gaDataApi,
  formatDurationSeconds,
  GaOverviewMetrics,
  GaTopPageRow,
  GaChannelRow,
  GaEventRow,
  GaDailyPoint,
  GaDimensionMetric,
  GaRealtimeReport,
} from './gaApi'
import { loginWithGoogleOAuth } from '../google-auth/oauth'
import { copyToClipboard, extractDomainCandidate, openExternalUrl } from '../../lib/utils'
import { localDb, formatSyncedAt } from '../../lib/db'
import {
  TrendAreaChart,
  HorizontalShareList,
  MiniSparkline,
  DataActionToolbar,
  computeGrowthPct,
  downloadTxtFile,
} from '../../components/common/DashboardCharts'

type GaDetailTab = 'overview' | 'pages' | 'acquisition' | 'events' | 'audience'
type FilterBucket = 'all' | 'active' | 'zero' | 'nodata'
type SortOption = 'users-desc' | 'sessions-desc' | 'views-desc' | 'name-asc'

interface GaPropertyCache {
  status: 'loading' | 'loaded' | 'error'
  days: number
  overview: GaOverviewMetrics
  daily: GaDailyPoint[]
  devices: GaDimensionMetric[]
  osList?: GaDimensionMetric[]
  countries: GaDimensionMetric[]
  topPages: GaTopPageRow[]
  channels: GaChannelRow[]
  sources?: GaChannelRow[]
  events?: GaEventRow[]
  growthPct: number | null
  syncedAt?: string
  error?: string
}

const EMPTY_OVERVIEW: GaOverviewMetrics = {
  activeUsers: 0,
  newUsers: 0,
  sessions: 0,
  screenPageViews: 0,
  engagementRate: 0,
  averageSessionDuration: 0,
  eventCount: 0,
}

export const GoogleAnalyticsReport: React.FC = () => {
  const {
    gaProperties,
    addGaProperty,
    googleAuth,
    setGoogleAuth,
    getValidGoogleToken,
    openSettings,
    addToast,
  } = useAppStore()

  const validProperties = useMemo(
    () => gaProperties.filter((p) => /^\d+$/.test(p.propertyId.trim().replace(/^properties\//, ''))),
    [gaProperties]
  )

  const [selectedPropId, setSelectedPropId] = useState<string>(validProperties[0]?.propertyId || '')
  const [activeTab, setActiveTab] = useState<GaDetailTab>('overview')
  const [days, setDays] = useState<7 | 28 | 90>(28)

  const [propSearch, setPropSearch] = useState('')
  const [sortBy, setSortBy] = useState<SortOption>('users-desc')
  const [filterBucket, setFilterBucket] = useState<FilterBucket>('all')
  const [propDataMap, setPropDataMap] = useState<Record<string, GaPropertyCache>>({})
  const [detailFilter, setDetailFilter] = useState('')

  const [syncingProps, setSyncingProps] = useState(false)
  const [syncingAll, setSyncingAll] = useState(false)
  const [oauthLoading, setOauthLoading] = useState(false)

  // Optional manual Realtime check (30m live users)
  const [realtimeMap, setRealtimeMap] = useState<Record<string, GaRealtimeReport>>({})
  const [loadingRealtime, setLoadingRealtime] = useState(false)

  const isGoogleConnected = Boolean(googleAuth?.accessToken || googleAuth?.refreshToken)

  useEffect(() => {
    if (!selectedPropId && validProperties.length > 0) {
      setSelectedPropId(validProperties[0].propertyId)
    }
  }, [validProperties, selectedPropId])

  const fetchPropertyData = useCallback(
    async (propertyId: string, targetDays: 7 | 28 | 90, tokenOverride?: string) => {
      if (!isGoogleConnected || !propertyId) return

      setPropDataMap((prev) => ({
        ...prev,
        [propertyId]: {
          ...(prev[propertyId] || {
            days: targetDays,
            overview: EMPTY_OVERVIEW,
            daily: [],
            devices: [],
            osList: [],
            countries: [],
            topPages: [],
            channels: [],
            sources: [],
            events: [],
            growthPct: null,
          }),
          status: 'loading',
        },
      }))

      try {
        const token = tokenOverride || (await getValidGoogleToken())
        const data = await gaDataApi.fetchDashboard(token, propertyId, targetDays)
        const growthPct = computeGrowthPct(data.daily.map((d) => d.activeUsers))

        const payload: GaPropertyCache = {
          status: 'loaded',
          days: targetDays,
          ...data,
          growthPct,
        }
        const ts = await localDb.setCache('ga4', `property:${targetDays}:${propertyId}`, payload)

        setPropDataMap((prev) => ({
          ...prev,
          [propertyId]: { ...payload, syncedAt: ts },
        }))
      } catch (err: any) {
        setPropDataMap((prev) => ({
          ...prev,
          [propertyId]: {
            status: 'error',
            days: targetDays,
            overview: EMPTY_OVERVIEW,
            daily: [],
            devices: [],
            osList: [],
            countries: [],
            topPages: [],
            channels: [],
            sources: [],
            events: [],
            growthPct: null,
            error: err?.message,
          },
        }))
      }
    },
    [isGoogleConnected, getValidGoogleToken]
  )

  const syncAllPropertiesData = useCallback(
    async (targetDays: 7 | 28 | 90) => {
      if (!isGoogleConnected || validProperties.length === 0) return
      setSyncingAll(true)
      try {
        const token = await getValidGoogleToken()
        const queue = [...validProperties]
        const workers = Array.from({ length: Math.min(3, queue.length) }, async () => {
          while (queue.length > 0) {
            const next = queue.shift()
            if (next) await fetchPropertyData(next.propertyId, targetDays, token)
          }
        })
        await Promise.all(workers)
        addToast({ type: 'success', message: `Đã cập nhật dữ liệu GA4 (${targetDays} ngày) vào DB local.` })
      } catch {
        // handled per property
      } finally {
        setSyncingAll(false)
      }
    },
    [isGoogleConnected, validProperties, getValidGoogleToken, fetchPropertyData, addToast]
  )

  // Read cached GA4 reports strictly from SQLite DB on mount or timeframe switch
  useEffect(() => {
    let active = true
    localDb.getNamespaceCache<GaPropertyCache>('ga4').then((allGaCache) => {
      if (!active) return
      const prefix = `property:${days}:`
      const nextMap: Record<string, GaPropertyCache> = {}
      for (const [k, entry] of Object.entries(allGaCache)) {
        if (k.startsWith(prefix)) {
          const propId = k.slice(prefix.length)
          nextMap[propId] = { ...entry.data, status: 'loaded', syncedAt: entry.syncedAt }
        }
      }
      setPropDataMap(nextMap)
    })
    return () => {
      active = false
    }
  }, [days, validProperties.length])

  useEffect(() => {
    setDetailFilter('')
  }, [selectedPropId, activeTab])

  const handleCheckRealtime = async (propertyId: string) => {
    if (!isGoogleConnected || !propertyId) return
    setLoadingRealtime(true)
    try {
      const token = await getValidGoogleToken()
      const rt = await gaDataApi.fetchRealtime(token, propertyId)
      setRealtimeMap((prev) => ({ ...prev, [propertyId]: rt }))
    } catch (err: any) {
      addToast({ type: 'error', title: 'Lỗi GA4 Realtime', message: err?.message })
    } finally {
      setLoadingRealtime(false)
    }
  }

  const handleOAuthConnect = async () => {
    if (!googleAuth?.clientId) {
      openSettings('seo')
      return
    }
    setOauthLoading(true)
    try {
      const auth = await loginWithGoogleOAuth({
        clientId: googleAuth.clientId,
        clientSecret: googleAuth.clientSecret,
      })
      setGoogleAuth(auth)
      addToast({ type: 'success', message: 'Đã đăng nhập Google OAuth 2.0!' })
    } catch (err: any) {
      addToast({ type: 'error', title: 'Đăng nhập Google thất bại', message: err?.message })
    } finally {
      setOauthLoading(false)
    }
  }

  const handleSyncPropertiesList = async () => {
    setSyncingProps(true)
    try {
      const token = await getValidGoogleToken()
      const found = await gaDataApi.listAccountProperties(token)
      const existingIds = new Set(gaProperties.map((p) => p.propertyId.trim()))
      let added = 0
      for (const item of found) {
        if (!existingIds.has(item.propertyId)) {
          addGaProperty({
            id: Math.random().toString(36).substring(2, 9),
            name: item.name,
            propertyId: item.propertyId,
            measurementId: 'GA4',
            active: gaProperties.length === 0 && added === 0,
          })
          added++
        }
      }
      addToast({
        type: 'success',
        title: 'Đồng bộ GA4 hoàn tất',
        message: `Tìm thấy ${found.length} properties (${added} mới).`,
      })
    } catch (err: any) {
      addToast({ type: 'error', title: 'Lỗi đồng bộ GA4 Properties', message: err?.message })
    } finally {
      setSyncingProps(false)
    }
  }

  const bucketCounts = useMemo(() => {
    let active = 0
    let zero = 0
    let nodata = 0
    for (const p of validProperties) {
      const d = propDataMap[p.propertyId]
      if (!d || d.status !== 'loaded') nodata++
      else if (d.overview.activeUsers > 0 || d.overview.sessions > 0) active++
      else zero++
    }
    return { all: validProperties.length, active, zero, nodata }
  }, [validProperties, propDataMap])

  const filteredProperties = useMemo(() => {
    const q = propSearch.trim().toLowerCase()
    return validProperties
      .filter((p) => {
        if (q && !p.name.toLowerCase().includes(q) && !p.propertyId.includes(q)) return false
        const d = propDataMap[p.propertyId]
        if (filterBucket === 'active') {
          return d?.status === 'loaded' && (d.overview.activeUsers > 0 || d.overview.sessions > 0)
        }
        if (filterBucket === 'zero') {
          return d?.status === 'loaded' && d.overview.activeUsers === 0 && d.overview.sessions === 0
        }
        if (filterBucket === 'nodata') return !d || d.status !== 'loaded'
        return true
      })
      .sort((a, b) => {
        const da = propDataMap[a.propertyId]
        const db = propDataMap[b.propertyId]
        if (sortBy === 'users-desc') return (db?.overview.activeUsers ?? -1) - (da?.overview.activeUsers ?? -1)
        if (sortBy === 'sessions-desc') return (db?.overview.sessions ?? -1) - (da?.overview.sessions ?? -1)
        if (sortBy === 'views-desc') return (db?.overview.screenPageViews ?? -1) - (da?.overview.screenPageViews ?? -1)
        return a.name.localeCompare(b.name)
      })
  }, [validProperties, propDataMap, propSearch, filterBucket, sortBy])

  // Weighted engagement rate across active sessions so zero-traffic properties don't skew the average
  const globalKpis = useMemo(() => {
    const loaded = Object.values(propDataMap).filter((d) => d.status === 'loaded')
    const users = loaded.reduce((s, d) => s + d.overview.activeUsers, 0)
    const sessions = loaded.reduce((s, d) => s + d.overview.sessions, 0)
    const views = loaded.reduce((s, d) => s + d.overview.screenPageViews, 0)
    const weightedEngage =
      sessions > 0
        ? (loaded.reduce((s, d) => s + d.overview.engagementRate * d.overview.sessions, 0) / sessions) * 100
        : 0
    return { totalProps: validProperties.length, users, sessions, views, weightedEngage }
  }, [validProperties.length, propDataMap])

  const selectedProp = validProperties.find((p) => p.propertyId === selectedPropId)
  const selectedPropDomain = selectedProp ? extractDomainCandidate(selectedProp.name) : null
  const activeData = propDataMap[selectedPropId]
  const activeRealtime = realtimeMap[selectedPropId]

  const filteredPages = useMemo(() => {
    const list = activeData?.topPages || []
    const q = detailFilter.trim().toLowerCase()
    return q ? list.filter((p) => p.path.toLowerCase().includes(q)) : list
  }, [activeData, detailFilter])

  const filteredEvents = useMemo(() => {
    const list = activeData?.events || []
    const q = detailFilter.trim().toLowerCase()
    return q ? list.filter((ev) => ev.eventName.toLowerCase().includes(q)) : list
  }, [activeData, detailFilter])

  if (!isGoogleConnected || validProperties.length === 0) {
    return (
      <div className="flex-1 h-full flex items-center justify-center p-6 animate-fade-in">
        <div className="max-w-md p-6 rounded-2xl glass-card text-center space-y-4">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-sky-500/15 border border-sky-500/30 flex items-center justify-center text-sky-400">
            <BarChart3 size={24} />
          </div>
          <div className="space-y-1.5">
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              {!isGoogleConnected ? 'Kết nối Google OAuth 2.0 cho GA4' : 'Chưa có GA4 Property ID nào'}
            </h3>
            <p className="text-xs text-[var(--text-muted)]">
              {!isGoogleConnected
                ? 'Đăng nhập qua Google OAuth 2.0 (http://localhost:9000/auth/google/callback) trong Settings để xem báo cáo GA4.'
                : 'Bấm "Đồng bộ Properties từ Google" hoặc thêm GA4 Property ID (dạng số) trong Settings.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            {!isGoogleConnected && googleAuth?.clientId && (
              <button
                onClick={handleOAuthConnect}
                disabled={oauthLoading}
                className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-medium inline-flex items-center gap-2 transition-colors"
              >
                {oauthLoading ? <Loader2 size={14} className="animate-spin" /> : <ExternalLink size={14} />}
                <span>Đăng nhập Google (OAuth 2.0)</span>
              </button>
            )}
            {isGoogleConnected && (
              <button
                onClick={handleSyncPropertiesList}
                disabled={syncingProps}
                className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white text-xs font-medium inline-flex items-center gap-2 transition-colors"
              >
                {syncingProps ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
                <span>Đồng bộ Properties từ Google</span>
              </button>
            )}
            <button
              onClick={() => openSettings('seo')}
              className="px-4 py-2 rounded-lg bg-[var(--bg-elevated)] hover:bg-[var(--bg-card)] border border-[var(--border-mid)] text-[var(--text-primary)] text-xs font-medium inline-flex items-center gap-2 transition-colors"
            >
              <Settings size={14} />
              <span>Mở Settings → SEO & GA4</span>
            </button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="flex-1 h-full p-5 overflow-hidden flex flex-col gap-4 animate-fade-in select-none">
      {/* Top KPI Summary + Unclipped Controls Bar */}
      <div className="flex flex-wrap xl:flex-nowrap items-stretch gap-3 shrink-0">
        <div className="flex-1 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 min-w-0">
          {[
            { label: 'Properties', val: globalKpis.totalProps.toLocaleString(), icon: BarChart3, color: 'text-sky-400' },
            { label: 'Active Users', val: globalKpis.users.toLocaleString(), icon: Users, color: 'text-emerald-400' },
            { label: 'Sessions', val: globalKpis.sessions.toLocaleString(), icon: MousePointerClick, color: 'text-indigo-400' },
            { label: 'Page Views', val: globalKpis.views.toLocaleString(), icon: Eye, color: 'text-amber-400' },
            { label: 'Engage (TB)', val: `${globalKpis.weightedEngage.toFixed(1)}%`, icon: TrendingUp, color: 'text-violet-400' },
          ].map((k) => {
            const Icon = k.icon
            return (
              <div key={k.label} className="px-3.5 py-2.5 rounded-xl glass-card flex items-center justify-between min-w-0">
                <div className="min-w-0">
                  <div className="text-[10px] text-[var(--text-muted)] truncate">{k.label}</div>
                  <div className="text-base font-bold font-mono text-[var(--text-primary)] truncate">{k.val}</div>
                </div>
                <Icon size={17} className={`${k.color} shrink-0 ml-2`} />
              </div>
            )
          })}
        </div>

        <div className="px-3 py-2 rounded-xl glass-card flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-0.5 bg-[var(--bg-base)] p-0.5 rounded-lg border border-[var(--border-subtle)] text-[10px]">
            {([7, 28, 90] as const).map((d) => (
              <button
                key={d}
                onClick={() => setDays(d)}
                className={`px-2 py-1 rounded-md font-medium whitespace-nowrap ${
                  days === d ? 'bg-sky-500/20 text-sky-400 font-semibold' : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                {d}d
              </button>
            ))}
          </div>

          <button
            onClick={handleSyncPropertiesList}
            disabled={syncingProps}
            title="Đồng bộ danh sách Properties từ Google Analytics"
            className="p-1.5 rounded-lg bg-[var(--bg-base)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-sky-400 shrink-0"
          >
            <RefreshCw size={13} className={syncingProps ? 'animate-spin text-sky-400' : ''} />
          </button>

          <button
            onClick={() => syncAllPropertiesData(days)}
            disabled={syncingAll}
            title="Cập nhật dữ liệu Analytics của tất cả Properties vào DB local"
            className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white text-[11px] font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <RotateCw size={12} className={syncingAll ? 'animate-spin' : ''} />
            <span>Cập nhật</span>
          </button>
        </div>
      </div>

      {/* Master-Detail Split View */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-4 overflow-hidden">
        {/* Left Col: Properties List */}
        <div className="lg:col-span-5 flex flex-col overflow-hidden glass-card rounded-2xl p-4 gap-3">
          <div className="flex items-center gap-2 shrink-0">
            <div className="relative flex-1">
              <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                type="text"
                placeholder="Tìm property hoặc Property ID..."
                value={propSearch}
                onChange={(e) => setPropSearch(e.target.value)}
                className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] focus:border-sky-500 text-xs text-[var(--text-primary)] outline-none"
              />
            </div>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
              className="px-2.5 py-1.5 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] text-[11px] text-[var(--text-primary)] outline-none"
            >
              <option value="users-desc">Users: Cao → Thấp</option>
              <option value="sessions-desc">Sessions: Cao → Thấp</option>
              <option value="views-desc">Views: Cao → Thấp</option>
              <option value="name-asc">Tên: A → Z</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0 pb-2 border-b border-[var(--border-subtle)]">
            {[
              { id: 'all', label: `Tất cả (${bucketCounts.all})` },
              { id: 'active', label: `Có người dùng (${bucketCounts.active})` },
              { id: 'zero', label: `0 Traffic (${bucketCounts.zero})` },
              { id: 'nodata', label: `Chưa cập nhật (${bucketCounts.nodata})` },
            ].map((pill) => (
              <button
                key={pill.id}
                onClick={() => setFilterBucket(pill.id as FilterBucket)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors ${
                  filterBucket === pill.id
                    ? 'bg-sky-600/20 border-sky-500/40 text-sky-400 font-semibold'
                    : 'bg-[var(--bg-base)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {pill.label}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto space-y-2 pr-1">
            {filteredProperties.length === 0 ? (
              <div className="py-12 text-center text-xs text-[var(--text-muted)]">
                Không có property nào khớp bộ lọc.
              </div>
            ) : (
              filteredProperties.map((p) => {
                const isSelected = selectedPropId === p.propertyId
                const d = propDataMap[p.propertyId]
                const growth = d?.growthPct

                return (
                  <div
                    key={p.id}
                    onClick={() => setSelectedPropId(p.propertyId)}
                    className={`p-3.5 rounded-xl border cursor-pointer transition-all space-y-2.5 ${
                      isSelected
                        ? 'bg-sky-500/10 border-sky-500/40 shadow-[0_0_14px_rgba(56,189,248,0.12)]'
                        : 'bg-[var(--bg-base)] border-[var(--border-subtle)] hover:border-[var(--border-mid)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-xs font-semibold text-[var(--text-primary)] truncate">{p.name}</span>
                        {growth !== null && growth !== undefined && (
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold shrink-0 ${
                              growth >= 0
                                ? 'bg-emerald-500/15 text-emerald-400'
                                : 'bg-rose-500/15 text-rose-400'
                            }`}
                          >
                            {growth >= 0 ? `↑ +${growth.toFixed(1)}%` : `↓ ${growth.toFixed(1)}%`}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <MiniSparkline
                          values={(d?.daily || []).map((pt) => pt.activeUsers)}
                          color={growth !== null && growth !== undefined && growth < 0 ? '#f43f5e' : '#10b981'}
                        />
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            fetchPropertyData(p.propertyId, days)
                          }}
                          title="Cập nhật property này"
                          className="p-1 rounded-lg hover:bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:text-sky-400"
                        >
                          <RotateCw size={12} className={d?.status === 'loading' ? 'animate-spin text-sky-400' : ''} />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-4 gap-2 pt-2 border-t border-[var(--border-subtle)] text-[10px]">
                      <div>
                        <div className="text-[var(--text-muted)]">Users</div>
                        <div className="font-mono font-bold text-xs text-[var(--text-primary)]">
                          {d?.status === 'loaded' ? d.overview.activeUsers.toLocaleString() : '—'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[var(--text-muted)]">Sessions</div>
                        <div className="font-mono font-semibold text-xs text-[var(--text-secondary)]">
                          {d?.status === 'loaded' ? d.overview.sessions.toLocaleString() : '—'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[var(--text-muted)]">Views</div>
                        <div className="font-mono font-semibold text-xs text-[var(--text-secondary)]">
                          {d?.status === 'loaded' ? d.overview.screenPageViews.toLocaleString() : '—'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[var(--text-muted)]">Avg Time</div>
                        <div className="font-mono font-semibold text-xs text-[var(--text-secondary)]">
                          {d?.status === 'loaded' ? formatDurationSeconds(d.overview.averageSessionDuration) : '—'}
                        </div>
                      </div>
                    </div>
                  </div>
                )
              })
            )}
          </div>
        </div>

        {/* Right Col: GA4 Analytics Detail Panel */}
        <div className="lg:col-span-7 flex flex-col overflow-hidden glass-card rounded-2xl p-5 gap-3.5">
          {!selectedProp ? (
            <div className="flex-1 flex items-center justify-center text-xs text-[var(--text-muted)]">
              Chọn một property bên trái để xem báo cáo Google Analytics 4.
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 shrink-0">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    {selectedPropDomain ? (
                      <a
                        href={`https://${selectedPropDomain}/`}
                        target="_blank"
                        rel="noreferrer"
                        className="text-sm font-bold text-[var(--text-primary)] hover:text-sky-400 inline-flex items-center gap-1.5 truncate"
                      >
                        <span>{selectedProp.name}</span>
                        <ExternalLink size={12} className="text-[var(--text-muted)]" />
                      </a>
                    ) : (
                      <div className="text-sm font-bold text-[var(--text-primary)] truncate">{selectedProp.name}</div>
                    )}
                  </div>
                  <div className="text-[11px] font-mono text-[var(--text-muted)] truncate">
                    Property ID: {selectedProp.propertyId} • {selectedProp.measurementId}{' '}
                    {activeData?.syncedAt ? `• DB: ${formatSyncedAt(activeData.syncedAt)}` : '• Chưa cập nhật'}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    onClick={() => handleCheckRealtime(selectedProp.propertyId)}
                    disabled={loadingRealtime}
                    title="Kiểm tra người dùng đang trực tuyến trong 30 phút qua"
                    className="px-3 py-2 rounded-xl bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/30 text-emerald-400 text-xs font-medium flex items-center gap-1.5 transition-colors"
                  >
                    <Radio size={13} className={loadingRealtime ? 'animate-ping' : ''} />
                    <span>
                      {activeRealtime ? `Online: ${activeRealtime.activeUsers}` : 'Realtime'}
                    </span>
                  </button>

                  <button
                    onClick={() => fetchPropertyData(selectedProp.propertyId, days)}
                    disabled={activeData?.status === 'loading'}
                    className="px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white text-xs font-medium flex items-center gap-2 transition-colors"
                  >
                    <RotateCw size={13} className={activeData?.status === 'loading' ? 'animate-spin' : ''} />
                    <span>Cập nhật {days} ngày</span>
                  </button>
                </div>
              </div>

              {/* GA4-specific Sub-tabs */}
              <div className="flex flex-wrap items-center gap-1.5 pb-2.5 border-b border-[var(--border-subtle)] shrink-0">
                {[
                  { id: 'overview', label: 'Tổng quan', icon: BarChart3 },
                  { id: 'pages', label: 'Trang xem nhiều', icon: FileText },
                  { id: 'acquisition', label: 'Nguồn & Kênh', icon: Layers },
                  { id: 'events', label: 'Sự kiện (Events)', icon: Zap },
                  { id: 'audience', label: 'Địa lý & Thiết bị', icon: Globe2 },
                ].map((tab) => {
                  const Icon = tab.icon
                  const isActive = activeTab === tab.id
                  return (
                    <button
                      key={tab.id}
                      onClick={() => setActiveTab(tab.id as GaDetailTab)}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium flex items-center gap-1.5 transition-all ${
                        isActive
                          ? 'bg-sky-600/20 text-sky-400 border border-sky-500/30 font-semibold'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-base)] border border-transparent'
                      }`}
                    >
                      <Icon size={12} />
                      <span>{tab.label}</span>
                    </button>
                  )
                })}
              </div>

              <div className="flex-1 overflow-y-auto pr-1">
                {activeData?.status === 'loading' && activeData.topPages.length === 0 ? (
                  <div className="py-16 flex flex-col items-center justify-center gap-2 text-xs text-[var(--text-muted)]">
                    <Loader2 size={22} className="animate-spin text-sky-400" />
                    <span>Đang tải báo cáo GA4 cho {selectedProp.name}...</span>
                  </div>
                ) : activeData?.status === 'error' ? (
                  <div className="py-12 text-center text-xs text-rose-400 space-y-2">
                    <div>{activeData.error || 'Lỗi tải dữ liệu GA4'}</div>
                  </div>
                ) : !activeData ? (
                  <div className="py-16 flex flex-col items-center justify-center gap-3 text-center text-xs text-[var(--text-muted)]">
                    <div>
                      Chưa có dữ liệu {days} ngày cho{' '}
                      <span className="font-semibold text-[var(--text-primary)]">{selectedProp.name}</span> trong DB local.
                    </div>
                    <button
                      onClick={() => fetchPropertyData(selectedProp.propertyId, days)}
                      className="px-3.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-medium flex items-center gap-1.5"
                    >
                      <RotateCw size={12} />
                      <span>Cập nhật {days} ngày</span>
                    </button>
                  </div>
                ) : activeTab === 'overview' ? (
                  <div className="space-y-4 pb-2">
                    {/* Property Behavior Metrics */}
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                      {[
                        {
                          label: 'Người dùng mới',
                          val: (activeData.overview.newUsers ?? 0).toLocaleString(),
                          sub: `Trên ${activeData.overview.activeUsers.toLocaleString()} active users`,
                          icon: Users,
                          color: 'text-emerald-400',
                        },
                        {
                          label: 'Thời gian TB / phiên',
                          val: formatDurationSeconds(activeData.overview.averageSessionDuration ?? 0),
                          sub: `Tỷ lệ tương tác ${(activeData.overview.engagementRate * 100).toFixed(1)}%`,
                          icon: Clock,
                          color: 'text-sky-400',
                        },
                        {
                          label: 'Tổng sự kiện (Events)',
                          val: (activeData.overview.eventCount ?? 0).toLocaleString(),
                          sub: `${activeData.overview.screenPageViews.toLocaleString()} lượt xem trang`,
                          icon: Activity,
                          color: 'text-amber-400',
                        },
                      ].map((m) => {
                        const Icon = m.icon
                        return (
                          <div
                            key={m.label}
                            className="p-3 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] space-y-1"
                          >
                            <div className="flex items-center justify-between text-[10px] text-[var(--text-muted)]">
                              <span>{m.label}</span>
                              <Icon size={12} className={m.color} />
                            </div>
                            <div className="text-base font-bold font-mono text-[var(--text-primary)]">{m.val}</div>
                            <div className="text-[10px] text-[var(--text-muted)] truncate">{m.sub}</div>
                          </div>
                        )
                      })}
                    </div>

                    {/* Optional Realtime Snapshot if user clicked Realtime */}
                    {activeRealtime && (
                      <div className="p-3.5 rounded-xl bg-emerald-500/5 border border-emerald-500/25 space-y-2">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-emerald-400 flex items-center gap-1.5">
                            <Radio size={13} />
                            <span>Đang trực tuyến (30 phút qua): {activeRealtime.activeUsers} người dùng</span>
                          </span>
                          <span className="text-[10px] font-mono text-[var(--text-muted)]">
                            {formatSyncedAt(activeRealtime.fetchedAt)}
                          </span>
                        </div>
                        {activeRealtime.topPages.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {activeRealtime.topPages.slice(0, 5).map((rt) => (
                              <span
                                key={rt.label}
                                className="px-2 py-0.5 rounded bg-[var(--bg-base)] border border-[var(--border-subtle)] text-[10px] font-mono text-[var(--text-secondary)]"
                              >
                                {rt.label} ({rt.users})
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Traffic Trend */}
                    <TrendAreaChart
                      title={`Xu hướng người dùng & phiên (${days} ngày qua)`}
                      subtitle={selectedProp.name}
                      points={activeData.daily.map((d) => ({
                        label: d.date,
                        primary: d.activeUsers,
                        secondary: d.sessions,
                      }))}
                      primaryLabel="Active Users"
                      secondaryLabel="Sessions"
                      primaryColor="#38bdf8"
                      secondaryColor="#6366f1"
                    />

                    {/* Acquisition & Device quick breakdown */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <HorizontalShareList
                        title="Kênh truy cập chính"
                        items={activeData.channels.slice(0, 6).map((c) => ({
                          label: c.channel,
                          value: c.sessions,
                          subtext: `${c.users.toLocaleString()} users`,
                        }))}
                        barColor="#38bdf8"
                        valueSuffix=" sessions"
                      />
                      <HorizontalShareList
                        title="Thiết bị truy cập"
                        items={activeData.devices.map((d) => ({
                          label: d.label,
                          value: d.sessions,
                          subtext: `${d.users.toLocaleString()} users`,
                        }))}
                        barColor="#6366f1"
                        valueSuffix=" sessions"
                      />
                    </div>
                  </div>
                ) : activeTab === 'pages' ? (
                  <div className="space-y-3">
                    <DataActionToolbar
                      totalCount={filteredPages.length}
                      unitLabel="trang đang có lượt xem"
                      searchValue={detailFilter}
                      onSearchChange={setDetailFilter}
                      searchPlaceholder="Lọc theo đường dẫn (vd: /tools, /blog)..."
                      websiteUrl={selectedPropDomain ? `https://${selectedPropDomain}/` : null}
                      copyLabel="Sao chép đường dẫn"
                      onCopyAll={async () => {
                        await copyToClipboard(filteredPages.map((p) => p.path).join('\n'))
                        addToast({ type: 'success', message: `Đã sao chép ${filteredPages.length} đường dẫn` })
                      }}
                      onDownloadTxt={() =>
                        downloadTxtFile(
                          `${selectedProp.name.replace(/\s+/g, '_')}_ga4_pages.txt`,
                          filteredPages.map((p) => `${p.path}\t${p.views}\t${p.users}`)
                        )
                      }
                    />
                    <div className="space-y-1.5">
                      {filteredPages.length === 0 ? (
                        <div className="py-10 text-center text-xs text-[var(--text-muted)]">
                          Chưa có dữ liệu lượt xem trang.
                        </div>
                      ) : (
                        filteredPages.map((row) => (
                          <div
                            key={row.path}
                            className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] text-xs"
                          >
                            <div className="flex items-center gap-2 min-w-0 flex-1">
                              <span className="font-mono text-[11px] text-[var(--text-primary)] truncate">
                                {row.path}
                              </span>
                              {selectedPropDomain && row.path.startsWith('/') && (
                                <button
                                  type="button"
                                  onClick={() => openExternalUrl(`https://${selectedPropDomain}${row.path}`)}
                                  title="Mở trang này"
                                  className="text-[var(--text-muted)] hover:text-sky-400 shrink-0"
                                >
                                  <ExternalLink size={11} />
                                </button>
                              )}
                            </div>

                            <div className="flex items-center gap-3.5 shrink-0 font-mono text-[11px]">
                              <span className="text-emerald-400 font-semibold">
                                {row.views.toLocaleString()} views
                              </span>
                              <span className="text-sky-400">{row.users.toLocaleString()} users</span>
                              {row.avgDuration !== undefined && (
                                <span className="text-[var(--text-muted)]">
                                  {formatDurationSeconds(row.avgDuration)}
                                </span>
                              )}
                              {row.engagementRate !== undefined && (
                                <span className="text-violet-400">
                                  {(row.engagementRate * 100).toFixed(0)}%
                                </span>
                              )}
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                ) : activeTab === 'acquisition' ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pb-2">
                    <HorizontalShareList
                      title="Nguồn / Phương tiện (Source / Medium)"
                      items={(activeData.sources || []).map((s) => ({
                        label: s.channel,
                        value: s.sessions,
                        subtext: `${s.users.toLocaleString()} users${
                          s.engagementRate !== undefined
                            ? ` • Engage ${(s.engagementRate * 100).toFixed(1)}%`
                            : ''
                        }`,
                      }))}
                      barColor="#10b981"
                      valueSuffix=" sessions"
                      emptyMessage="Bấm Cập nhật để tải Source / Medium."
                    />
                    <HorizontalShareList
                      title="Nhóm kênh mặc định (Channel Group)"
                      items={activeData.channels.map((c) => ({
                        label: c.channel,
                        value: c.sessions,
                        subtext: `${c.users.toLocaleString()} users${
                          c.engagementRate !== undefined
                            ? ` • Engage ${(c.engagementRate * 100).toFixed(1)}%`
                            : ''
                        }`,
                      }))}
                      barColor="#38bdf8"
                      valueSuffix=" sessions"
                    />
                  </div>
                ) : activeTab === 'events' ? (
                  <div className="space-y-3 pb-2">
                    <DataActionToolbar
                      totalCount={filteredEvents.length}
                      unitLabel="sự kiện GA4"
                      searchValue={detailFilter}
                      onSearchChange={setDetailFilter}
                      searchPlaceholder="Lọc tên sự kiện (vd: page_view, scroll, click)..."
                    />
                    <div className="space-y-1.5">
                      {filteredEvents.length === 0 ? (
                        <div className="py-10 text-center text-xs text-[var(--text-muted)]">
                          Chưa có dữ liệu sự kiện (hãy bấm Cập nhật để đồng bộ Events).
                        </div>
                      ) : (
                        filteredEvents.map((ev) => (
                          <div
                            key={ev.eventName}
                            className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] text-xs"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <Zap size={12} className="text-amber-400 shrink-0" />
                              <span className="font-mono text-[11px] font-semibold text-[var(--text-primary)] truncate">
                                {ev.eventName}
                              </span>
                            </div>
                            <div className="flex items-center gap-4 shrink-0 font-mono text-[11px]">
                              <span className="text-amber-400 font-semibold">
                                {ev.count.toLocaleString()} lần
                              </span>
                              <span className="text-sky-400">{ev.users.toLocaleString()} users</span>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pb-2">
                    <HorizontalShareList
                      title="Quốc gia hàng đầu"
                      items={activeData.countries.map((c) => ({
                        label: c.label,
                        value: c.sessions,
                        subtext: `${c.users.toLocaleString()} active users`,
                      }))}
                      barColor="#22c55e"
                      valueSuffix=" sessions"
                    />
                    <div className="space-y-4">
                      <HorizontalShareList
                        title="Thiết bị (Device Category)"
                        items={activeData.devices.map((d) => ({
                          label: d.label,
                          value: d.sessions,
                          subtext: `${d.users.toLocaleString()} active users`,
                        }))}
                        barColor="#6366f1"
                        valueSuffix=" sessions"
                      />
                      <HorizontalShareList
                        title="Hệ điều hành (OS)"
                        items={(activeData.osList || []).map((o) => ({
                          label: o.label,
                          value: o.sessions,
                          subtext: `${o.users.toLocaleString()} active users`,
                        }))}
                        barColor="#f59e0b"
                        valueSuffix=" sessions"
                        emptyMessage="Bấm Cập nhật để tải hệ điều hành."
                      />
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
