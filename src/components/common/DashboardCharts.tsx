import React, { useId, useState } from 'react'
import { Copy, Download, ExternalLink, Search } from 'lucide-react'
import { openExternalUrl, saveExportFile } from '../../lib/utils'
import { useAppStore } from '../../lib/useAppStore'

/** Compute growth % comparing the second half of a daily series against the first half. */
export function computeGrowthPct(values: number[]): number | null {
  if (values.length < 4) return null
  const mid = Math.floor(values.length / 2)
  const firstHalf = values.slice(0, mid).reduce((s, v) => s + v, 0)
  const secondHalf = values.slice(mid).reduce((s, v) => s + v, 0)
  if (firstHalf === 0) return secondHalf > 0 ? 100 : null
  return ((secondHalf - firstHalf) / firstHalf) * 100
}

/** Save a plain-text file natively to Downloads in Tauri or via browser download. */
export async function downloadTxtFile(filename: string, lines: string[]): Promise<string | null> {
  const savedPath = await saveExportFile(filename, lines.join('\n'), 'text/plain;charset=utf-8')
  useAppStore.getState().addToast({
    type: 'success',
    title: 'Đã lưu file TXT',
    message: savedPath ? `Đã lưu tại: ${savedPath}` : `Đã tải xuống ${filename}`,
  })
  return savedPath
}

interface MiniSparklineProps {
  values: number[]
  color?: string
}

