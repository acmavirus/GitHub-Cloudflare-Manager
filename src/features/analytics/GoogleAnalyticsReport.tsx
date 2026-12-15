import React, { useState, useEffect, useMemo, useCallback } from 'react'
import {
  BarChart3,
  Users,
  MousePointerClick,
  Eye,
  TrendingUp,
  RotateCw,
  Loader2,
  AlertCircle,
  Settings,
  ExternalLink,
  RefreshCw,
} from 'lucide-react'
import { useAppStore } from '../../lib/useAppStore'
import {
  gaDataApi,
  GaOverviewMetrics,
  GaTopPageRow,
  GaChannelRow,
  GaDailyPoint,
  GaDimensionMetric,
} from './gaApi'
import { loginWithGoogleOAuth } from '../google-auth/oauth'
import { TrendAreaChart, HorizontalShareList } from '../../components/common/DashboardCharts'

type GaTab = 'dashboard' | 'details'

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
  const [activeTab, setActiveTab] = useState<GaTab>('dashboard')
  const [days, setDays] = useState<7 | 28 | 90>(28)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [overview, setOverview] = useState<GaOverviewMetrics | null>(null)
  const [daily, setDaily] = useState<GaDailyPoint[]>([])
  const [devices, setDevices] = useState<GaDimensionMetric[]>([])
  const [countries, setCountries] = useState<GaDimensionMetric[]>([])
  const [topPages, setTopPages] = useState<GaTopPageRow[]>([])
  const [channels, setChannels] = useState<GaChannelRow[]>([])
  const [syncingProps, setSyncingProps] = useState(false)
  const [oauthLoading, setOauthLoading] = useState(false)

  const isGoogleConnected = Boolean(googleAuth?.accessToken || googleAuth?.refreshToken)

  useEffect(() => {
    if (!selectedPropId && validProperties.length > 0) {
      setSelectedPropId(validProperties[0].propertyId)
    }
  }, [validProperties, selectedPropId])

  const loadReport = useCallback(async () => {
    if (!isGoogleConnected || !selectedPropId) return
    setLoading(true)
    setError(null)
    try {
      const token = await getValidGoogleToken()
      const data = await gaDataApi.fetchDashboard(token, selectedPropId, days)
      setOverview(data.overview)
      setDaily(data.daily)
      setDevices(data.devices)
      setCountries(data.countries)
      setTopPages(data.topPages)
      setChannels(data.channels)
    } catch (err: any) {
      const msg = err?.message || 'Không thể tải báo cáo Google Analytics 4'
      setError(msg)
      addToast({ type: 'error', title: 'Lỗi GA4 Data API', message: msg })
    } finally {
      setLoading(false)
    }
  }, [isGoogleConnected, selectedPropId, days, getValidGoogleToken, addToast])

  useEffect(() => {
    loadReport()
  }, [loadReport])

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

  const handleSyncProperties = async () => {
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

  if (!isGoogleConnected || validProperties.length === 0) {
    return (
      <div className="flex-1 h-full flex items-center justify-center p-6 animate-fade-in">
        <div className="max-w-md p-6 rounded-2xl glass-card text-center space-y-4">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-sky-500/15 border border-sky-500/30 flex items-center justify-center text-sky-400">
            <BarChart3 size={24} />
          </div>
          <div className="space-y-1.5">
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              {!isGoogleConnected
                ? 'Kết nối Google OAuth 2.0 cho GA4'
                : 'Chưa có GA4 Property ID nào'}
            </h3>
            <p className="text-xs text-[var(--text-muted)]">
              {!isGoogleConnected
                ? 'Đăng nhập qua Google OAuth 2.0 (http://localhost:9000/auth/google/callback) trong Settings để xem báo cáo GA4.'
                : 'Bấm "Đồng bộ từ Google" hoặc thêm GA4 Property ID (dạng số) trong Settings.'}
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
                onClick={handleSyncProperties}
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
    <div className="flex-1 h-full p-6 overflow-hidden flex flex-col space-y-4 animate-fade-in select-none">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[var(--border-subtle)] shrink-0">
        <div className="flex flex-wrap items-center gap-3">
          <select
            value={selectedPropId}
            onChange={(e) => setSelectedPropId(e.target.value)}
            className="px-3 py-1.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] outline-none"
          >
            {validProperties.map((p) => (
              <option key={p.id} value={p.propertyId}>
                {p.name} ({p.measurementId} • ID: {p.propertyId})
              </option>
            ))}
          </select>

          <div className="flex items-center gap-1 bg-[var(--bg-card)] p-0.5 rounded-lg border border-[var(--border-subtle)] text-[11px]">
            {[
              { id: 'dashboard', label: 'Dashboard' },
              { id: 'details', label: 'Top Pages & Kênh' },
            ].map((t) => (
              <button
                key={t.id}
                onClick={() => setActiveTab(t.id as GaTab)}
                className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                  activeTab === t.id
                    ? 'bg-sky-500/20 text-sky-400 font-semibold'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 bg-[var(--bg-card)] p-0.5 rounded-lg border border-[var(--border-subtle)] text-[11px]">
            {([7, 28, 90] as const).map((d) => (
              <button
                key={d}
                onClick={() => setDays(d)}
                className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                  days === d
                    ? 'bg-sky-500/20 text-sky-400 font-semibold'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                {d} ngày
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handleSyncProperties}
            disabled={syncingProps}
            title="Đồng bộ danh sách GA4 Properties từ Google"
            className="px-2.5 py-1.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-sky-400 text-xs flex items-center gap-1.5"
          >
            <RefreshCw size={13} className={syncingProps ? 'animate-spin text-sky-400' : ''} />
            <span>Đồng bộ</span>
          </button>

          <button
            onClick={loadReport}
            disabled={loading}
            title="Làm mới báo cáo GA4"
            className="p-1.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            <RotateCw size={14} className={loading ? 'animate-spin text-sky-400' : ''} />
          </button>
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto pr-1">
        {loading ? (
          <div className="py-20 flex flex-col items-center justify-center gap-2 text-xs text-[var(--text-muted)]">
            <Loader2 size={24} className="animate-spin text-sky-400" />
            <span>Đang truy vấn Google Analytics Data API...</span>
          </div>
        ) : error ? (
          <div className="py-16 flex flex-col items-center justify-center gap-3 text-center">
            <AlertCircle size={28} className="text-rose-400" />
            <div className="text-xs text-rose-400 max-w-lg">{error}</div>
            <button
              onClick={() => openSettings('seo')}
              className="px-3 py-1.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
            >
              Kiểm tra Token trong Settings
            </button>
          </div>
        ) : overview ? (
          <div className="space-y-5 pb-4">
            {/* KPI Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              {[
                { label: 'Active Users', val: overview.activeUsers.toLocaleString(), icon: Users, color: 'text-sky-400' },
                { label: 'Sessions', val: overview.sessions.toLocaleString(), icon: MousePointerClick, color: 'text-indigo-400' },
                { label: 'Page Views', val: overview.screenPageViews.toLocaleString(), icon: Eye, color: 'text-emerald-400' },
                { label: 'Engagement Rate', val: `${(overview.engagementRate * 100).toFixed(1)}%`, icon: TrendingUp, color: 'text-amber-400' },
              ].map((kpi) => {
                const Icon = kpi.icon
                return (
                  <div key={kpi.label} className="p-4 rounded-xl glass-card flex items-center justify-between">
                    <div>
                      <div className="text-[11px] text-[var(--text-muted)]">{kpi.label}</div>
                      <div className="text-xl font-bold font-mono text-[var(--text-primary)] mt-0.5">{kpi.val}</div>
                    </div>
                    <Icon size={20} className={kpi.color} />
                  </div>
                )
              })}
            </div>

            {activeTab === 'dashboard' ? (
              <div className="space-y-5">
                <TrendAreaChart
                  title={`Xu hướng truy cập ${days} ngày qua`}
                  subtitle="Dữ liệu thời gian thực từ Google Analytics Data API v1beta"
                  points={daily.map((d) => ({
                    label: d.date,
                    primary: d.activeUsers,
                    secondary: d.sessions,
                  }))}
                  primaryLabel="Active Users"
                  secondaryLabel="Sessions"
                  primaryColor="#38bdf8"
                  secondaryColor="#6366f1"
                />

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                  <HorizontalShareList
                    title="Kênh truy cập (Channels)"
                    items={channels.slice(0, 6).map((c) => ({
                      label: c.channel,
                      value: c.sessions,
                      subtext: `${c.users.toLocaleString()} users`,
                    }))}
                    barColor="#38bdf8"
                    valueSuffix=" sessions"
                  />
                  <HorizontalShareList
                    title="Thiết bị (Devices)"
                    items={devices.map((d) => ({
                      label: d.label,
                      value: d.sessions,
                      subtext: `${d.users.toLocaleString()} users`,
                    }))}
                    barColor="#6366f1"
                    valueSuffix=" sessions"
                  />
                  <HorizontalShareList
                    title="Quốc gia hàng đầu"
                    items={countries.map((c) => ({
                      label: c.label,
                      value: c.sessions,
                      subtext: `${c.users.toLocaleString()} users`,
                    }))}
                    barColor="#22c55e"
                    valueSuffix=" sessions"
                  />
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                {/* Top Pages */}
                <div className="lg:col-span-7 p-4 rounded-2xl glass-card space-y-3">
                  <h3 className="text-xs font-semibold text-[var(--text-primary)] pb-2 border-b border-[var(--border-subtle)]">
                    Top Pages ({topPages.length})
                  </h3>
                  {topPages.length === 0 ? (
                    <div className="py-8 text-center text-xs text-[var(--text-muted)]">Chưa có dữ liệu trang.</div>
                  ) : (
                    <div className="space-y-1.5">
                      {topPages.map((row) => (
                        <div
                          key={row.path}
                          className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] text-xs"
                        >
                          <span className="font-mono text-[11px] text-[var(--text-primary)] truncate">{row.path}</span>
                          <div className="flex items-center gap-4 shrink-0 font-mono text-[11px]">
                            <span className="text-emerald-400">{row.views.toLocaleString()} views</span>
                            <span className="text-[var(--text-muted)]">{row.users.toLocaleString()} users</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Traffic Channels */}
                <div className="lg:col-span-5 p-4 rounded-2xl glass-card space-y-3">
                  <h3 className="text-xs font-semibold text-[var(--text-primary)] pb-2 border-b border-[var(--border-subtle)]">
                    Kênh truy cập (Channels)
                  </h3>
                  {channels.length === 0 ? (
                    <div className="py-8 text-center text-xs text-[var(--text-muted)]">Chưa có dữ liệu kênh.</div>
                  ) : (
                    <div className="space-y-1.5">
                      {channels.map((c) => (
                        <div
                          key={c.channel}
                          className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] text-xs"
                        >
                          <span className="font-medium text-[var(--text-primary)] truncate">{c.channel}</span>
                          <div className="flex items-center gap-3 shrink-0 font-mono text-[11px]">
                            <span className="text-sky-400">{c.sessions.toLocaleString()} sessions</span>
                            <span className="text-[var(--text-muted)]">{c.users.toLocaleString()} users</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        ) : null}
      </div>
    </div>
  )
}
