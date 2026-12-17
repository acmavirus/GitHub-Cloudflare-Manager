import React, { useState, useEffect, useMemo, useCallback } from 'react'
import {
  Compass,
  MousePointerClick,
  Eye,
  Bug,
  Send,
  RotateCw,
  Loader2,
  AlertCircle,
  Settings,
  ExternalLink,
  Search,
  TrendingUp,
  Sparkles,
  Calendar,
  Activity,
  BarChart3,
  Globe2,
} from 'lucide-react'
import { useAppStore } from '../../lib/useAppStore'
import { BingCrawlStat, BingQueryStat, BingQuota, BingSite, BingTrafficStat } from '../../types'
import { bingApi, formatBingDate } from './api'
import { copyToClipboard } from '../../lib/utils'
import { localDb, formatSyncedAt } from '../../lib/db'
import {
  TrendAreaChart,
  MiniSparkline,
  DataActionToolbar,
  computeGrowthPct,
  downloadTxtFile,
} from '../../components/common/DashboardCharts'

type BingDetailTab = 'queries' | 'quick-wins' | 'traffic' | 'crawl' | 'dashboard' | 'submit'
type FilterBucket = 'all' | 'traffic' | 'zero' | 'nodata'
type SortOption = 'clicks-desc' | 'clicks-asc' | 'imp-desc' | 'name-asc'

interface BingSiteData {
  status: 'loading' | 'loaded' | 'error'
  clicks: number
  impressions: number
  inIndex: number
  crawlErrors: number
  growthPct: number | null
  quota: BingQuota | null
  queries: BingQueryStat[]
  traffic: BingTrafficStat[]
  crawlStats: BingCrawlStat[]
  syncedAt?: string
  error?: string
}

