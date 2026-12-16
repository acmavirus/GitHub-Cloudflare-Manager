import React, { useState, useEffect, useMemo, useCallback } from 'react'
import {
  Shield,
  Zap,
  Search,
  RotateCw,
  Trash2,
  Loader2,
  Lock,
  Flame,
  CheckSquare,
  Square,
  AlertCircle,
} from 'lucide-react'
import { useAppStore } from '../../lib/useAppStore'
import { cfApi } from './api'
import { CloudflareZone, CloudflareZoneSetting } from '../../types'
import { localDb, formatSyncedAt } from '../../lib/db'

const SSL_MODES = [
  { value: 'off', label: 'Off' },
  { value: 'flexible', label: 'Flexible' },
  { value: 'full', label: 'Full' },
  { value: 'strict', label: 'Full (Strict)' },
] as const

const TLS_VERSIONS = ['1.0', '1.1', '1.2', '1.3'] as const

const SECURITY_LEVELS = [
  { value: 'essentially_off', label: 'Essentially Off' },
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Medium' },
  { value: 'high', label: 'High' },
  { value: 'under_attack', label: 'I’m Under Attack!' },
] as const

export const CloudflareEdge: React.FC = () => {
  const { cfAccounts, addToast, showConfirm, openSettings } = useAppStore()

  const [zones, setZones] = useState<CloudflareZone[]>([])
  const [zonesSyncedAt, setZonesSyncedAt] = useState<string | null>(null)
  const [loadingZones, setLoadingZones] = useState(false)
  const [search, setSearch] = useState('')
  const [selectedAccountId, setSelectedAccountId] = useState('all')
  const [selectedZoneIds, setSelectedZoneIds] = useState<Set<string>>(new Set())

  const [activeZone, setActiveZone] = useState<CloudflareZone | null>(null)
  const [settingsMap, setSettingsMap] = useState<Record<string, CloudflareZoneSetting>>({})
  const [edgeSyncedAt, setEdgeSyncedAt] = useState<string | null>(null)
  const [loadingSettings, setLoadingSettings] = useState(false)
  const [settingsError, setSettingsError] = useState<string | null>(null)
  const [updatingKey, setUpdatingKey] = useState<string | null>(null)

  const [purgeUrlsInput, setPurgeUrlsInput] = useState('')
  const [purging, setPurging] = useState(false)

  const loadZones = useCallback(async () => {
    if (cfAccounts.length === 0) {
      setZones([])
      return
    }
    setLoadingZones(true)
    const all: CloudflareZone[] = []
    for (const acc of cfAccounts) {
      try {
        const list = await cfApi.getZones(acc)
        all.push(...list)
      } catch (err: any) {
        addToast({ type: 'error', message: err?.message || `Lỗi tải zones từ ${acc.name}` })
      }
    }
    setZones(all)
    const ts = await localDb.setCache('cloudflare', 'zones', all)
    setZonesSyncedAt(ts)
    setLoadingZones(false)
    addToast({ type: 'success', message: `Đã cập nhật ${all.length} domains vào DB local.` })
  }, [cfAccounts, addToast])

  useEffect(() => {
    let active = true
    localDb.getCache<CloudflareZone[]>('cloudflare', 'zones').then((cached) => {
      if (!active) return
      if (cached) {
        setZones(cached.data)
        setZonesSyncedAt(cached.syncedAt)
      }
    })
    return () => {
      active = false
    }
  }, [cfAccounts])

  const filteredZones = useMemo(() => {
    return zones.filter((z) => {
      if (selectedAccountId !== 'all' && z.account.id !== selectedAccountId) return false
      if (search && !z.name.toLowerCase().includes(search.toLowerCase())) return false
      return true
    })
  }, [zones, selectedAccountId, search])

  const selectZone = async (zone: CloudflareZone) => {
    setActiveZone(zone)
    setSettingsError(null)
    const cached = await localDb.getCache<Record<string, CloudflareZoneSetting>>('cloudflare', `edge:${zone.id}`)
    if (cached) {
      setSettingsMap(cached.data)
      setEdgeSyncedAt(cached.syncedAt)
    } else {
      setSettingsMap({})
      setEdgeSyncedAt(null)
    }
  }

  const loadZoneEdgeSettings = async (zone: CloudflareZone) => {
    setActiveZone(zone)
    const acc = cfAccounts.find((a) => a.id === zone.account.id)
    if (!acc) return

    setLoadingSettings(true)
    setSettingsError(null)
    try {
      const list = await cfApi.getZoneSettings(acc, zone.id)
      const map: Record<string, CloudflareZoneSetting> = {}
      list.forEach((s) => {
        map[s.id] = s
      })
      setSettingsMap(map)
      const ts = await localDb.setCache('cloudflare', `edge:${zone.id}`, map)
      setEdgeSyncedAt(ts)
    } catch (err: any) {
      const msg = err?.message || 'Không thể tải cấu hình Edge & SSL'
      setSettingsError(msg)
      addToast({ type: 'error', message: msg })
    } finally {
      setLoadingSettings(false)
    }
  }

  const handleUpdateSetting = async (settingId: string, value: string) => {
    if (!activeZone) return
    const acc = cfAccounts.find((a) => a.id === activeZone.account.id)
    if (!acc) return

    setUpdatingKey(settingId)
    try {
      const updated = await cfApi.updateZoneSetting(acc, activeZone.id, settingId, value)
      const nextMap = { ...settingsMap, [settingId]: updated }
      setSettingsMap(nextMap)
      const ts = await localDb.setCache('cloudflare', `edge:${activeZone.id}`, nextMap)
      setEdgeSyncedAt(ts)
      addToast({
        type: 'success',
        title: 'Đã cập nhật cấu hình Edge',
        message: `${activeZone.name}: ${settingId} → ${String(updated.value)}`,
      })
    } catch (err: any) {
      addToast({ type: 'error', title: 'Lỗi cập nhật', message: err?.message || 'Thất bại' })
    } finally {
      setUpdatingKey(null)
    }
  }

  const handlePurgeEverything = (zone: CloudflareZone) => {
    const acc = cfAccounts.find((a) => a.id === zone.account.id)
    if (!acc) return

    showConfirm({
      title: `Xóa toàn bộ cache của ${zone.name}?`,
      message: 'Toàn bộ tệp đang cache trên Cloudflare Edge cho domain này sẽ bị xóa.',
      confirmText: 'Purge Everything',
      isDestructive: true,
      onConfirm: async () => {
        setPurging(true)
        try {
          await cfApi.purgeCache(acc, zone.id, { purge_everything: true })
          addToast({
            type: 'success',
            title: 'Đã xóa cache',
            message: `Đã Purge Everything cho ${zone.name}.`,
          })
        } catch (err: any) {
          addToast({ type: 'error', message: err?.message || 'Lỗi Purge Cache' })
        } finally {
          setPurging(false)
        }
      },
    })
  }

  const handlePurgeUrls = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!activeZone) return
    const acc = cfAccounts.find((a) => a.id === activeZone.account.id)
    if (!acc) return

    const files = purgeUrlsInput
      .split('\n')
      .map((u) => u.trim())
      .filter((u) => /^https?:\/\//i.test(u))

    if (files.length === 0) {
      addToast({ type: 'warning', message: 'Vui lòng nhập ít nhất 1 URL hợp lệ (http:// hoặc https://).' })
      return
    }

    setPurging(true)
    try {
      await cfApi.purgeCache(acc, activeZone.id, { files: files.slice(0, 30) })
      setPurgeUrlsInput('')
      addToast({
        type: 'success',
        title: 'Đã xóa cache URL',
        message: `Đã purge ${Math.min(files.length, 30)} URLs trên ${activeZone.name}.`,
      })
    } catch (err: any) {
      addToast({ type: 'error', message: err?.message || 'Lỗi Purge URLs' })
    } finally {
      setPurging(false)
    }
  }

  const handleBulkPurge = () => {
    const targets = zones.filter((z) => selectedZoneIds.has(z.id))
    if (targets.length === 0) return

    showConfirm({
      title: `Purge Cache cho ${targets.length} domains đã chọn?`,
      message: 'Thao tác này sẽ gửi lệnh xóa toàn bộ cache Cloudflare cho tất cả domain đã đánh dấu.',
      confirmText: `Purge (${targets.length})`,
      isDestructive: true,
      onConfirm: async () => {
        setPurging(true)
        let okCount = 0
        for (const z of targets) {
          const acc = cfAccounts.find((a) => a.id === z.account.id)
          if (!acc) continue
          try {
            await cfApi.purgeCache(acc, z.id, { purge_everything: true })
            okCount++
          } catch {
            // continue remaining zones
          }
        }
        setPurging(false)
        setSelectedZoneIds(new Set())
        addToast({
          type: okCount === targets.length ? 'success' : 'warning',
          title: 'Hoàn tất Bulk Purge',
          message: `Đã xóa cache thành công ${okCount}/${targets.length} domains.`,
        })
      },
    })
  }

  const toggleZoneSelect = (id: string) => {
    const next = new Set(selectedZoneIds)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    setSelectedZoneIds(next)
  }

  const getSettingVal = (id: string, fallback = 'off'): string => {
    const val = settingsMap[id]?.value
    return val !== undefined ? String(val) : fallback
  }

  return (
    <div className="flex-1 h-full flex flex-col p-6 overflow-hidden animate-fade-in select-none">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[var(--border-subtle)]">
        <div className="flex items-center gap-3 flex-1 min-w-[240px] max-w-xl">
          <div className="relative flex-1">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              type="text"
              placeholder="Tìm kiếm domain..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)] focus:border-orange-500 text-xs text-[var(--text-primary)] outline-none"
            />
          </div>

          <select
            value={selectedAccountId}
            onChange={(e) => setSelectedAccountId(e.target.value)}
            className="px-3 py-1.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)] outline-none"
          >
            <option value="all">Tất cả tài khoản ({cfAccounts.length})</option>
            {cfAccounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          {zonesSyncedAt && (
            <span className="text-[10px] font-mono text-[var(--text-muted)] hidden lg:inline">
              DB: {formatSyncedAt(zonesSyncedAt)}
            </span>
          )}
          {selectedZoneIds.size > 0 && (
            <button
              onClick={handleBulkPurge}
              disabled={purging}
              className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-xs font-medium flex items-center gap-1.5 transition-colors"
            >
              <Flame size={13} />
              <span>Purge Cache ({selectedZoneIds.size})</span>
            </button>
          )}

          <button
            onClick={loadZones}
            disabled={loadingZones}
            title="Cập nhật danh sách domains vào DB local"
            className="px-3 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-500 disabled:opacity-50 text-white text-xs font-medium flex items-center gap-1.5"
          >
            <RotateCw size={13} className={loadingZones ? 'animate-spin' : ''} />
            <span>Cập nhật</span>
          </button>
        </div>
      </div>

      {/* Main Grid */}
      <div className="flex-1 grid grid-cols-1 md:grid-cols-12 gap-6 overflow-hidden mt-4">
        {/* Left: Zones */}
        <div className="md:col-span-5 flex flex-col overflow-hidden glass-card rounded-2xl p-4">
          <div className="flex items-center justify-between pb-3 border-b border-[var(--border-subtle)]">
            <span className="text-xs font-semibold text-[var(--text-primary)]">
              Chọn Domain ({filteredZones.length})
            </span>
            {selectedZoneIds.size > 0 && (
              <button
                onClick={() => setSelectedZoneIds(new Set())}
                className="text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                Bỏ chọn ({selectedZoneIds.size})
              </button>
            )}
          </div>

          <div className="flex-1 overflow-y-auto mt-2 space-y-1.5 pr-1">
            {loadingZones ? (
              <div className="py-12 flex flex-col items-center justify-center gap-2 text-xs text-[var(--text-muted)]">
                <Loader2 size={20} className="animate-spin text-orange-400" />
                <span>Đang tải danh sách zones...</span>
              </div>
            ) : filteredZones.length === 0 ? (
              <div className="py-12 text-center text-xs text-[var(--text-muted)] space-y-3">
                <div>
                  {cfAccounts.length === 0
                    ? 'Chưa có tài khoản Cloudflare nào được cấu hình.'
                    : 'Không tìm thấy domain phù hợp.'}
                </div>
                {cfAccounts.length === 0 && (
                  <button
                    onClick={() => openSettings('cloudflare')}
                    className="px-3 py-1.5 rounded-lg bg-orange-600/15 border border-orange-500/30 text-orange-400 hover:bg-orange-600/25 text-xs font-medium"
                  >
                    Mở Settings → Cloudflare để thêm tài khoản
                  </button>
                )}
              </div>
            ) : (
              filteredZones.map((z) => {
                const isActive = activeZone?.id === z.id
                const isChecked = selectedZoneIds.has(z.id)

                return (
                  <div
                    key={z.id}
                    className={`flex items-center gap-2 p-2.5 rounded-xl transition-all ${
                      isActive
                        ? 'bg-orange-500/15 border border-orange-500/30'
                        : 'hover:bg-[var(--bg-elevated)] border border-transparent'
                    }`}
                  >
                    <button
                      onClick={() => toggleZoneSelect(z.id)}
                      className="text-[var(--text-muted)] hover:text-orange-400 shrink-0"
                    >
                      {isChecked ? <CheckSquare size={15} className="text-orange-400" /> : <Square size={15} />}
                    </button>

                    <button
                      onClick={() => selectZone(z)}
                      className="flex-1 flex items-center justify-between text-left min-w-0"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[var(--text-primary)] truncate">{z.name}</div>
                        <div className="text-[10px] text-[var(--text-muted)] font-mono truncate">{z.account.name}</div>
                      </div>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-400 font-mono shrink-0 ml-2">
                        {z.status}
                      </span>
                    </button>
                  </div>
                )
              })
            )}
          </div>
        </div>

        {/* Right: Cache & SSL / Edge Panel */}
        <div className="md:col-span-7 flex flex-col overflow-y-auto glass-card rounded-2xl p-5">
          {!activeZone ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center text-xs text-[var(--text-muted)] space-y-2 py-16">
              <Shield size={28} className="text-orange-400/50" />
              <div>Chọn một domain bên trái để quản lý Cache, SSL/TLS và Edge Security.</div>
            </div>
          ) : loadingSettings ? (
            <div className="flex-1 flex flex-col items-center justify-center gap-2 text-xs text-[var(--text-muted)] py-16">
              <Loader2 size={22} className="animate-spin text-orange-400" />
              <span>Đang tải cấu hình Edge cho {activeZone.name}...</span>
            </div>
          ) : settingsError ? (
            <div className="flex-1 flex flex-col items-center justify-center gap-3 text-center py-16">
              <AlertCircle size={26} className="text-rose-400" />
              <div className="text-xs text-rose-400 max-w-md">{settingsError}</div>
              <button
                onClick={() => loadZoneEdgeSettings(activeZone)}
                className="px-3 py-1.5 rounded-lg bg-[var(--bg-base)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
              >
                Thử lại
              </button>
            </div>
          ) : !edgeSyncedAt && Object.keys(settingsMap).length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center gap-3 text-center py-16">
              <Shield size={28} className="text-orange-400/50" />
              <div className="text-xs text-[var(--text-muted)]">
                Chưa có dữ liệu Edge của <span className="text-[var(--text-primary)] font-semibold">{activeZone.name}</span> trong DB local.
              </div>
              <button
                onClick={() => loadZoneEdgeSettings(activeZone)}
                className="px-3.5 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-500 text-white text-xs font-medium flex items-center gap-1.5"
              >
                <RotateCw size={12} />
                <span>Cập nhật từ Cloudflare</span>
              </button>
            </div>
          ) : (
            <div className="space-y-5">
              {/* Zone Header */}
              <div className="flex items-center justify-between pb-3 border-b border-[var(--border-subtle)]">
                <div>
                  <h3 className="text-sm font-semibold text-[var(--text-primary)]">{activeZone.name}</h3>
                  <p className="text-[11px] text-[var(--text-muted)] font-mono">
                    Zone ID: {activeZone.id} {edgeSyncedAt ? `• DB: ${formatSyncedAt(edgeSyncedAt)}` : '• Chưa đồng bộ'}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => loadZoneEdgeSettings(activeZone)}
                    disabled={loadingSettings}
                    className="px-2.5 py-1.5 rounded-lg bg-[var(--bg-base)] border border-[var(--border-subtle)] hover:border-orange-500/40 text-xs text-[var(--text-primary)] flex items-center gap-1.5"
                  >
                    <RotateCw size={12} className={loadingSettings ? 'animate-spin text-orange-400' : ''} />
                    <span>Cập nhật</span>
                  </button>
                  <button
                    onClick={() => handlePurgeEverything(activeZone)}
                    disabled={purging}
                    className="px-3 py-1.5 rounded-lg bg-rose-600/20 hover:bg-rose-600/30 border border-rose-500/30 text-rose-400 text-xs font-medium flex items-center gap-1.5 transition-colors"
                  >
                    <Trash2 size={13} />
                    <span>Purge Everything</span>
                  </button>
                </div>
              </div>

              {/* SSL / TLS & Security Controls */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3.5 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] space-y-2">
                  <label className="text-[11px] font-medium text-[var(--text-secondary)] flex items-center gap-1.5">
                    <Lock size={12} className="text-emerald-400" />
                    <span>Chế độ SSL/TLS</span>
                  </label>
                  <select
                    value={getSettingVal('ssl', 'full')}
                    disabled={updatingKey === 'ssl'}
                    onChange={(e) => handleUpdateSetting('ssl', e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] outline-none"
                  >
                    {SSL_MODES.map((m) => (
                      <option key={m.value} value={m.value}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="p-3.5 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] space-y-2">
                  <label className="text-[11px] font-medium text-[var(--text-secondary)] flex items-center gap-1.5">
                    <Shield size={12} className="text-orange-400" />
                    <span>Security Level</span>
                  </label>
                  <select
                    value={getSettingVal('security_level', 'medium')}
                    disabled={updatingKey === 'security_level'}
                    onChange={(e) => handleUpdateSetting('security_level', e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] outline-none"
                  >
                    {SECURITY_LEVELS.map((lv) => (
                      <option key={lv.value} value={lv.value}>
                        {lv.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="p-3.5 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] space-y-2">
                  <label className="text-[11px] font-medium text-[var(--text-secondary)]">
                    Minimum TLS Version
                  </label>
                  <select
                    value={getSettingVal('min_tls_version', '1.2')}
                    disabled={updatingKey === 'min_tls_version'}
                    onChange={(e) => handleUpdateSetting('min_tls_version', e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)] text-xs font-mono text-[var(--text-primary)] outline-none"
                  >
                    {TLS_VERSIONS.map((v) => (
                      <option key={v} value={v}>
                        TLS {v}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Toggle switches */}
                {[
                  { id: 'always_use_https', label: 'Always Use HTTPS', desc: 'Chuyển hướng HTTP → HTTPS' },
                  { id: 'automatic_https_rewrites', label: 'Automatic HTTPS Rewrites', desc: 'Tự sửa link mixed content' },
                  { id: 'development_mode', label: 'Development Mode', desc: 'Tạm bỏ qua cache Edge (3 giờ)' },
                ].map((item) => {
                  const isOn = getSettingVal(item.id, 'off') === 'on'
                  const busy = updatingKey === item.id

                  return (
                    <div
                      key={item.id}
                      className="p-3.5 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] flex items-center justify-between gap-3"
                    >
                      <div>
                        <div className="text-xs font-medium text-[var(--text-primary)]">{item.label}</div>
                        <div className="text-[10px] text-[var(--text-muted)]">{item.desc}</div>
                      </div>
                      <button
                        onClick={() => handleUpdateSetting(item.id, isOn ? 'off' : 'on')}
                        disabled={busy}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-semibold border transition-all shrink-0 ${
                          isOn
                            ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400'
                            : 'bg-[var(--bg-card)] border-[var(--border-subtle)] text-[var(--text-muted)]'
                        }`}
                      >
                        {busy ? '...' : isOn ? 'ON' : 'OFF'}
                      </button>
                    </div>
                  )
                })}
              </div>

              {/* Purge Specific URLs */}
              <form onSubmit={handlePurgeUrls} className="p-4 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                    <Zap size={13} className="text-amber-400" />
                    <span>Xóa cache theo URL cụ thể (tối đa 30 URLs/lần)</span>
                  </label>
                </div>
                <textarea
                  rows={3}
                  placeholder={`https://${activeZone.name}/\nhttps://${activeZone.name}/style.css`}
                  value={purgeUrlsInput}
                  onChange={(e) => setPurgeUrlsInput(e.target.value)}
                  className="w-full p-2.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)] focus:border-orange-500 text-xs font-mono text-[var(--text-primary)] outline-none resize-none"
                />
                <button
                  type="submit"
                  disabled={purging || !purgeUrlsInput.trim()}
                  className="px-3.5 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-500 disabled:opacity-50 text-white text-xs font-medium transition-colors"
                >
                  {purging ? 'Đang xử lý...' : 'Purge URLs đã nhập'}
                </button>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
