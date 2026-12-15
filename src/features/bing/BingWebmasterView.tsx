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
  Gauge,
} from 'lucide-react'
import { useAppStore } from '../../lib/useAppStore'
import { BingCrawlStat, BingQueryStat, BingQuota, BingSite, BingTrafficStat } from '../../types'
import { bingApi, formatBingDate } from './api'
import { TrendAreaChart, HorizontalShareList } from '../../components/common/DashboardCharts'

type BingTab = 'dashboard' | 'queries' | 'traffic' | 'crawl' | 'submit'

export const BingWebmasterView: React.FC = () => {
  const { bingApiKey, openSettings, addToast } = useAppStore()

  const [sites, setSites] = useState<BingSite[]>([])
  const [selectedSite, setSelectedSite] = useState('')
  const [activeTab, setActiveTab] = useState<BingTab>('dashboard')

  const [loadingSites, setLoadingSites] = useState(false)
  const [loadingData, setLoadingData] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [quota, setQuota] = useState<BingQuota | null>(null)
  const [queries, setQueries] = useState<BingQueryStat[]>([])
  const [traffic, setTraffic] = useState<BingTrafficStat[]>([])
  const [crawlStats, setCrawlStats] = useState<BingCrawlStat[]>([])

  const [urlsText, setUrlsText] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const loadSites = useCallback(async () => {
    if (!bingApiKey) return
    setLoadingSites(true)
    setError(null)
    try {
      const list = await bingApi.getSites(bingApiKey)
      setSites(list)
      if (list.length > 0 && !selectedSite) {
        setSelectedSite(list[0].Url)
      }
    } catch (err: any) {
      const msg = err?.message || 'Không thể tải danh sách sites từ Bing Webmaster'
      setError(msg)
      addToast({ type: 'error', title: 'Lỗi Bing Webmaster', message: msg })
    } finally {
      setLoadingSites(false)
    }
  }, [bingApiKey, selectedSite, addToast])

  useEffect(() => {
    loadSites()
  }, [bingApiKey])

  const loadSiteDetails = useCallback(async () => {
    if (!bingApiKey || !selectedSite) return
    setLoadingData(true)
    setError(null)
    try {
      const [qData, qStats, tStats, cStats] = await Promise.all([
        bingApi.getQuota(bingApiKey, selectedSite).catch(() => null),
        bingApi.getQueryStats(bingApiKey, selectedSite).catch(() => []),
        bingApi.getTrafficStats(bingApiKey, selectedSite).catch(() => []),
        bingApi.getCrawlStats(bingApiKey, selectedSite).catch(() => []),
      ])
      setQuota(qData)
      setQueries(Array.isArray(qStats) ? qStats : [])
      setTraffic(Array.isArray(tStats) ? tStats : [])
      setCrawlStats(Array.isArray(cStats) ? cStats : [])
    } catch (err: any) {
      setError(err?.message || 'Lỗi tải thống kê Bing Webmaster')
    } finally {
      setLoadingData(false)
    }
  }, [bingApiKey, selectedSite])

  useEffect(() => {
    loadSiteDetails()
  }, [loadSiteDetails])

  const totals = useMemo(() => {
    const clicks = traffic.reduce((s, t) => s + (t.Clicks || 0), 0)
    const impressions = traffic.reduce((s, t) => s + (t.Impressions || 0), 0)
    const latestCrawl = crawlStats[crawlStats.length - 1]
    return {
      clicks,
      impressions,
      crawlErrors: latestCrawl?.CrawlErrors ?? 0,
    }
  }, [traffic, crawlStats])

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
      loadSiteDetails()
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
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              Chưa cấu hình Bing Webmaster API Key
            </h3>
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
    <div className="flex-1 h-full p-6 overflow-hidden flex flex-col space-y-4 animate-fade-in select-none">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[var(--border-subtle)] shrink-0">
        <div className="flex flex-wrap items-center gap-3">
          <select
            value={selectedSite}
            onChange={(e) => setSelectedSite(e.target.value)}
            disabled={loadingSites}
            className="px-3 py-1.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)] text-xs font-mono text-[var(--text-primary)] outline-none max-w-xs"
          >
            {sites.length === 0 ? (
              <option value="">Không có site nào</option>
            ) : (
              sites.map((s) => (
                <option key={s.Url} value={s.Url}>
                  {s.Url}
                </option>
              ))
            )}
          </select>

          <div className="flex items-center gap-1 bg-[var(--bg-card)] p-0.5 rounded-lg border border-[var(--border-subtle)] text-[11px]">
            {[
              { id: 'dashboard', label: 'Dashboard' },
              { id: 'queries', label: 'Từ khóa' },
              { id: 'traffic', label: 'Traffic theo ngày' },
              { id: 'crawl', label: 'Crawl Stats' },
              { id: 'submit', label: 'Submit URL' },
            ].map((t) => (
              <button
                key={t.id}
                onClick={() => setActiveTab(t.id as BingTab)}
                className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                  activeTab === t.id
                    ? 'bg-sky-600/20 text-sky-400 font-semibold'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <button
          onClick={loadSiteDetails}
          disabled={loadingSites || loadingData}
          className="p-1.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
        >
          <RotateCw size={14} className={loadingSites || loadingData ? 'animate-spin text-sky-400' : ''} />
        </button>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto pr-1">
        {loadingSites || loadingData ? (
          <div className="py-20 flex flex-col items-center justify-center gap-2 text-xs text-[var(--text-muted)]">
            <Loader2 size={24} className="animate-spin text-sky-400" />
            <span>Đang tải dữ liệu Bing Webmaster...</span>
          </div>
        ) : error ? (
          <div className="py-16 flex flex-col items-center justify-center gap-3 text-center">
            <AlertCircle size={28} className="text-rose-400" />
            <div className="text-xs text-rose-400 max-w-lg">{error}</div>
          </div>
        ) : (
          <div className="space-y-4 pb-4">
            {/* Summary KPIs */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              {[
                { label: 'Tổng Clicks', val: totals.clicks.toLocaleString(), icon: MousePointerClick, color: 'text-sky-400' },
                { label: 'Impressions', val: totals.impressions.toLocaleString(), icon: Eye, color: 'text-indigo-400' },
                {
                  label: 'Daily Quota còn lại',
                  val: quota ? quota.DailyQuota.toLocaleString() : 'N/A',
                  icon: Gauge,
                  color: 'text-emerald-400',
                },
                { label: 'Crawl Errors gần nhất', val: totals.crawlErrors.toLocaleString(), icon: Bug, color: 'text-amber-400' },
              ].map((k) => {
                const Icon = k.icon
                return (
                  <div key={k.label} className="p-4 rounded-xl glass-card flex items-center justify-between">
                    <div>
                      <div className="text-[11px] text-[var(--text-muted)]">{k.label}</div>
                      <div className="text-xl font-bold font-mono text-[var(--text-primary)] mt-0.5">{k.val}</div>
                    </div>
                    <Icon size={20} className={k.color} />
                  </div>
                )
              })}
            </div>

            {activeTab === 'dashboard' && (
              <div className="space-y-5">
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                  <TrendAreaChart
                    title="Xu hướng Traffic Bing"
                    subtitle="Clicks & Impressions theo ngày"
                    points={traffic.slice(-60).map((t) => ({
                      label: formatBingDate(t.Date),
                      primary: t.Clicks || 0,
                      secondary: t.Impressions || 0,
                    }))}
                    primaryLabel="Clicks"
                    secondaryLabel="Impressions"
                    primaryColor="#38bdf8"
                    secondaryColor="#6366f1"
                    emptyMessage="Chưa có dữ liệu traffic theo ngày từ Bing."
                  />

                  <TrendAreaChart
                    title="Crawl & Index Bing"
                    subtitle="Số trang được thu thập và lập chỉ mục"
                    points={crawlStats.slice(-60).map((c) => ({
                      label: formatBingDate(c.Date),
                      primary: c.InIndex || 0,
                      secondary: c.CrawledPages || 0,
                    }))}
                    primaryLabel="In Index"
                    secondaryLabel="Crawled Pages"
                    primaryColor="#22c55e"
                    secondaryColor="#eab308"
                    emptyMessage="Chưa có dữ liệu crawl từ Bing."
                  />
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                  <div className="lg:col-span-7">
                    <HorizontalShareList
                      title="Top Từ khóa trên Bing"
                      items={queries.slice(0, 8).map((q) => ({
                        label: q.Query,
                        value: q.Clicks || 0,
                        subtext: `${(q.Impressions || 0).toLocaleString()} imp${
                          q.AvgClickPosition !== undefined ? ` • Avg Pos #${q.AvgClickPosition}` : ''
                        }`,
                      }))}
                      barColor="#38bdf8"
                      valueSuffix=" clicks"
                    />
                  </div>

                  <div className="lg:col-span-5 p-4 rounded-2xl glass-card space-y-3 h-fit">
                    <h3 className="text-xs font-semibold text-[var(--text-primary)] pb-2 border-b border-[var(--border-subtle)]">
                      Tình trạng Site & Hạn mức Submit
                    </h3>
                    <div className="space-y-2.5 text-xs">
                      <div className="flex justify-between gap-2">
                        <span className="text-[var(--text-muted)]">Site đang xem:</span>
                        <span className="font-mono text-[var(--text-primary)] truncate">{selectedSite || 'N/A'}</span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-[var(--text-muted)]">Trang trong Index (mới nhất):</span>
                        <span className="font-mono text-emerald-400 font-semibold">
                          {(crawlStats[crawlStats.length - 1]?.InIndex ?? 0).toLocaleString()}
                        </span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-[var(--text-muted)]">Hạn mức ngày (Daily Quota):</span>
                        <span className="font-mono text-sky-400 font-semibold">
                          {quota ? quota.DailyQuota.toLocaleString() : 'N/A'}
                        </span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-[var(--text-muted)]">Hạn mức tháng (Monthly Quota):</span>
                        <span className="font-mono text-indigo-400 font-semibold">
                          {quota ? quota.MonthlyQuota.toLocaleString() : 'N/A'}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'queries' && (
              <div className="p-4 rounded-2xl glass-card space-y-2">
                {queries.length === 0 ? (
                  <div className="py-10 text-center text-xs text-[var(--text-muted)]">Chưa có dữ liệu từ khóa.</div>
                ) : (
                  queries.slice(0, 50).map((q) => (
                    <div
                      key={q.Query}
                      className="flex items-center justify-between gap-4 p-2.5 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] text-xs"
                    >
                      <span className="font-mono text-[11px] text-[var(--text-primary)] truncate flex-1">{q.Query}</span>
                      <div className="flex items-center gap-4 shrink-0 font-mono text-[11px]">
                        <span className="text-sky-400">{q.Clicks} clicks</span>
                        <span className="text-indigo-400">{q.Impressions} imp</span>
                        {q.AvgClickPosition !== undefined && (
                          <span className="text-amber-400">#{q.AvgClickPosition}</span>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {activeTab === 'traffic' && (
              <div className="p-4 rounded-2xl glass-card space-y-2">
                {traffic.length === 0 ? (
                  <div className="py-10 text-center text-xs text-[var(--text-muted)]">Chưa có dữ liệu traffic.</div>
                ) : (
                  [...traffic].reverse().slice(0, 40).map((t) => (
                    <div
                      key={t.Date}
                      className="flex items-center justify-between p-2.5 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] text-xs font-mono"
                    >
                      <span className="text-[var(--text-primary)]">{formatBingDate(t.Date)}</span>
                      <div className="flex items-center gap-4 text-[11px]">
                        <span className="text-sky-400">{t.Clicks} clicks</span>
                        <span className="text-indigo-400">{t.Impressions} impressions</span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {activeTab === 'crawl' && (
              <div className="p-4 rounded-2xl glass-card space-y-2">
                {crawlStats.length === 0 ? (
                  <div className="py-10 text-center text-xs text-[var(--text-muted)]">Chưa có dữ liệu crawl.</div>
                ) : (
                  [...crawlStats].reverse().slice(0, 40).map((c) => (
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
            )}

            {activeTab === 'submit' && (
              <form onSubmit={handleSubmitUrls} className="max-w-2xl p-5 rounded-2xl glass-card space-y-4">
                <div className="space-y-1">
                  <h3 className="text-xs font-semibold text-[var(--text-primary)]">
                    Submit URLs trực tiếp tới Bing Webmaster ({selectedSite})
                  </h3>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    {quota
                      ? `Hạn mức còn lại: ${quota.DailyQuota} URLs/ngày • ${quota.MonthlyQuota} URLs/tháng`
                      : 'Nhập mỗi URL một dòng.'}
                  </p>
                </div>
                <textarea
                  rows={6}
                  placeholder={`${selectedSite}page-1\n${selectedSite}page-2`}
                  value={urlsText}
                  onChange={(e) => setUrlsText(e.target.value)}
                  className="w-full p-3 rounded-lg bg-[var(--bg-base)] border border-[var(--border-subtle)] focus:border-sky-500 text-xs font-mono text-[var(--text-primary)] outline-none resize-none"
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
        )}
      </div>
    </div>
  )
}