/** Compact inline SVG sparkline for domain/property cards. */
export const MiniSparkline: React.FC<MiniSparklineProps> = ({ values, color = '#10b981' }) => {
  const rawId = useId()
  const gradId = `spark-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`

  if (values.length < 2) {
    return <div className="w-20 h-6 rounded bg-[var(--bg-base)]/40 border border-[var(--border-subtle)]/50" />
  }

  const w = 80
  const h = 24
  const pad = 2
  const max = Math.max(1, ...values)
  const min = Math.min(0, ...values)
  const span = Math.max(1, max - min)

  const coords = values.map((v, i) => {
    const x = pad + (i / (values.length - 1)) * (w - pad * 2)
    const y = pad + (h - pad * 2) - ((v - min) / span) * (h - pad * 2)
    return { x, y }
  })

  const line = coords.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(' ')
  const area = `${line} L ${coords[coords.length - 1].x.toFixed(1)} ${(h - pad).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(h - pad).toFixed(1)} Z`

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-20 h-6 shrink-0 overflow-visible">
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.32" />
          <stop offset="100%" stopColor={color} stopOpacity="0.02" />
        </linearGradient>
      </defs>
      <path d={area} fill={`url(#${gradId})`} />
      <path d={line} fill="none" stroke={color} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

interface DataActionToolbarProps {
  totalCount: number
  unitLabel: string
  searchValue: string
  onSearchChange: (val: string) => void
  searchPlaceholder: string
  copyLabel?: string
  onCopyAll?: () => void | Promise<unknown>
  onDownloadTxt?: () => void | Promise<unknown>
  websiteUrl?: string | null
  siteDomain?: string | null
}

/** Shared summary + quick links + copy + TXT export + search filter toolbar for detail tabs. */
export const DataActionToolbar: React.FC<DataActionToolbarProps> = ({
  totalCount,
  unitLabel,
  searchValue,
  onSearchChange,
  searchPlaceholder,
  copyLabel = 'Sao chép',
  onCopyAll,
  onDownloadTxt,
  websiteUrl,
  siteDomain,
}) => {
  const googleSiteUrl = siteDomain
    ? `https://www.google.com/search?q=${encodeURIComponent(`site:${siteDomain}`)}`
    : null

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)]">
        <div className="text-xs text-[var(--text-secondary)]">
          Tổng cộng: <span className="font-bold font-mono text-[var(--text-primary)]">{totalCount.toLocaleString()}</span>{' '}
          {unitLabel}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {websiteUrl && (
            <button
              type="button"
              onClick={() => openExternalUrl(websiteUrl)}
              title={websiteUrl}
              className="px-2.5 py-1.5 rounded-lg bg-[var(--bg-card)] hover:bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[11px] font-medium text-[var(--text-primary)] flex items-center gap-1.5 transition-colors"
            >
              <ExternalLink size={12} />
              <span>Mở website</span>
            </button>
          )}
          {googleSiteUrl && (
            <button
              type="button"
              onClick={() => openExternalUrl(googleSiteUrl)}
              title={`Tìm trên Google: site:${siteDomain}`}
              className="px-2.5 py-1.5 rounded-lg bg-[var(--bg-card)] hover:bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[11px] font-medium text-indigo-400 flex items-center gap-1.5 transition-colors"
            >
              <Search size={12} />
              <span>Check SEO</span>
            </button>
          )}
          {onCopyAll && (
            <button
              type="button"
              onClick={async () => {
                try {
                  await onCopyAll()
                } catch (err: any) {
                  useAppStore.getState().addToast({
                    type: 'error',
                    title: 'Lỗi sao chép',
                    message: err?.message || 'Không thể sao chép vào clipboard.',
                  })
                }
              }}
              disabled={totalCount === 0}
              className="px-2.5 py-1.5 rounded-lg bg-[var(--bg-card)] hover:bg-[var(--bg-elevated)] disabled:opacity-40 border border-[var(--border-subtle)] text-[11px] font-medium text-[var(--text-primary)] flex items-center gap-1.5 transition-colors"
            >
              <Copy size={12} />
              <span>{copyLabel}</span>
            </button>
          )}
          {onDownloadTxt && (
            <button
              type="button"
              onClick={async () => {
                try {
                  await onDownloadTxt()
                } catch (err: any) {
                  useAppStore.getState().addToast({
                    type: 'error',
                    title: 'Lỗi lưu file',
                    message: err?.message || 'Không thể lưu file TXT.',
                  })
                }
              }}
              disabled={totalCount === 0}
              className="px-2.5 py-1.5 rounded-lg bg-[var(--bg-card)] hover:bg-[var(--bg-elevated)] disabled:opacity-40 border border-[var(--border-subtle)] text-[11px] font-medium text-[var(--text-primary)] flex items-center gap-1.5 transition-colors"
            >
              <Download size={12} />
              <span>Lưu file TXT</span>
            </button>
          )}
        </div>
      </div>

      <div className="relative">
        <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
        <input
          type="text"
          value={searchValue}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder={searchPlaceholder}
          className="w-full pl-9 pr-3 py-2 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] focus:border-indigo-500 text-xs text-[var(--text-primary)] outline-none transition-colors"
        />
      </div>
    </div>
  )
}

export interface TrendPoint {
  label: string
  primary: number
  secondary?: number
}

interface TrendAreaChartProps {
  title: string
  subtitle?: string
  points: TrendPoint[]
  primaryLabel: string
  secondaryLabel?: string
  primaryColor?: string
  secondaryColor?: string
  emptyMessage?: string
}

