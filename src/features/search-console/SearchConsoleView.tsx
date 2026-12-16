import React, { useState, useEffect, useMemo, useCallback } from 'react'
import {
  Search,
  MousePointerClick,
  Eye,
  Percent,
  Award,
  RotateCw,
  Loader2,
  AlertCircle,
  Settings,
  FileText,
  Send,
  CheckCircle2,
  ExternalLink,
  TrendingUp,
  Sparkles,
  Globe2,
  Monitor,
  BarChart3,
  Wrench,
} from 'lucide-react'
import { useAppStore } from '../../lib/useAppStore'
import { GscSearchRow, GscSite, GscSitemap } from '../../types'
import { gscApi } from './api'
import { loginWithGoogleOAuth } from '../google-auth/oauth'
import { copyToClipboard } from '../../lib/utils'
import { localDb, formatSyncedAt } from '../../lib/db'
import {
  TrendAreaChart,
  HorizontalShareList,
  MiniSparkline,
  DataActionToolbar,
  computeGrowthPct,
  downloadTxtFile,
} from '../../components/common/DashboardCharts'

type GscDetailTab = 'queries' | 'pages' | 'quick-wins' | 'countries' | 'devices' | 'dashboard' | 'tools'
type FilterBucket = 'all' | 'traffic' | 'zero' | 'nodata'
type SortOption = 'clicks-desc' | 'clicks-asc' | 'imp-desc' | 'name-asc'

interface SiteSummaryState {
  status: 'loading' | 'loaded' | 'error'
  clicks: number
  impressions: number
  ctr: number
  position: number
  daily: GscSearchRow[]
  growthPct: number | null
  syncedAt?: string
  error?: string
}

interface SiteDetailCache {
  days: number
  daily: GscSearchRow[]
  topQueries: GscSearchRow[]
  topPages: GscSearchRow[]
  devices: GscSearchRow[]
  countries: GscSearchRow[]
  sitemaps: GscSitemap[]
  syncedAt?: string
}

