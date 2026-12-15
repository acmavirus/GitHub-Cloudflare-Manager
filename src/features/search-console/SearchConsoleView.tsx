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
} from 'lucide-react'
import { useAppStore } from '../../lib/useAppStore'
import { GscSearchRow, GscSite, GscSitemap } from '../../types'
import { gscApi } from './api'
import { loginWithGoogleOAuth } from '../google-auth/oauth'

type GscTab = 'performance' | 'inspect' | 'sitemaps'

export const SearchConsoleView: React.FC = () => {
  const { googleAuth, setGoogleAuth, getValidGoogleToken, openSettings, addToast } = useAppStore()

  const [sites, setSites] = useState<GscSite[]>([])
  const [selectedSite, setSelectedSite] = useState('')
  const [activeTab, setActiveTab] = useState<GscTab>('performance')
  const [days, setDays] = useState<7 | 28 | 90>(28)
  const [dimension, setDimension] = useState<'query' | 'page'>('query')

  const [loadingSites, setLoadingSites] = useState(false)
  const [loadingData, setLoadingData] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [rows, setRows] = useState<GscSearchRow[]>([])
  const [sitemaps, setSitemaps] = useState<GscSitemap[]>([])
  const [sitemapInput, setSitemapInput] = useState('')

  const [inspectInput, setInspectInput] = useState('')
  const [inspecting, setInspecting] = useState(false)
  const [inspectResult, setInspectResult] = useState<any>(null)
  const [oauthLoading, setOauthLoading] = useState(false)

  const isGoogleConnected = Boolean(googleAuth?.accessToken || googleAuth?.refreshToken)

  const loadSites = useCallback(async () => {
    if (!isGoogleConnected) return
    setLoadingSites(true)
    setError(null)
    try {
      const token = await getValidGoogleToken()
      const list = await gscApi.getSites(token)
      setSites(list)
      if (list.length > 0 && !selectedSite) {
        setSelectedSite(list[0].siteUrl)
      }
    } catch (err: any) {
      const msg = err?.message || 'Không thể tải danh sách sites Search Console'
      setError(msg)
      addToast({ type: 'error', title: 'Lỗi Search Console', message: msg })
    } finally {
      setLoadingSites(false)
    }
  }, [isGoogleConnected, getValidGoogleToken, selectedSite, addToast])

  useEffect(() => {
    loadSites()
  }, [isGoogleConnected])

  const loadTabContent = useCallback(async () => {
    if (!isGoogleConnected || !selectedSite) return
    if (activeTab === 'inspect') return

    setLoadingData(true)
    setError(null)
    try {
      const token = await getValidGoogleToken()
      if (activeTab === 'performance') {
        const data = await gscApi.querySearchAnalytics(token, selectedSite, days, dimension)
        setRows(data)
      } else if (activeTab === 'sitemaps') {
        const list = await gscApi.getSitemaps(token, selectedSite)
        setSitemaps(list)
      }
    } catch (err: any) {
      setError(err?.message || 'Không thể tải dữ liệu Search Console')
    } finally {
      setLoadingData(false)
    }
  }, [isGoogleConnected, selectedSite, activeTab, days, dimension, getValidGoogleToken])

  useEffect(() => {
    loadTabContent()
  }, [loadTabContent])

  const summary = useMemo(() => {
    if (rows.length === 0) return { clicks: 0, impressions: 0, ctr: 0, position: 0 }
    const clicks = rows.reduce((s, r) => s + r.clicks, 0)
    const impressions = rows.reduce((s, r) => s + r.impressions, 0)
    const ctr = impressions > 0 ? (clicks / impressions) * 100 : 0
    const position = rows.reduce((s, r) => s + r.position, 0) / rows.length
    return { clicks, impressions, ctr, position }
  }, [rows])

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
      loadTabContent()
    } catch (err: any) {
      addToast({ type: 'error', message: err?.message || 'Không thể gửi sitemap' })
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

  if (!isGoogleConnected) {
    return (
      <div className="flex-1 h-full flex items-center justify-center p-6 animate-fade-in">
        <div className="max-w-md p-6 rounded-2xl glass-card text-center space-y-4">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center text-indigo-400">
            <Search size={24} />
          </div>
          <div className="space-y-1.5">
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              Chưa kết nối Google Search Console
            </h3>
            <p className="text-xs text-[var(--text-muted)]">
              Kết nối qua Google OAuth 2.0 (Redirect URI: <code className="text-indigo-400">http://localhost:9000/auth/google/callback</code>) trong Settings.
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
                <option key={s.siteUrl} value={s.siteUrl}>
                  {s.siteUrl}
                </option>
              ))
            )}
          </select>

          <div className="flex items-center gap-1 bg-[var(--bg-card)] p-0.5 rounded-lg border border-[var(--border-subtle)] text-[11px]">
            {[
              { id: 'performance', label: 'Hiệu suất' },
              { id: 'inspect', label: 'URL Inspection' },
              { id: 'sitemaps', label: 'Sitemaps' },
            ].map((t) => (
              <button
                key={t.id}
                onClick={() => setActiveTab(t.id as GscTab)}
                className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                  activeTab === t.id
                    ? 'bg-indigo-600/20 text-indigo-400 font-semibold'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <button
          onClick={activeTab === 'inspect' ? loadSites : loadTabContent}
          disabled={loadingSites || loadingData}
          className="p-1.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
        >
          <RotateCw size={14} className={loadingSites || loadingData ? 'animate-spin text-indigo-400' : ''} />
        </button>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto pr-1">
        {loadingSites || loadingData ? (
          <div className="py-20 flex flex-col items-center justify-center gap-2 text-xs text-[var(--text-muted)]">
            <Loader2 size={24} className="animate-spin text-indigo-400" />
            <span>Đang tải dữ liệu từ Google Search Console...</span>
          </div>
        ) : error ? (
          <div className="py-16 flex flex-col items-center justify-center gap-3 text-center">
            <AlertCircle size={28} className="text-rose-400" />
            <div className="text-xs text-rose-400 max-w-lg">{error}</div>
          </div>
        ) : activeTab === 'performance' ? (
          <div className="space-y-4 pb-4">
            {/* Controls */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1 bg-[var(--bg-card)] p-0.5 rounded-lg border border-[var(--border-subtle)] text-[11px]">
                {(['query', 'page'] as const).map((dim) => (
                  <button
                    key={dim}
                    onClick={() => setDimension(dim)}
                    className={`px-2.5 py-1 rounded-md capitalize ${
                      dimension === dim ? 'bg-indigo-600/20 text-indigo-400 font-semibold' : 'text-[var(--text-muted)]'
                    }`}
                  >
                    {dim === 'query' ? 'Từ khóa (Queries)' : 'Trang (Pages)'}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1 bg-[var(--bg-card)] p-0.5 rounded-lg border border-[var(--border-subtle)] text-[11px]">
                {([7, 28, 90] as const).map((d) => (
                  <button
                    key={d}
                    onClick={() => setDays(d)}
                    className={`px-2.5 py-1 rounded-md ${
                      days === d ? 'bg-indigo-600/20 text-indigo-400 font-semibold' : 'text-[var(--text-muted)]'
                    }`}
                  >
                    {d} ngày
                  </button>
                ))}
              </div>
            </div>

            {/* Summary KPIs */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              {[
                { label: 'Tổng Clicks', val: summary.clicks.toLocaleString(), icon: MousePointerClick, color: 'text-indigo-400' },
                { label: 'Impressions', val: summary.impressions.toLocaleString(), icon: Eye, color: 'text-sky-400' },
                { label: 'CTR trung bình', val: `${summary.ctr.toFixed(2)}%`, icon: Percent, color: 'text-emerald-400' },
                { label: 'Vị trí TB', val: summary.position > 0 ? summary.position.toFixed(1) : 'N/A', icon: Award, color: 'text-amber-400' },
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

            {/* Data Table */}
            <div className="p-4 rounded-2xl glass-card space-y-2">
              {rows.length === 0 ? (
                <div className="py-10 text-center text-xs text-[var(--text-muted)]">
                  Không có dữ liệu tìm kiếm trong khoảng thời gian này.
                </div>
              ) : (
                rows.map((r) => (
                  <div
                    key={r.keys[0]}
                    className="flex items-center justify-between gap-4 p-2.5 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] text-xs"
                  >
                    <span className="font-mono text-[11px] text-[var(--text-primary)] truncate flex-1">
                      {r.keys[0]}
                    </span>
                    <div className="flex items-center gap-4 shrink-0 font-mono text-[11px]">
                      <span className="text-indigo-400">{r.clicks} clicks</span>
                      <span className="text-sky-400">{r.impressions} imp</span>
                      <span className="text-emerald-400">{(r.ctr * 100).toFixed(1)}%</span>
                      <span className="text-amber-400">#{r.position.toFixed(1)}</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        ) : activeTab === 'inspect' ? (
          <div className="max-w-3xl space-y-4">
            <form onSubmit={handleInspect} className="p-4 rounded-2xl glass-card flex items-center gap-2">
              <input
                type="text"
                placeholder="Nhập URL thuộc site đang chọn để kiểm tra Index..."
                value={inspectInput}
                onChange={(e) => setInspectInput(e.target.value)}
                className="flex-1 px-3 py-2 rounded-lg bg-[var(--bg-base)] border border-[var(--border-subtle)] focus:border-indigo-500 text-xs font-mono text-[var(--text-primary)] outline-none"
                required
              />
              <button
                type="submit"
                disabled={inspecting}
                className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-medium flex items-center gap-1.5"
              >
                {inspecting ? <Loader2 size={14} className="animate-spin" /> : <Search size={14} />}
                <span>Kiểm tra</span>
              </button>
            </form>

            {inspectResult && (
              <div className="p-5 rounded-2xl glass-card space-y-3 text-xs">
                <div className="flex items-center gap-2 font-semibold text-[var(--text-primary)]">
                  <CheckCircle2 size={16} className="text-emerald-400" />
                  <span>{inspectResult.indexStatusResult?.coverageState || 'Kết quả kiểm tra'}</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 font-mono text-[11px]">
                  <div className="p-3 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)]">
                    <div className="text-[var(--text-muted)]">Verdict</div>
                    <div className="text-[var(--text-primary)] mt-0.5">{inspectResult.indexStatusResult?.verdict || 'N/A'}</div>
                  </div>
                  <div className="p-3 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)]">
                    <div className="text-[var(--text-muted)]">Indexing State</div>
                    <div className="text-[var(--text-primary)] mt-0.5">{inspectResult.indexStatusResult?.indexingState || 'N/A'}</div>
                  </div>
                  <div className="p-3 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)]">
                    <div className="text-[var(--text-muted)]">Last Crawl</div>
                    <div className="text-[var(--text-primary)] mt-0.5">{inspectResult.indexStatusResult?.lastCrawlTime || 'N/A'}</div>
                  </div>
                  <div className="p-3 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)]">
                    <div className="text-[var(--text-muted)]">Google Canonical</div>
                    <div className="text-[var(--text-primary)] mt-0.5 truncate">{inspectResult.indexStatusResult?.googleCanonical || 'N/A'}</div>
                  </div>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="max-w-3xl space-y-4">
            <form onSubmit={handleSubmitSitemap} className="p-4 rounded-2xl glass-card flex items-center gap-2">
              <input
                type="text"
                placeholder="https://example.com/sitemap.xml"
                value={sitemapInput}
                onChange={(e) => setSitemapInput(e.target.value)}
                className="flex-1 px-3 py-2 rounded-lg bg-[var(--bg-base)] border border-[var(--border-subtle)] focus:border-indigo-500 text-xs font-mono text-[var(--text-primary)] outline-none"
                required
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium flex items-center gap-1.5"
              >
                <Send size={13} />
                <span>Gửi Sitemap</span>
              </button>
            </form>

            <div className="space-y-2">
              {sitemaps.length === 0 ? (
                <div className="py-12 text-center text-xs text-[var(--text-muted)]">Chưa có sitemap nào được gửi.</div>
              ) : (
                sitemaps.map((sm) => (
                  <div
                    key={sm.path}
                    className="p-3.5 rounded-xl glass-card flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <FileText size={15} className="text-indigo-400 shrink-0" />
                      <span className="font-mono text-[11px] text-[var(--text-primary)] truncate">{sm.path}</span>
                    </div>
                    <div className="flex items-center gap-3 text-[10px] font-mono shrink-0">
                      <span className="text-amber-400">Warnings: {sm.warnings || 0}</span>
                      <span className="text-rose-400">Errors: {sm.errors || 0}</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