/** Lightweight SVG dual-series trend chart driven strictly by real API points. */
export const TrendAreaChart: React.FC<TrendAreaChartProps> = ({
  title,
  subtitle,
  points,
  primaryLabel,
  secondaryLabel,
  primaryColor = '#6366f1',
  secondaryColor = '#38bdf8',
  emptyMessage = 'Chưa có dữ liệu chuỗi thời gian.',
}) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null)
  const rawId = useId()
  const gradId = `grad-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`

  const width = 640
  const height = 180
  const padX = 12
  const padY = 16
  const innerW = width - padX * 2
  const innerH = height - padY * 2

  const maxPrimary = Math.max(1, ...points.map((p) => p.primary))
  const maxSecondary = Math.max(1, ...points.map((p) => p.secondary ?? 0))

  const getCoords = (getter: (p: TrendPoint) => number, maxVal: number) => {
    if (points.length === 0) return []
    return points.map((p, idx) => {
      const x =
        points.length === 1
          ? padX + innerW / 2
          : padX + (idx / (points.length - 1)) * innerW
      const y = padY + innerH - (getter(p) / maxVal) * innerH
      return { x, y }
    })
  }

  const primaryCoords = getCoords((p) => p.primary, maxPrimary)
  const secondaryCoords = secondaryLabel
    ? getCoords((p) => p.secondary ?? 0, maxSecondary)
    : []

  const buildLinePath = (coords: { x: number; y: number }[]) => {
    if (coords.length === 0) return ''
    return coords.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(' ')
  }

  const buildAreaPath = (coords: { x: number; y: number }[]) => {
    if (coords.length === 0) return ''
    const line = buildLinePath(coords)
    const last = coords[coords.length - 1]
    const first = coords[0]
    return `${line} L ${last.x.toFixed(1)} ${(padY + innerH).toFixed(1)} L ${first.x.toFixed(1)} ${(padY + innerH).toFixed(1)} Z`
  }

  const activePoint = hoverIdx !== null && points[hoverIdx] ? points[hoverIdx] : null

  return (
    <div className="p-4 rounded-2xl glass-card space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--border-subtle)]">
        <div>
          <h3 className="text-xs font-semibold text-[var(--text-primary)]">{title}</h3>
          {subtitle && <p className="text-[10px] text-[var(--text-muted)]">{subtitle}</p>}
        </div>

        <div className="flex items-center gap-3 text-[10px] font-mono">
          <span className="flex items-center gap-1.5 text-[var(--text-secondary)]">
            <span className="w-2 h-2 rounded-full" style={{ backgroundColor: primaryColor }}></span>
            <span>{primaryLabel}</span>
          </span>
          {secondaryLabel && (
            <span className="flex items-center gap-1.5 text-[var(--text-secondary)]">
              <span className="w-2 h-2 rounded-full" style={{ backgroundColor: secondaryColor }}></span>
              <span>{secondaryLabel}</span>
            </span>
          )}
        </div>
      </div>

      {points.length === 0 ? (
        <div className="h-44 flex items-center justify-center text-xs text-[var(--text-muted)]">
          {emptyMessage}
        </div>
      ) : (
        <div className="space-y-2">
          <div className="relative">
            <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-44 overflow-visible">
              <defs>
                <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={primaryColor} stopOpacity="0.28" />
                  <stop offset="100%" stopColor={primaryColor} stopOpacity="0.02" />
                </linearGradient>
              </defs>

              {/* Grid lines */}
              {[0.25, 0.5, 0.75, 1].map((ratio) => {
                const y = padY + innerH * (1 - ratio)
                return (
                  <line
                    key={ratio}
                    x1={padX}
                    y1={y}
                    x2={width - padX}
                    y2={y}
                    stroke="var(--border-subtle)"
                    strokeDasharray="3 3"
                  />
                )
              })}

              {/* Area & Primary Line */}
              <path d={buildAreaPath(primaryCoords)} fill={`url(#${gradId})`} />
              <path
                d={buildLinePath(primaryCoords)}
                fill="none"
                stroke={primaryColor}
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />

              {/* Secondary Line */}
              {secondaryCoords.length > 0 && (
                <path
                  d={buildLinePath(secondaryCoords)}
                  fill="none"
                  stroke={secondaryColor}
                  strokeWidth="1.75"
                  strokeDasharray="4 3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}

              {/* Hover targets & active marker */}
              {primaryCoords.map((c, idx) => {
                const sliceW = points.length > 1 ? innerW / (points.length - 1) : innerW
                return (
                  <g key={idx}>
                    {hoverIdx === idx && (
                      <>
                        <line
                          x1={c.x}
                          y1={padY}
                          x2={c.x}
                          y2={padY + innerH}
                          stroke="var(--border-mid)"
                        />
                        <circle cx={c.x} cy={c.y} r="4" fill={primaryColor} />
                        {secondaryCoords[idx] && (
                          <circle
                            cx={secondaryCoords[idx].x}
                            cy={secondaryCoords[idx].y}
                            r="3.5"
                            fill={secondaryColor}
                          />
                        )}
                      </>
                    )}
                    <rect
                      x={c.x - sliceW / 2}
                      y={padY}
                      width={Math.max(8, sliceW)}
                      height={innerH}
                      fill="transparent"
                      onMouseEnter={() => setHoverIdx(idx)}
                      onMouseLeave={() => setHoverIdx(null)}
                    />
                  </g>
                )
              })}
            </svg>

            {activePoint && (
              <div className="mt-1 px-2.5 py-1 rounded-lg bg-[var(--bg-base)] border border-[var(--border-mid)] text-[10px] font-mono flex items-center justify-between">
                <span className="text-[var(--text-muted)]">{activePoint.label}</span>
                <div className="flex items-center gap-3">
                  <span style={{ color: primaryColor }}>
                    {primaryLabel}: {activePoint.primary.toLocaleString()}
                  </span>
                  {secondaryLabel && activePoint.secondary !== undefined && (
                    <span style={{ color: secondaryColor }}>
                      {secondaryLabel}: {activePoint.secondary.toLocaleString()}
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="flex items-center justify-between text-[10px] font-mono text-[var(--text-muted)] px-1">
            <span>{points[0]?.label}</span>
            <span>{points[Math.floor(points.length / 2)]?.label}</span>
            <span>{points[points.length - 1]?.label}</span>
          </div>
        </div>
      )}
    </div>
  )
}

export interface ShareItem {
  label: string
  value: number
  subtext?: string
}

interface HorizontalShareListProps {
  title: string
  items: ShareItem[]
  barColor?: string
  valueSuffix?: string
  emptyMessage?: string
}

/** Ranked horizontal breakdown bars computed directly from API values. */
export const HorizontalShareList: React.FC<HorizontalShareListProps> = ({
  title,
  items,
  barColor = '#6366f1',
  valueSuffix = '',
  emptyMessage = 'Chưa có dữ liệu.',
}) => {
  const total = items.reduce((sum, item) => sum + item.value, 0)
  const max = Math.max(1, ...items.map((item) => item.value))

  return (
    <div className="p-4 rounded-2xl glass-card space-y-3">
      <div className="flex items-center justify-between pb-2 border-b border-[var(--border-subtle)]">
        <h3 className="text-xs font-semibold text-[var(--text-primary)]">{title}</h3>
        <span className="text-[10px] font-mono text-[var(--text-muted)]">{items.length} mục</span>
      </div>

      {items.length === 0 ? (
        <div className="py-8 text-center text-xs text-[var(--text-muted)]">{emptyMessage}</div>
      ) : (
        <div className="space-y-2.5">
          {items.map((item) => {
            const pct = total > 0 ? ((item.value / total) * 100).toFixed(1) : '0.0'
            const barWidth = Math.max(4, Math.round((item.value / max) * 100))
            return (
              <div key={item.label} className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="font-medium text-[var(--text-primary)] truncate">{item.label}</span>
                  <div className="flex items-center gap-2 shrink-0 font-mono text-[10px]">
                    <span className="text-[var(--text-secondary)]">
                      {item.value.toLocaleString()}
                      {valueSuffix}
                    </span>
                    <span className="text-[var(--text-muted)]">({pct}%)</span>
                  </div>
                </div>
                <div className="h-1.5 rounded-full bg-[var(--bg-base)] overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all"
                    style={{ width: `${barWidth}%`, backgroundColor: barColor }}
                  />
                </div>
                {item.subtext && (
                  <div className="text-[10px] font-mono text-[var(--text-muted)]">{item.subtext}</div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