function formatSiteLabel(siteUrl: string): string {
  return siteUrl.replace(/^sc-domain:/, '').replace(/^https?:\/\//, '').replace(/\/$/, '')
}

function getSiteHref(siteUrl: string): string {
  if (siteUrl.startsWith('http://') || siteUrl.startsWith('https://')) return siteUrl
  return `https://${siteUrl.replace(/^sc-domain:/, '')}/`
}

export const SearchConsoleView: React.FC = () => {
  const { googleAuth, setGoogleAuth, getValidGoogleToken, openSettings, addToast } = useAppStore()

  const [sites, setSites] = useState<GscSite[]>([])
  const [selectedSite, setSelectedSite] = useState('')
  const [activeTab, setActiveTab] = useState<GscDetailTab>('queries')
  const [days, setDays] = useState<7 | 28 | 90>(28)

  // Master list controls
  const [siteSearch, setSiteSearch] = useState('')
  const [sortBy, setSortBy] = useState<SortOption>('clicks-desc')
  const [filterBucket, setFilterBucket] = useState<FilterBucket>('all')
  const [summaries, setSummaries] = useState<Record<string, SiteSummaryState>>({})

  // Detail states
  const [detailsCache, setDetailsCache] = useState<Record<string, SiteDetailCache>>({})
  const [detailFilter, setDetailFilter] = useState('')
  const [loadingSites, setLoadingSites] = useState(false)
  const [loadingDetail, setLoadingDetail] = useState(false)
  const [sitesSyncedAt, setSitesSyncedAt] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [oauthLoading, setOauthLoading] = useState(false)

  // Tools tab state
  const [sitemapInput, setSitemapInput] = useState('')
  const [inspectInput, setInspectInput] = useState('')
  const [inspecting, setInspecting] = useState(false)
  const [inspectResult, setInspectResult] = useState<any>(null)

  const isGoogleConnected = Boolean(googleAuth?.accessToken || googleAuth?.refreshToken)

  const fetchSummaryForSite = useCallback(
    async (siteUrl: string, targetDays: 7 | 28 | 90, tokenOverride?: string) => {
      setSummaries((prev) => ({
        ...prev,
        [siteUrl]: {
          ...(prev[siteUrl] || { clicks: 0, impressions: 0, ctr: 0, position: 0, daily: [], growthPct: null }),
          status: 'loading',
        },
      }))

      try {
        const token = tokenOverride || (await getValidGoogleToken())
        const dailyRaw = await gscApi.querySearchAnalytics(token, siteUrl, targetDays, 'date', 90)
        const daily = [...dailyRaw].sort((a, b) => (a.keys[0] || '').localeCompare(b.keys[0] || ''))
        const clicks = daily.reduce((s, r) => s + r.clicks, 0)
        const impressions = daily.reduce((s, r) => s + r.impressions, 0)
        const ctr = impressions > 0 ? (clicks / impressions) * 100 : 0
        const position = daily.length > 0 ? daily.reduce((s, r) => s + r.position, 0) / daily.length : 0
        const growthPct = computeGrowthPct(daily.map((d) => d.clicks))

        const summaryPayload: SiteSummaryState = {
          status: 'loaded',
          clicks,
          impressions,
          ctr,
          position,
          daily,
          growthPct,
        }
        const ts = await localDb.setCache('gsc', `summary:${targetDays}:${siteUrl}`, summaryPayload)

        setSummaries((prev) => ({
          ...prev,
          [siteUrl]: { ...summaryPayload, syncedAt: ts },
        }))
      } catch (err: any) {
        setSummaries((prev) => ({
          ...prev,
          [siteUrl]: {
            status: 'error',
            clicks: 0,
            impressions: 0,
            ctr: 0,
            position: 0,
            daily: [],
            growthPct: null,
            error: err?.message,
          },
        }))
      }
    },
    [getValidGoogleToken]
  )

  const syncAllSummaries = useCallback(
    async (siteList: GscSite[], targetDays: 7 | 28 | 90) => {
      if (siteList.length === 0) return
      try {
        const token = await getValidGoogleToken()
        const queue = [...siteList]
        const workers = Array.from({ length: Math.min(4, queue.length) }, async () => {
          while (queue.length > 0) {
            const next = queue.shift()
            if (next) await fetchSummaryForSite(next.siteUrl, targetDays, token)
          }
        })
        await Promise.all(workers)
      } catch {
        // handled per site
      }
    },
    [getValidGoogleToken, fetchSummaryForSite]
  )

  const loadSites = useCallback(async () => {
    if (!isGoogleConnected) return
    setLoadingSites(true)
    setError(null)
    try {
      const token = await getValidGoogleToken()
      const list = await gscApi.getSites(token)
      setSites(list)
      const ts = await localDb.setCache('gsc', 'sites', list)
      setSitesSyncedAt(ts)
      if (list.length > 0) {
        setSelectedSite((prev) => (prev && list.some((s) => s.siteUrl === prev) ? prev : list[0].siteUrl))
        await syncAllSummaries(list, days)
        addToast({ type: 'success', message: `Đã cập nhật ${list.length} sites vào DB local.` })
      }
    } catch (err: any) {
      const msg = err?.message || 'Không thể tải danh sách sites Search Console'
      setError(msg)
      addToast({ type: 'error', title: 'Lỗi Search Console', message: msg })
    } finally {
      setLoadingSites(false)
    }
  }, [isGoogleConnected, getValidGoogleToken, days, syncAllSummaries, addToast])

  // Load sites + cached summaries/details strictly from local SQLite DB on mount or timeframe switch
  const loadFromLocalDb = useCallback(async (targetDays: 7 | 28 | 90) => {
    const [cachedSites, allGscCache] = await Promise.all([
      localDb.getCache<GscSite[]>('gsc', 'sites'),
      localDb.getNamespaceCache<any>('gsc'),
    ])

    if (cachedSites) {
      setSites(cachedSites.data)
      setSitesSyncedAt(cachedSites.syncedAt)
      if (cachedSites.data.length > 0) {
        setSelectedSite((prev) =>
          prev && cachedSites.data.some((s) => s.siteUrl === prev) ? prev : cachedSites.data[0].siteUrl
        )
      }
    }

    const sumPrefix = `summary:${targetDays}:`
    const detPrefix = `detail:${targetDays}:`
    const nextSums: Record<string, SiteSummaryState> = {}
    const nextDets: Record<string, SiteDetailCache> = {}

    for (const [key, entry] of Object.entries(allGscCache)) {
      if (key.startsWith(sumPrefix)) {
        const siteUrl = key.slice(sumPrefix.length)
        nextSums[siteUrl] = { ...entry.data, status: 'loaded', syncedAt: entry.syncedAt }
      } else if (key.startsWith(detPrefix)) {
        const siteUrl = key.slice(detPrefix.length)
        nextDets[siteUrl] = { ...entry.data, syncedAt: entry.syncedAt }
      }
    }
    setSummaries(nextSums)
    setDetailsCache(nextDets)
  }, [])

  useEffect(() => {
    loadFromLocalDb(days)
  }, [days, loadFromLocalDb])

  const loadSiteDetail = useCallback(
    async (siteUrl: string, targetDays: 7 | 28 | 90) => {
      if (!isGoogleConnected || !siteUrl) return

      setLoadingDetail(true)
      try {
        const token = await getValidGoogleToken()
        const [dash, sitemaps] = await Promise.all([
          gscApi.fetchDashboard(token, siteUrl, targetDays),
          gscApi.getSitemaps(token, siteUrl).catch(() => [] as GscSitemap[]),
        ])

        const detailPayload: SiteDetailCache = { days: targetDays, ...dash, sitemaps }
        const detailTs = await localDb.setCache('gsc', `detail:${targetDays}:${siteUrl}`, detailPayload)

        setDetailsCache((prev) => ({
          ...prev,
          [siteUrl]: { ...detailPayload, syncedAt: detailTs },
        }))

        const clicks = dash.daily.reduce((s, r) => s + r.clicks, 0)
        const impressions = dash.daily.reduce((s, r) => s + r.impressions, 0)
        const ctr = impressions > 0 ? (clicks / impressions) * 100 : 0
        const position = dash.daily.length > 0 ? dash.daily.reduce((s, r) => s + r.position, 0) / dash.daily.length : 0
        const growthPct = computeGrowthPct(dash.daily.map((d) => d.clicks))
        const sumPayload: SiteSummaryState = {
          status: 'loaded',
          clicks,
          impressions,
          ctr,
          position,
          daily: dash.daily,
          growthPct,
        }
        const sumTs = await localDb.setCache('gsc', `summary:${targetDays}:${siteUrl}`, sumPayload)
        setSummaries((prev) => ({
          ...prev,
          [siteUrl]: { ...sumPayload, syncedAt: sumTs },
        }))
        addToast({ type: 'success', message: `Đã cập nhật dữ liệu ${formatSiteLabel(siteUrl)} vào DB.` })
      } catch (err: any) {
        addToast({ type: 'error', title: 'Lỗi tải chi tiết site', message: err?.message })
      } finally {
        setLoadingDetail(false)
      }
    },
    [isGoogleConnected, getValidGoogleToken, addToast]
  )

  useEffect(() => {
    setDetailFilter('')
  }, [selectedSite])

  const handleDaysChange = (nextDays: 7 | 28 | 90) => {
    setDays(nextDays)
  }

  // Bucket counts & filtered/sorted sites
  const bucketCounts = useMemo(() => {
    let traffic = 0
    let zero = 0
    let nodata = 0
    for (const s of sites) {
      const sum = summaries[s.siteUrl]
      if (!sum || sum.status !== 'loaded') nodata++
      else if (sum.clicks > 0) traffic++
      else zero++
    }
    return { all: sites.length, traffic, zero, nodata }
  }, [sites, summaries])

  const filteredSites = useMemo(() => {
    const q = siteSearch.trim().toLowerCase()
    return sites
      .filter((s) => {
        if (q && !formatSiteLabel(s.siteUrl).toLowerCase().includes(q)) return false
        const sum = summaries[s.siteUrl]
        if (filterBucket === 'traffic') return sum?.status === 'loaded' && sum.clicks > 0
        if (filterBucket === 'zero') return sum?.status === 'loaded' && sum.clicks === 0
        if (filterBucket === 'nodata') return !sum || sum.status !== 'loaded'
        return true
      })
      .sort((a, b) => {
        const sa = summaries[a.siteUrl]
        const sb = summaries[b.siteUrl]
        if (sortBy === 'clicks-desc') return (sb?.clicks ?? -1) - (sa?.clicks ?? -1)
        if (sortBy === 'clicks-asc') return (sa?.clicks ?? 999999999) - (sb?.clicks ?? 999999999)
        if (sortBy === 'imp-desc') return (sb?.impressions ?? -1) - (sa?.impressions ?? -1)
        return formatSiteLabel(a.siteUrl).localeCompare(formatSiteLabel(b.siteUrl))
      })
  }, [sites, summaries, siteSearch, filterBucket, sortBy])

  // Global top KPI bar aggregated across loaded sites
  const globalKpis = useMemo(() => {
    const loaded = Object.values(summaries).filter((s) => s.status === 'loaded')
    const clicks = loaded.reduce((s, x) => s + x.clicks, 0)
    const impressions = loaded.reduce((s, x) => s + x.impressions, 0)
    const ctr = impressions > 0 ? (clicks / impressions) * 100 : 0
    const withPos = loaded.filter((x) => x.position > 0)
    const avgPos = withPos.length > 0 ? withPos.reduce((s, x) => s + x.position, 0) / withPos.length : 0
    return { totalSites: sites.length, clicks, impressions, ctr, avgPos }
  }, [sites.length, summaries])

  const activeDetail = detailsCache[selectedSite]

  const quickWins = useMemo(() => {
    if (!activeDetail) return []
    return [...activeDetail.topQueries]
      .filter((q) => q.position >= 4 && q.position <= 20 && q.impressions >= 10)
      .sort((a, b) => b.impressions - a.impressions)
  }, [activeDetail])

  const filteredQueries = useMemo(() => {
    const list = activeDetail?.topQueries || []
    const q = detailFilter.trim().toLowerCase()
    return q ? list.filter((r) => (r.keys[0] || '').toLowerCase().includes(q)) : list
  }, [activeDetail, detailFilter])

  const filteredPages = useMemo(() => {
    const list = activeDetail?.topPages || []
    const q = detailFilter.trim().toLowerCase()
    return q ? list.filter((r) => (r.keys[0] || '').toLowerCase().includes(q)) : list
  }, [activeDetail, detailFilter])

  const filteredQuickWins = useMemo(() => {
    const q = detailFilter.trim().toLowerCase()
    return q ? quickWins.filter((r) => (r.keys[0] || '').toLowerCase().includes(q)) : quickWins
  }, [quickWins, detailFilter])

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

  const handleInspect = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedSite || !inspectInput.trim()) return
    setInspecting(true)
    setInspectResult(null)
    try {
      const token = await getValidGoogleToken()
      const res = await gscApi.inspectUrl(token, selectedSite, inspectInput)
      setInspectResult(res)
    } catch (err: any) {
      addToast({ type: 'error', title: 'Lỗi URL Inspection', message: err?.message })
    } finally {
      setInspecting(false)
    }
  }

  const handleSubmitSitemap = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedSite || !sitemapInput.trim()) return
    try {
      const token = await getValidGoogleToken()
      await gscApi.submitSitemap(token, selectedSite, sitemapInput.trim())
      setSitemapInput('')
      addToast({ type: 'success', message: 'Đã gửi sitemap lên Google Search Console' })
      loadSiteDetail(selectedSite, days)
    } catch (err: any) {
      addToast({ type: 'error', message: err?.message || 'Không thể gửi sitemap' })
    }
  }

  if (!isGoogleConnected) {
    return (
      <div className="flex-1 h-full flex items-center justify-center p-6 animate-fade-in">
        <div className="max-w-md p-6 rounded-2xl glass-card text-center space-y-4">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center text-indigo-400">
            <Search size={24} />
          </div>
          <div className="space-y-1.5">
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">Chưa kết nối Google Search Console</h3>
            <p className="text-xs text-[var(--text-muted)]">
              Kết nối qua Google OAuth 2.0 (Redirect URI:{' '}
              <code className="text-indigo-400">http://localhost:9000/auth/google/callback</code>) trong Settings.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            {googleAuth?.clientId && (
              <button
                onClick={handleOAuthConnect}
                disabled={oauthLoading}
                className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-medium inline-flex items-center gap-2 transition-colors"
              >
                {oauthLoading ? <Loader2 size={14} className="animate-spin" /> : <ExternalLink size={14} />}
                <span>Đăng nhập Google (OAuth 2.0)</span>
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
      {/* Top KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-3 shrink-0">
        {[
          { label: 'Tổng Sites', val: globalKpis.totalSites.toLocaleString(), icon: Globe2, color: 'text-indigo-400' },
          { label: 'Tổng Clicks', val: globalKpis.clicks.toLocaleString(), icon: MousePointerClick, color: 'text-emerald-400' },
          { label: 'Hiển thị', val: globalKpis.impressions.toLocaleString(), icon: Eye, color: 'text-sky-400' },
          { label: 'CTR TB', val: `${globalKpis.ctr.toFixed(2)}%`, icon: Percent, color: 'text-amber-400' },
          { label: 'Vị trí TB', val: globalKpis.avgPos > 0 ? globalKpis.avgPos.toFixed(1) : '—', icon: Award, color: 'text-violet-400' },
        ].map((k) => {
          const Icon = k.icon
          return (
            <div key={k.label} className="px-3.5 py-2.5 rounded-xl glass-card flex items-center justify-between">
              <div>
                <div className="text-[10px] text-[var(--text-muted)]">{k.label}</div>
                <div className="text-base font-bold font-mono text-[var(--text-primary)]">{k.val}</div>
              </div>
              <Icon size={17} className={k.color} />
            </div>
          )
        })}

        <div className="px-3 py-2 rounded-xl glass-card flex items-center justify-between gap-2">
          <div className="flex items-center gap-1 bg-[var(--bg-base)] p-0.5 rounded-lg border border-[var(--border-subtle)] text-[10px]">
            {([7, 28, 90] as const).map((d) => (
              <button
                key={d}
                onClick={() => handleDaysChange(d)}
                className={`px-2 py-1 rounded-md font-medium ${
                  days === d ? 'bg-indigo-600/20 text-indigo-400 font-semibold' : 'text-[var(--text-muted)]'
                }`}
              >
                {d}d
              </button>
            ))}
          </div>
          <button
            onClick={loadSites}
            disabled={loadingSites}
            title="Cập nhật danh sách sites & tổng quan từ Google vào DB local"
            className="px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-[11px] font-medium flex items-center gap-1"
          >
            <RotateCw size={12} className={loadingSites ? 'animate-spin' : ''} />
            <span>Cập nhật</span>
          </button>
        </div>
      </div>

      {/* Master-Detail Split View */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-4 overflow-hidden">
        {/* Left Col: Master Sites List */}
        <div className="lg:col-span-5 flex flex-col overflow-hidden glass-card rounded-2xl p-4 gap-3">
          {/* Search + Sort */}
          <div className="flex items-center gap-2 shrink-0">
            <div className="relative flex-1">
              <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                type="text"
                placeholder="Tìm tên miền..."
                value={siteSearch}
                onChange={(e) => setSiteSearch(e.target.value)}
                className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] focus:border-indigo-500 text-xs text-[var(--text-primary)] outline-none"
              />
            </div>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
              className="px-2.5 py-1.5 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] text-[11px] text-[var(--text-primary)] outline-none"
            >
              <option value="clicks-desc">Clicks: Cao → Thấp</option>
              <option value="clicks-asc">Clicks: Thấp → Cao</option>
              <option value="imp-desc">Hiển thị: Cao → Thấp</option>
              <option value="name-asc">Tên: A → Z</option>
            </select>
          </div>

          {/* Filter Pills */}
          <div className="flex flex-wrap items-center gap-1.5 shrink-0 pb-2 border-b border-[var(--border-subtle)]">
            {[
              { id: 'all', label: `Tất cả (${bucketCounts.all})` },
              { id: 'traffic', label: `Có traffic (${bucketCounts.traffic})` },
              { id: 'zero', label: `0 Click (${bucketCounts.zero})` },
              { id: 'nodata', label: `Chưa có data (${bucketCounts.nodata})` },
            ].map((pill) => (
              <button
                key={pill.id}
                onClick={() => setFilterBucket(pill.id as FilterBucket)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors ${
                  filterBucket === pill.id
                    ? 'bg-indigo-600/20 border-indigo-500/40 text-indigo-400 font-semibold'
                    : 'bg-[var(--bg-base)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {pill.label}
              </button>
            ))}
          </div>

          {/* Site Cards List */}
          <div className="flex-1 overflow-y-auto space-y-2 pr-1">
            {loadingSites ? (
              <div className="py-12 flex flex-col items-center justify-center gap-2 text-xs text-[var(--text-muted)]">
                <Loader2 size={20} className="animate-spin text-indigo-400" />
                <span>Đang tải danh sách sites...</span>
              </div>
            ) : error ? (
              <div className="py-10 text-center text-xs text-rose-400 space-y-2">
                <AlertCircle size={22} className="mx-auto" />
                <div>{error}</div>
              </div>
            ) : filteredSites.length === 0 ? (
              <div className="py-12 text-center text-xs text-[var(--text-muted)] space-y-3">
                <div>
                  {!sitesSyncedAt && sites.length === 0
                    ? 'Chưa có dữ liệu Search Console trong DB local.'
                    : 'Không có site nào khớp bộ lọc.'}
                </div>
                {!sitesSyncedAt && sites.length === 0 && (
                  <button
                    onClick={loadSites}
                    className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium"
                  >
                    Cập nhật từ Search Console
                  </button>
                )}
              </div>
            ) : (
              filteredSites.map((s) => {
                const isSelected = selectedSite === s.siteUrl
                const sum = summaries[s.siteUrl]
                const growth = sum?.growthPct

                return (
                  <div
                    key={s.siteUrl}
                    onClick={() => setSelectedSite(s.siteUrl)}
                    className={`p-3.5 rounded-xl border cursor-pointer transition-all space-y-2.5 ${
                      isSelected
                        ? 'bg-indigo-500/10 border-indigo-500/40 shadow-[0_0_14px_rgba(99,102,241,0.12)]'
                        : 'bg-[var(--bg-base)] border-[var(--border-subtle)] hover:border-[var(--border-mid)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-xs font-semibold text-[var(--text-primary)] truncate">
                          {formatSiteLabel(s.siteUrl)}
                        </span>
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
                          values={(sum?.daily || []).map((d) => d.clicks)}
                          color={growth !== null && growth !== undefined && growth < 0 ? '#f43f5e' : '#10b981'}
                        />
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            fetchSummaryForSite(s.siteUrl, days)
                            if (isSelected) loadSiteDetail(s.siteUrl, days)
                          }}
                          title="Đồng bộ site này"
                          className="p-1 rounded-lg hover:bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:text-indigo-400"
                        >
                          <RotateCw size={12} className={sum?.status === 'loading' ? 'animate-spin text-indigo-400' : ''} />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-4 gap-2 pt-2 border-t border-[var(--border-subtle)] text-[10px]">
                      <div>
                        <div className="text-[var(--text-muted)]">Clicks</div>
                        <div className="font-mono font-bold text-xs text-[var(--text-primary)]">
                          {sum?.status === 'loaded' ? sum.clicks.toLocaleString() : '—'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[var(--text-muted)]">Hiển thị</div>
                        <div className="font-mono font-semibold text-xs text-[var(--text-secondary)]">
                          {sum?.status === 'loaded' ? sum.impressions.toLocaleString() : '—'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[var(--text-muted)]">CTR</div>
                        <div className="font-mono font-semibold text-xs text-[var(--text-secondary)]">
                          {sum?.status === 'loaded' ? `${sum.ctr.toFixed(2)}%` : '—'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[var(--text-muted)]">Vị trí</div>
                        <div className="font-mono font-semibold text-xs text-[var(--text-secondary)]">
                          {sum?.status === 'loaded' && sum.position > 0 ? sum.position.toFixed(1) : '—'}
                        </div>
                      </div>
                    </div>
                  </div>
                )
              })
            )}
          </div>
        </div>

        {/* Right Col: Selected Site Detail Panel */}
        <div className="lg:col-span-7 flex flex-col overflow-hidden glass-card rounded-2xl p-5 gap-3.5">
          {!selectedSite ? (
            <div className="flex-1 flex items-center justify-center text-xs text-[var(--text-muted)]">
              Chọn một site bên trái để xem chi tiết từ khóa, trang đích và dashboard.
            </div>
          ) : (
            <>
              {/* Detail Header */}
              <div className="flex flex-wrap items-center justify-between gap-3 shrink-0">
                <div className="min-w-0">
                  <a
                    href={getSiteHref(selectedSite)}
                    target="_blank"
                    rel="noreferrer"
                    className="text-sm font-bold text-[var(--text-primary)] hover:text-indigo-400 inline-flex items-center gap-1.5 truncate"
                  >
                    <span>{formatSiteLabel(selectedSite)}</span>
                    <ExternalLink size={13} className="text-[var(--text-muted)]" />
                  </a>
                  <div className="text-[11px] font-mono text-[var(--text-muted)] truncate">
                    {selectedSite} {activeDetail?.syncedAt ? `• DB: ${formatSyncedAt(activeDetail.syncedAt)}` : '• Chưa cập nhật chi tiết'}
                  </div>
                </div>

                <button
                  onClick={() => loadSiteDetail(selectedSite, days)}
                  disabled={loadingDetail}
                  className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-medium flex items-center gap-2 transition-colors shrink-0"
                >
                  <RotateCw size={13} className={loadingDetail ? 'animate-spin' : ''} />
                  <span>Cập nhật {days} ngày</span>
                </button>
              </div>

              {/* Sub-tabs */}
              <div className="flex flex-wrap items-center gap-1.5 pb-2.5 border-b border-[var(--border-subtle)] shrink-0">
                {[
                  { id: 'queries', label: 'Từ khóa', icon: TrendingUp },
                  { id: 'pages', label: 'Trang đích', icon: BarChart3 },
                  { id: 'quick-wins', label: 'Cơ hội Quick Wins', icon: Sparkles, badge: quickWins.length },
                  { id: 'countries', label: 'Quốc gia', icon: Globe2 },
                  { id: 'devices', label: 'Thiết bị', icon: Monitor },
                  { id: 'dashboard', label: 'Dashboard', icon: MousePointerClick },
                  { id: 'tools', label: 'Inspect & Sitemap', icon: Wrench },
                ].map((tab) => {
                  const Icon = tab.icon
                  const isActive = activeTab === tab.id
                  return (
                    <button
                      key={tab.id}
                      onClick={() => setActiveTab(tab.id as GscDetailTab)}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium flex items-center gap-1.5 transition-all ${
                        isActive
                          ? 'bg-indigo-600/20 text-indigo-400 border border-indigo-500/30 font-semibold'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-base)] border border-transparent'
                      }`}
                    >
                      <Icon size={12} />
                      <span>{tab.label}</span>
                      {tab.badge !== undefined && tab.badge > 0 && (
                        <span className="px-1.5 py-0.5 rounded-full bg-[var(--bg-base)] text-[10px] font-mono text-[var(--text-muted)]">
                          {tab.badge}
                        </span>
                      )}
                    </button>
                  )
                })}
              </div>

              {/* Detail Content */}
              <div className="flex-1 overflow-y-auto pr-1">
                {loadingDetail && !activeDetail ? (
                  <div className="py-16 flex flex-col items-center justify-center gap-2 text-xs text-[var(--text-muted)]">
                    <Loader2 size={22} className="animate-spin text-indigo-400" />
                    <span>Đang tải dữ liệu Search Console cho {formatSiteLabel(selectedSite)}...</span>
                  </div>
                ) : !activeDetail && activeTab !== 'tools' ? (
                  <div className="py-16 flex flex-col items-center justify-center gap-3 text-center text-xs text-[var(--text-muted)]">
                    <div>
                      Chưa có chi tiết {days} ngày cho{' '}
                      <span className="font-semibold text-[var(--text-primary)]">{formatSiteLabel(selectedSite)}</span> trong DB local.
                    </div>
                    <button
                      onClick={() => loadSiteDetail(selectedSite, days)}
                      className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium flex items-center gap-1.5"
                    >
                      <RotateCw size={12} />
                      <span>Cập nhật {days} ngày</span>
                    </button>
                  </div>
                ) : activeTab === 'queries' ? (
                  <div className="space-y-3">
                    <DataActionToolbar
                      totalCount={filteredQueries.length}
                      unitLabel="từ khóa"
                      searchValue={detailFilter}
                      onSearchChange={setDetailFilter}
                      searchPlaceholder="Lọc từ khóa tìm kiếm..."
                      websiteUrl={getSiteHref(selectedSite)}
                      siteDomain={formatSiteLabel(selectedSite)}
                      copyLabel="Sao chép từ khóa"
                      onCopyAll={async () => {
                        await copyToClipboard(filteredQueries.map((r) => r.keys[0]).join('\n'))
                        addToast({ type: 'success', message: `Đã sao chép ${filteredQueries.length} từ khóa` })
                      }}
                      onDownloadTxt={() =>
                        downloadTxtFile(
                          `${formatSiteLabel(selectedSite)}_keywords.txt`,
                          filteredQueries.map((r) => r.keys[0])
                        )
                      }
                    />
                    <div className="space-y-1.5">
                      {filteredQueries.length === 0 ? (
                        <div className="py-10 text-center text-xs text-[var(--text-muted)]">
                          Chưa có từ khóa nào khớp.
                        </div>
                      ) : (
                        filteredQueries.map((r) => (
                          <div
                            key={r.keys[0]}
                            className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] text-xs"
                          >
                            <span className="font-mono text-[11px] text-[var(--text-primary)] truncate flex-1">
                              {r.keys[0]}
                            </span>
                            <div className="flex items-center gap-3 shrink-0 font-mono text-[11px]">
                              <span className="text-indigo-400 font-semibold">{r.clicks.toLocaleString()} clicks</span>
                              <span className="text-sky-400">{r.impressions.toLocaleString()} imp</span>
                              <span className="text-emerald-400">{(r.ctr * 100).toFixed(1)}%</span>
                              <span className="text-amber-400">#{r.position.toFixed(1)}</span>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                ) : activeTab === 'pages' ? (
                  <div className="space-y-3">
                    <DataActionToolbar
                      totalCount={filteredPages.length}
                      unitLabel="trang đích"
                      searchValue={detailFilter}
                      onSearchChange={setDetailFilter}
                      searchPlaceholder="Lọc đường dẫn URL..."
                      websiteUrl={getSiteHref(selectedSite)}
                      siteDomain={formatSiteLabel(selectedSite)}
                      copyLabel="Sao chép URL"
                      onCopyAll={async () => {
                        await copyToClipboard(filteredPages.map((r) => r.keys[0]).join('\n'))
                        addToast({ type: 'success', message: `Đã sao chép ${filteredPages.length} URL` })
                      }}
                      onDownloadTxt={() =>
                        downloadTxtFile(
                          `${formatSiteLabel(selectedSite)}_pages.txt`,
                          filteredPages.map((r) => r.keys[0])
                        )
                      }
                    />
                    <div className="space-y-1.5">
                      {filteredPages.length === 0 ? (
                        <div className="py-10 text-center text-xs text-[var(--text-muted)]">
                          Chưa có dữ liệu trang đích.
                        </div>
                      ) : (
                        filteredPages.map((r) => (
                          <div
                            key={r.keys[0]}
                            className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] text-xs"
                          >
                            <span className="font-mono text-[11px] text-[var(--text-primary)] truncate flex-1">
                              {r.keys[0]}
                            </span>
                            <div className="flex items-center gap-3 shrink-0 font-mono text-[11px]">
                              <span className="text-emerald-400 font-semibold">{r.clicks.toLocaleString()} clicks</span>
                              <span className="text-sky-400">{r.impressions.toLocaleString()} imp</span>
                              <span className="text-amber-400">#{r.position.toFixed(1)}</span>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                ) : activeTab === 'quick-wins' ? (
                  <div className="space-y-3">
                    <DataActionToolbar
                      totalCount={filteredQuickWins.length}
                      unitLabel="từ khóa cơ hội (vị trí #4–#20, hiển thị ≥ 10)"
                      searchValue={detailFilter}
                      onSearchChange={setDetailFilter}
                      searchPlaceholder="Lọc từ khóa Quick Wins..."
                      websiteUrl={getSiteHref(selectedSite)}
                      siteDomain={formatSiteLabel(selectedSite)}
                      copyLabel="Sao chép Quick Wins"
                      onCopyAll={async () => {
                        await copyToClipboard(filteredQuickWins.map((r) => r.keys[0]).join('\n'))
                        addToast({ type: 'success', message: `Đã sao chép ${filteredQuickWins.length} từ khóa` })
                      }}
                      onDownloadTxt={() =>
                        downloadTxtFile(
                          `${formatSiteLabel(selectedSite)}_quick_wins.txt`,
                          filteredQuickWins.map((r) => r.keys[0])
                        )
                      }
                    />
                    <div className="space-y-1.5">
                      {filteredQuickWins.length === 0 ? (
                        <div className="py-10 text-center text-xs text-[var(--text-muted)]">
                          Không phát hiện từ khóa nào ở vùng vị trí #4–#20.
                        </div>
                      ) : (
                        filteredQuickWins.map((r) => (
                          <div
                            key={r.keys[0]}
                            className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] text-xs"
                          >
                            <span className="font-mono text-[11px] text-[var(--text-primary)] truncate flex-1">
                              {r.keys[0]}
                            </span>
                            <div className="flex items-center gap-3 shrink-0 font-mono text-[11px]">
                              <span className="text-amber-400 font-semibold">#{r.position.toFixed(1)}</span>
                              <span className="text-sky-400">{r.impressions.toLocaleString()} imp</span>
                              <span className="text-indigo-400">{r.clicks.toLocaleString()} clicks</span>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                ) : activeTab === 'countries' ? (
                  <HorizontalShareList
                    title="Phân bổ theo Quốc gia"
                    items={(activeDetail?.countries || []).map((c) => ({
                      label: (c.keys[0] || '').toUpperCase(),
                      value: c.clicks,
                      subtext: `${c.impressions.toLocaleString()} imp • CTR ${(c.ctr * 100).toFixed(1)}% • #${c.position.toFixed(1)}`,
                    }))}
                    barColor="#eab308"
                    valueSuffix=" clicks"
                  />
                ) : activeTab === 'devices' ? (
                  <HorizontalShareList
                    title="Phân bổ theo Thiết bị"
                    items={(activeDetail?.devices || []).map((d) => ({
                      label: d.keys[0] || '',
                      value: d.clicks,
                      subtext: `${d.impressions.toLocaleString()} imp • CTR ${(d.ctr * 100).toFixed(1)}% • #${d.position.toFixed(1)}`,
                    }))}
                    barColor="#38bdf8"
                    valueSuffix=" clicks"
                  />
                ) : activeTab === 'dashboard' ? (
                  <TrendAreaChart
                    title={`Biểu đồ Clicks & Impressions (${days} ngày)`}
                    subtitle={formatSiteLabel(selectedSite)}
                    points={(activeDetail?.daily || []).map((d) => ({
                      label: d.keys[0]?.slice(5) || '',
                      primary: d.clicks,
                      secondary: d.impressions,
                    }))}
                    primaryLabel="Clicks"
                    secondaryLabel="Impressions"
                    primaryColor="#6366f1"
                    secondaryColor="#38bdf8"
                  />
                ) : (
                  <div className="space-y-5">
                    {/* URL Inspect */}
                    <div className="space-y-3">
                      <h4 className="text-xs font-semibold text-[var(--text-primary)]">Kiểm tra Index URL</h4>
                      <form onSubmit={handleInspect} className="flex items-center gap-2">
                        <input
                          type="text"
                          placeholder={`https://${formatSiteLabel(selectedSite)}/...`}
                          value={inspectInput}
                          onChange={(e) => setInspectInput(e.target.value)}
                          className="flex-1 px-3 py-2 rounded-lg bg-[var(--bg-base)] border border-[var(--border-subtle)] focus:border-indigo-500 text-xs font-mono text-[var(--text-primary)] outline-none"
                          required
                        />
                        <button
                          type="submit"
                          disabled={inspecting}
                          className="px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-medium flex items-center gap-1.5"
                        >
                          {inspecting ? <Loader2 size={13} className="animate-spin" /> : <Search size={13} />}
                          <span>Kiểm tra</span>
                        </button>
                      </form>
                      {inspectResult && (
                        <div className="p-3.5 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] space-y-2 text-xs">
                          <div className="flex items-center gap-2 font-semibold text-emerald-400">
                            <CheckCircle2 size={14} />
                            <span>{inspectResult.indexStatusResult?.coverageState || 'Kết quả'}</span>
                          </div>
                          <div className="grid grid-cols-2 gap-2 font-mono text-[11px] text-[var(--text-secondary)]">
                            <div>Verdict: {inspectResult.indexStatusResult?.verdict || 'N/A'}</div>
                            <div>State: {inspectResult.indexStatusResult?.indexingState || 'N/A'}</div>
                            <div>Crawl: {inspectResult.indexStatusResult?.lastCrawlTime || 'N/A'}</div>
                            <div className="truncate">
                              Canonical: {inspectResult.indexStatusResult?.googleCanonical || 'N/A'}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Sitemaps */}
                    <div className="space-y-3 pt-3 border-t border-[var(--border-subtle)]">
                      <h4 className="text-xs font-semibold text-[var(--text-primary)]">Quản lý Sitemaps</h4>
                      <form onSubmit={handleSubmitSitemap} className="flex items-center gap-2">
                        <input
                          type="text"
                          placeholder={`https://${formatSiteLabel(selectedSite)}/sitemap.xml`}
                          value={sitemapInput}
                          onChange={(e) => setSitemapInput(e.target.value)}
                          className="flex-1 px-3 py-2 rounded-lg bg-[var(--bg-base)] border border-[var(--border-subtle)] focus:border-indigo-500 text-xs font-mono text-[var(--text-primary)] outline-none"
                          required
                        />
                        <button
                          type="submit"
                          className="px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium flex items-center gap-1.5"
                        >
                          <Send size={13} />
                          <span>Gửi Sitemap</span>
                        </button>
                      </form>
                      <div className="space-y-1.5">
                        {(activeDetail?.sitemaps || []).length === 0 ? (
                          <div className="py-4 text-center text-xs text-[var(--text-muted)]">
                            Chưa có sitemap nào.
                          </div>
                        ) : (
                          (activeDetail?.sitemaps || []).map((sm) => (
                            <div
                              key={sm.path}
                              className="p-2.5 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] flex items-center justify-between gap-3 text-xs"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <FileText size={13} className="text-indigo-400 shrink-0" />
                                <span className="font-mono text-[11px] truncate">{sm.path}</span>
                              </div>
                              <div className="flex items-center gap-2 text-[10px] font-mono shrink-0">
                                <span className="text-amber-400">W:{sm.warnings || 0}</span>
                                <span className="text-rose-400">E:{sm.errors || 0}</span>
                              </div>
                            </div>
                          ))
                        )}
                      </div>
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