function formatSiteLabel(url: string): string {
  return url.replace(/^https?:\/\//, '').replace(/\/$/, '')
}

export const BingWebmasterView: React.FC = () => {
  const { bingApiKey, openSettings, addToast } = useAppStore()

  const [sites, setSites] = useState<BingSite[]>([])
  const [selectedSite, setSelectedSite] = useState('')
  const [activeTab, setActiveTab] = useState<BingDetailTab>('queries')

  const [siteSearch, setSiteSearch] = useState('')
  const [sortBy, setSortBy] = useState<SortOption>('clicks-desc')
  const [filterBucket, setFilterBucket] = useState<FilterBucket>('all')
  const [siteDataMap, setSiteDataMap] = useState<Record<string, BingSiteData>>({})
  const [detailFilter, setDetailFilter] = useState('')

  const [loadingSites, setLoadingSites] = useState(false)
  const [sitesSyncedAt, setSitesSyncedAt] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [urlsText, setUrlsText] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const fetchSiteData = useCallback(
    async (siteUrl: string) => {
      if (!bingApiKey) return
      setSiteDataMap((prev) => ({
        ...prev,
        [siteUrl]: {
          ...(prev[siteUrl] || {
            clicks: 0,
            impressions: 0,
            inIndex: 0,
            crawlErrors: 0,
            growthPct: null,
            quota: null,
            queries: [],
            traffic: [],
            crawlStats: [],
          }),
          status: 'loading',
        },
      }))

      try {
        const [qData, qStats, tStats, cStats] = await Promise.all([
          bingApi.getQuota(bingApiKey, siteUrl).catch(() => null),
          bingApi.getQueryStats(bingApiKey, siteUrl).catch(() => [] as BingQueryStat[]),
          bingApi.getTrafficStats(bingApiKey, siteUrl).catch(() => [] as BingTrafficStat[]),
          bingApi.getCrawlStats(bingApiKey, siteUrl).catch(() => [] as BingCrawlStat[]),
        ])

        const traffic = Array.isArray(tStats) ? tStats : []
        const crawlStats = Array.isArray(cStats) ? cStats : []
        const queries = Array.isArray(qStats) ? qStats : []
        const clicks = traffic.reduce((s, t) => s + (t.Clicks || 0), 0)
        const impressions = traffic.reduce((s, t) => s + (t.Impressions || 0), 0)
        const latestCrawl = crawlStats[crawlStats.length - 1]
        const growthPct = computeGrowthPct(traffic.map((t) => t.Clicks || 0))

        const payload: BingSiteData = {
          status: 'loaded',
          clicks,
          impressions,
          inIndex: latestCrawl?.InIndex ?? 0,
          crawlErrors: latestCrawl?.CrawlErrors ?? 0,
          growthPct,
          quota: qData,
          queries,
          traffic,
          crawlStats,
        }
        const ts = await localDb.setCache('bing', `site:${siteUrl}`, payload)

        setSiteDataMap((prev) => ({
          ...prev,
          [siteUrl]: { ...payload, syncedAt: ts },
        }))
      } catch (err: any) {
        setSiteDataMap((prev) => ({
          ...prev,
          [siteUrl]: {
            status: 'error',
            clicks: 0,
            impressions: 0,
            inIndex: 0,
            crawlErrors: 0,
            growthPct: null,
            quota: null,
            queries: [],
            traffic: [],
            crawlStats: [],
            error: err?.message,
          },
        }))
      }
    },
    [bingApiKey]
  )

  const syncAllSites = useCallback(
    async (siteList: BingSite[]) => {
      const queue = [...siteList]
      const workers = Array.from({ length: Math.min(3, queue.length) }, async () => {
        while (queue.length > 0) {
          const next = queue.shift()
          if (next) await fetchSiteData(next.Url)
        }
      })
      await Promise.all(workers)
    },
    [fetchSiteData]
  )

  const loadSites = useCallback(async () => {
    if (!bingApiKey) return
    setLoadingSites(true)
    setError(null)
    try {
      const list = await bingApi.getSites(bingApiKey)
      setSites(list)
      const ts = await localDb.setCache('bing', 'sites', list)
      setSitesSyncedAt(ts)
      if (list.length > 0) {
        setSelectedSite((prev) => (prev && list.some((s) => s.Url === prev) ? prev : list[0].Url))
        await syncAllSites(list)
        addToast({ type: 'success', message: `Đã cập nhật ${list.length} sites Bing vào DB local.` })
      }
    } catch (err: any) {
      const msg = err?.message || 'Không thể tải danh sách sites từ Bing Webmaster'
      setError(msg)
      addToast({ type: 'error', title: 'Lỗi Bing Webmaster', message: msg })
    } finally {
      setLoadingSites(false)
    }
  }, [bingApiKey, syncAllSites, addToast])

  useEffect(() => {
    let active = true
    Promise.all([
      localDb.getCache<BingSite[]>('bing', 'sites'),
      localDb.getNamespaceCache<BingSiteData>('bing'),
    ]).then(([cachedSites, allBingCache]) => {
      if (!active) return
      if (cachedSites) {
        setSites(cachedSites.data)
        setSitesSyncedAt(cachedSites.syncedAt)
        if (cachedSites.data.length > 0) {
          setSelectedSite((prev) =>
            prev && cachedSites.data.some((s) => s.Url === prev) ? prev : cachedSites.data[0].Url
          )
        }
      }
      const nextMap: Record<string, BingSiteData> = {}
      for (const [k, entry] of Object.entries(allBingCache)) {
        if (k.startsWith('site:')) {
          nextMap[k.slice(5)] = { ...entry.data, status: 'loaded', syncedAt: entry.syncedAt }
        }
      }
      setSiteDataMap(nextMap)
    })
    return () => {
      active = false
    }
  }, [bingApiKey])

  useEffect(() => {
    setDetailFilter('')
  }, [selectedSite])

  const bucketCounts = useMemo(() => {
    let traffic = 0
    let zero = 0
    let nodata = 0
    for (const s of sites) {
      const d = siteDataMap[s.Url]
      if (!d || d.status !== 'loaded') nodata++
      else if (d.clicks > 0) traffic++
      else zero++
    }
    return { all: sites.length, traffic, zero, nodata }
  }, [sites, siteDataMap])

  const filteredSites = useMemo(() => {
    const q = siteSearch.trim().toLowerCase()
    return sites
      .filter((s) => {
        if (q && !formatSiteLabel(s.Url).toLowerCase().includes(q)) return false
        const d = siteDataMap[s.Url]
        if (filterBucket === 'traffic') return d?.status === 'loaded' && d.clicks > 0
        if (filterBucket === 'zero') return d?.status === 'loaded' && d.clicks === 0
        if (filterBucket === 'nodata') return !d || d.status !== 'loaded'
        return true
      })
      .sort((a, b) => {
        const da = siteDataMap[a.Url]
        const db = siteDataMap[b.Url]
        if (sortBy === 'clicks-desc') return (db?.clicks ?? -1) - (da?.clicks ?? -1)
        if (sortBy === 'clicks-asc') return (da?.clicks ?? 999999999) - (db?.clicks ?? 999999999)
        if (sortBy === 'imp-desc') return (db?.impressions ?? -1) - (da?.impressions ?? -1)
        return formatSiteLabel(a.Url).localeCompare(formatSiteLabel(b.Url))
      })
  }, [sites, siteDataMap, siteSearch, filterBucket, sortBy])

  const globalKpis = useMemo(() => {
    const loaded = Object.values(siteDataMap).filter((d) => d.status === 'loaded')
    return {
      totalSites: sites.length,
      clicks: loaded.reduce((s, d) => s + d.clicks, 0),
      impressions: loaded.reduce((s, d) => s + d.impressions, 0),
      inIndex: loaded.reduce((s, d) => s + d.inIndex, 0),
      crawlErrors: loaded.reduce((s, d) => s + d.crawlErrors, 0),
    }
  }, [sites.length, siteDataMap])

  const activeData = siteDataMap[selectedSite]

  const quickWins = useMemo(() => {
    if (!activeData) return []
    return activeData.queries
      .filter((q) => {
        const pos = q.AvgImpressionPosition ?? q.AvgClickPosition ?? 0
        return pos >= 4 && pos <= 20 && (q.Impressions || 0) >= 10
      })
      .sort((a, b) => (b.Impressions || 0) - (a.Impressions || 0))
  }, [activeData])

  const filteredQueries = useMemo(() => {
    const list = activeData?.queries || []
    const q = detailFilter.trim().toLowerCase()
    return q ? list.filter((item) => item.Query.toLowerCase().includes(q)) : list
  }, [activeData, detailFilter])

  const filteredQuickWins = useMemo(() => {
    const q = detailFilter.trim().toLowerCase()
    return q ? quickWins.filter((item) => item.Query.toLowerCase().includes(q)) : quickWins
  }, [quickWins, detailFilter])

  const handleSubmitUrls = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!bingApiKey || !selectedSite) return

    const urlList = urlsText
      .split('\n')
      .map((u) => u.trim())
      .filter((u) => /^https?:\/\//i.test(u))

    if (urlList.length === 0) {
      addToast({ type: 'warning', message: 'Vui lòng nhập ít nhất 1 URL hợp lệ (http:// hoặc https://).' })
      return
    }

    setSubmitting(true)
    try {
      await bingApi.submitUrlBatch(bingApiKey, selectedSite, urlList)
      setUrlsText('')
      addToast({
        type: 'success',
        title: 'Đã gửi lên Bing Webmaster',
        message: `Đã submit ${urlList.length} URLs cho ${selectedSite}.`,
      })
      fetchSiteData(selectedSite)
    } catch (err: any) {
      addToast({ type: 'error', message: err?.message || 'Lỗi submit URL lên Bing' })
    } finally {
      setSubmitting(false)
    }
  }

  if (!bingApiKey) {
    return (
      <div className="flex-1 h-full flex items-center justify-center p-6 animate-fade-in">
        <div className="max-w-md p-6 rounded-2xl glass-card text-center space-y-4">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-sky-500/15 border border-sky-500/30 flex items-center justify-center text-sky-400">
            <Compass size={24} />
          </div>
          <div className="space-y-1.5">
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">Chưa cấu hình Bing Webmaster API Key</h3>
            <p className="text-xs text-[var(--text-muted)]">
              Thêm Bing Webmaster API Key trong Settings để xem thống kê tìm kiếm, crawl stats và submit URL trực tiếp.
            </p>
          </div>
          <button
            onClick={() => openSettings('seo')}
            className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-medium inline-flex items-center gap-2 transition-colors"
          >
            <Settings size={14} />
            <span>Mở Settings → SEO & GA4</span>
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="flex-1 h-full p-5 overflow-hidden flex flex-col gap-4 animate-fade-in select-none">
      {/* Top KPI Summary Strip */}
      <div className="flex flex-wrap xl:flex-nowrap items-stretch gap-3 shrink-0">
        <div className="flex-1 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 min-w-0">
          {[
            { label: 'Tổng Sites', val: globalKpis.totalSites.toLocaleString(), icon: Globe2, color: 'text-sky-400' },
            { label: 'Tổng Clicks', val: globalKpis.clicks.toLocaleString(), icon: MousePointerClick, color: 'text-emerald-400' },
            { label: 'Hiển thị', val: globalKpis.impressions.toLocaleString(), icon: Eye, color: 'text-indigo-400' },
            { label: 'Đã Index', val: globalKpis.inIndex.toLocaleString(), icon: Compass, color: 'text-cyan-400' },
            { label: 'Crawl Errors', val: globalKpis.crawlErrors.toLocaleString(), icon: Bug, color: 'text-amber-400' },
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
          <span className="text-[11px] font-mono text-[var(--text-muted)] whitespace-nowrap">Bing API</span>
          <button
            onClick={loadSites}
            disabled={loadingSites}
            title="Cập nhật toàn bộ dữ liệu Bing vào DB local"
            className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white text-[11px] font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0"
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
          <div className="flex items-center gap-2 shrink-0">
            <div className="relative flex-1">
              <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                type="text"
                placeholder="Tìm tên miền..."
                value={siteSearch}
                onChange={(e) => setSiteSearch(e.target.value)}
                className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] focus:border-sky-500 text-xs text-[var(--text-primary)] outline-none"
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
                    ? 'bg-sky-600/20 border-sky-500/40 text-sky-400 font-semibold'
                    : 'bg-[var(--bg-base)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {pill.label}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto space-y-2 pr-1">
            {loadingSites ? (
              <div className="py-12 flex flex-col items-center justify-center gap-2 text-xs text-[var(--text-muted)]">
                <Loader2 size={20} className="animate-spin text-sky-400" />
                <span>Đang tải danh sách sites Bing...</span>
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
                    ? 'Chưa có dữ liệu Bing Webmaster trong DB local.'
                    : 'Không có site nào khớp bộ lọc.'}
                </div>
                {!sitesSyncedAt && sites.length === 0 && (
                  <button
                    onClick={loadSites}
                    className="px-3.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-medium"
                  >
                    Cập nhật từ Bing
                  </button>
                )}
              </div>
            ) : (
              filteredSites.map((s) => {
                const isSelected = selectedSite === s.Url
                const d = siteDataMap[s.Url]
                const growth = d?.growthPct

                return (
                  <div
                    key={s.Url}
                    onClick={() => setSelectedSite(s.Url)}
                    className={`p-3.5 rounded-xl border cursor-pointer transition-all space-y-2.5 ${
                      isSelected
                        ? 'bg-sky-500/10 border-sky-500/40 shadow-[0_0_14px_rgba(56,189,248,0.12)]'
                        : 'bg-[var(--bg-base)] border-[var(--border-subtle)] hover:border-[var(--border-mid)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-xs font-semibold text-[var(--text-primary)] truncate">
                          {formatSiteLabel(s.Url)}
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
                          values={(d?.traffic || []).map((t) => t.Clicks || 0)}
                          color={growth !== null && growth !== undefined && growth < 0 ? '#f43f5e' : '#38bdf8'}
                        />
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            fetchSiteData(s.Url)
                          }}
                          title="Đồng bộ site này"
                          className="p-1 rounded-lg hover:bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:text-sky-400"
                        >
                          <RotateCw size={12} className={d?.status === 'loading' ? 'animate-spin text-sky-400' : ''} />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-4 gap-2 pt-2 border-t border-[var(--border-subtle)] text-[10px]">
                      <div>
                        <div className="text-[var(--text-muted)]">Clicks</div>
                        <div className="font-mono font-bold text-xs text-[var(--text-primary)]">
                          {d?.status === 'loaded' ? d.clicks.toLocaleString() : '—'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[var(--text-muted)]">Hiển thị</div>
                        <div className="font-mono font-semibold text-xs text-[var(--text-secondary)]">
                          {d?.status === 'loaded' ? d.impressions.toLocaleString() : '—'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[var(--text-muted)]">Index</div>
                        <div className="font-mono font-semibold text-xs text-[var(--text-secondary)]">
                          {d?.status === 'loaded' ? d.inIndex.toLocaleString() : '—'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[var(--text-muted)]">Crawl Err</div>
                        <div className="font-mono font-semibold text-xs text-[var(--text-secondary)]">
                          {d?.status === 'loaded' ? d.crawlErrors.toLocaleString() : '—'}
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
              Chọn một site bên trái để xem chi tiết từ khóa, traffic, crawl và dashboard Bing.
            </div>
          ) : (
            <>
              {/* Detail Header */}
              <div className="flex flex-wrap items-center justify-between gap-3 shrink-0">
                <div className="min-w-0">
                  <a
                    href={selectedSite}
                    target="_blank"
                    rel="noreferrer"
                    className="text-sm font-bold text-[var(--text-primary)] hover:text-sky-400 inline-flex items-center gap-1.5 truncate"
                  >
                    <span>{formatSiteLabel(selectedSite)}</span>
                    <ExternalLink size={13} className="text-[var(--text-muted)]" />
                  </a>
                  <div className="text-[11px] font-mono text-[var(--text-muted)] truncate">
                    {selectedSite} {activeData?.syncedAt ? `• DB: ${formatSyncedAt(activeData.syncedAt)}` : '• Chưa cập nhật'}
                  </div>
                </div>

                <button
                  onClick={() => fetchSiteData(selectedSite)}
                  disabled={activeData?.status === 'loading'}
                  className="px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white text-xs font-medium flex items-center gap-2 transition-colors shrink-0"
                >
                  <RotateCw size={13} className={activeData?.status === 'loading' ? 'animate-spin' : ''} />
                  <span>Cập nhật dữ liệu</span>
                </button>
              </div>

              {/* Sub-tabs */}
              <div className="flex flex-wrap items-center gap-1.5 pb-2.5 border-b border-[var(--border-subtle)] shrink-0">
                {[
                  { id: 'queries', label: 'Từ khóa', icon: TrendingUp },
                  { id: 'quick-wins', label: 'Cơ hội Quick Wins', icon: Sparkles, badge: quickWins.length },
                  { id: 'traffic', label: 'Traffic theo ngày', icon: Calendar },
                  { id: 'crawl', label: 'Crawl & Index', icon: Activity },
                  { id: 'dashboard', label: 'Dashboard', icon: BarChart3 },
                  { id: 'submit', label: 'Submit URL', icon: Send },
                ].map((tab) => {
                  const Icon = tab.icon
                  const isActive = activeTab === tab.id
                  return (
                    <button
                      key={tab.id}
                      onClick={() => setActiveTab(tab.id as BingDetailTab)}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium flex items-center gap-1.5 transition-all ${
                        isActive
                          ? 'bg-sky-600/20 text-sky-400 border border-sky-500/30 font-semibold'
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
                {activeData?.status === 'loading' && activeData.queries.length === 0 && activeData.traffic.length === 0 ? (
                  <div className="py-16 flex flex-col items-center justify-center gap-2 text-xs text-[var(--text-muted)]">
                    <Loader2 size={22} className="animate-spin text-sky-400" />
                    <span>Đang tải dữ liệu Bing cho {formatSiteLabel(selectedSite)}...</span>
                  </div>
                ) : !activeData && activeTab !== 'submit' ? (
                  <div className="py-16 flex flex-col items-center justify-center gap-3 text-center text-xs text-[var(--text-muted)]">
                    <div>
                      Chưa có dữ liệu của <span className="font-semibold text-[var(--text-primary)]">{formatSiteLabel(selectedSite)}</span> trong DB local.
                    </div>
                    <button
                      onClick={() => fetchSiteData(selectedSite)}
                      className="px-3.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-medium flex items-center gap-1.5"
                    >
                      <RotateCw size={12} />
                      <span>Cập nhật dữ liệu</span>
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
                      websiteUrl={selectedSite}
                      siteDomain={formatSiteLabel(selectedSite)}
                      copyLabel="Sao chép từ khóa"
                      onCopyAll={async () => {
                        await copyToClipboard(filteredQueries.map((q) => q.Query).join('\n'))
                        addToast({ type: 'success', message: `Đã sao chép ${filteredQueries.length} từ khóa` })
                      }}
                      onDownloadTxt={() =>
                        downloadTxtFile(
                          `${formatSiteLabel(selectedSite)}_bing_keywords.txt`,
                          filteredQueries.map((q) => q.Query)
                        )
                      }
                    />
                    <div className="space-y-1.5">
                      {filteredQueries.length === 0 ? (
                        <div className="py-10 text-center text-xs text-[var(--text-muted)]">
                          Chưa có dữ liệu từ khóa.
                        </div>
                      ) : (
                        filteredQueries.slice(0, 100).map((q) => (
                          <div
                            key={q.Query}
                            className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] text-xs"
                          >
                            <span className="font-mono text-[11px] text-[var(--text-primary)] truncate flex-1">
                              {q.Query}
                            </span>
                            <div className="flex items-center gap-3 shrink-0 font-mono text-[11px]">
                              <span className="text-sky-400 font-semibold">{q.Clicks} clicks</span>
                              <span className="text-indigo-400">{q.Impressions} imp</span>
                              {q.AvgClickPosition !== undefined && (
                                <span className="text-amber-400">#{q.AvgClickPosition}</span>
                              )}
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
                      websiteUrl={selectedSite}
                      siteDomain={formatSiteLabel(selectedSite)}
                      copyLabel="Sao chép Quick Wins"
                      onCopyAll={async () => {
                        await copyToClipboard(filteredQuickWins.map((q) => q.Query).join('\n'))
                        addToast({ type: 'success', message: `Đã sao chép ${filteredQuickWins.length} từ khóa` })
                      }}
                      onDownloadTxt={() =>
                        downloadTxtFile(
                          `${formatSiteLabel(selectedSite)}_bing_quick_wins.txt`,
                          filteredQuickWins.map((q) => q.Query)
                        )
                      }
                    />
                    <div className="space-y-1.5">
                      {filteredQuickWins.length === 0 ? (
                        <div className="py-10 text-center text-xs text-[var(--text-muted)]">
                          Không phát hiện từ khóa nào ở vùng vị trí #4–#20.
                        </div>
                      ) : (
                        filteredQuickWins.map((q) => (
                          <div
                            key={q.Query}
                            className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] text-xs"
                          >
                            <span className="font-mono text-[11px] text-[var(--text-primary)] truncate flex-1">
                              {q.Query}
                            </span>
                            <div className="flex items-center gap-3 shrink-0 font-mono text-[11px]">
                              <span className="text-amber-400 font-semibold">
                                #{q.AvgImpressionPosition ?? q.AvgClickPosition}
                              </span>
                              <span className="text-indigo-400">{q.Impressions} imp</span>
                              <span className="text-sky-400">{q.Clicks} clicks</span>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                ) : activeTab === 'traffic' ? (
                  <div className="space-y-1.5">
                    {(activeData?.traffic || []).length === 0 ? (
                      <div className="py-10 text-center text-xs text-[var(--text-muted)]">Chưa có dữ liệu traffic.</div>
                    ) : (
                      [...(activeData?.traffic || [])].reverse().slice(0, 60).map((t) => (
                        <div
                          key={t.Date}
                          className="flex items-center justify-between p-2.5 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] text-xs font-mono"
                        >
                          <span className="text-[var(--text-primary)]">{formatBingDate(t.Date)}</span>
                          <div className="flex items-center gap-4 text-[11px]">
                            <span className="text-sky-400 font-semibold">{t.Clicks} clicks</span>
                            <span className="text-indigo-400">{t.Impressions} impressions</span>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                ) : activeTab === 'crawl' ? (
                  <div className="space-y-1.5">
                    {(activeData?.crawlStats || []).length === 0 ? (
                      <div className="py-10 text-center text-xs text-[var(--text-muted)]">Chưa có dữ liệu crawl.</div>
                    ) : (
                      [...(activeData?.crawlStats || [])].reverse().slice(0, 60).map((c) => (
                        <div
                          key={c.Date}
                          className="flex items-center justify-between p-2.5 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] text-xs font-mono"
                        >
                          <span className="text-[var(--text-primary)]">{formatBingDate(c.Date)}</span>
                          <div className="flex items-center gap-4 text-[11px]">
                            <span className="text-sky-400">Crawled: {c.CrawledPages}</span>
                            <span className="text-emerald-400">Indexed: {c.InIndex}</span>
                            <span className="text-rose-400">Errors: {c.CrawlErrors}</span>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                ) : activeTab === 'dashboard' ? (
                  <div className="space-y-4">
                    <TrendAreaChart
                      title="Xu hướng Traffic Bing"
                      subtitle={formatSiteLabel(selectedSite)}
                      points={(activeData?.traffic || []).slice(-60).map((t) => ({
                        label: formatBingDate(t.Date),
                        primary: t.Clicks || 0,
                        secondary: t.Impressions || 0,
                      }))}
                      primaryLabel="Clicks"
                      secondaryLabel="Impressions"
                      primaryColor="#38bdf8"
                      secondaryColor="#6366f1"
                    />
                    <TrendAreaChart
                      title="Crawl & Index Bing"
                      subtitle="Số trang thu thập & lập chỉ mục"
                      points={(activeData?.crawlStats || []).slice(-60).map((c) => ({
                        label: formatBingDate(c.Date),
                        primary: c.InIndex || 0,
                        secondary: c.CrawledPages || 0,
                      }))}
                      primaryLabel="In Index"
                      secondaryLabel="Crawled Pages"
                      primaryColor="#22c55e"
                      secondaryColor="#eab308"
                    />
                  </div>
                ) : (
                  <form onSubmit={handleSubmitUrls} className="p-4 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] space-y-3">
                    <div className="space-y-1">
                      <h4 className="text-xs font-semibold text-[var(--text-primary)]">
                        Submit URLs lên Bing ({formatSiteLabel(selectedSite)})
                      </h4>
                      <p className="text-[11px] font-mono text-[var(--text-muted)]">
                        {activeData?.quota
                          ? `Hạn mức còn lại: ${activeData.quota.DailyQuota} URLs/ngày • ${activeData.quota.MonthlyQuota} URLs/tháng`
                          : 'Nhập mỗi URL một dòng.'}
                      </p>
                    </div>
                    <textarea
                      rows={6}
                      placeholder={`${selectedSite}page-1\n${selectedSite}page-2`}
                      value={urlsText}
                      onChange={(e) => setUrlsText(e.target.value)}
                      className="w-full p-3 rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)] focus:border-sky-500 text-xs font-mono text-[var(--text-primary)] outline-none resize-none"
                    />
                    <button
                      type="submit"
                      disabled={submitting || !urlsText.trim()}
                      className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white text-xs font-medium flex items-center gap-1.5"
                    >
                      {submitting ? <Loader2 size={14} className="animate-spin" /> : <Send size={13} />}
                      <span>Gửi URLs lên Bing</span>
                    </button>
                  </form>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
