import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  Search,
  Sparkles,
  HelpCircle,
  GitCompareArrows,
  Filter,
  Copy,
  Download,
  ExternalLink,
  TrendingUp,
  History,
  Trash2,
  Loader2,
  StopCircle,
  CheckSquare,
  Square,
  Ban,
  Globe2,
  Languages,
  Layers,
  Database,
} from 'lucide-react'
import { useAppStore } from '../../lib/useAppStore'
import {
  GscSearchRow,
  KeywordCategory,
  KeywordIntent,
  KeywordResearchBatch,
  KeywordSourceChannel,
  KeywordSuggestionItem,
} from '../../types'
import {
  GscLookupEntry,
  KEYWORD_CHANNELS,
  KEYWORD_LANGUAGES,
  KEYWORD_MARKETS,
  runGoogleKeywordResearch,
} from './api'
import { copyToClipboard, openExternalUrl } from '../../lib/utils'
import { localDb, formatSyncedAt } from '../../lib/db'
import { downloadTxtFile } from '../../components/common/DashboardCharts'

type ActiveKwTab = 'all' | KeywordCategory | 'history'
type SortField = 'relevance' | 'hits' | 'words-desc' | 'words-asc' | 'alpha'

const INTENT_META: Record<KeywordIntent, { label: string; badgeClass: string }> = {
  transactional: {
    label: 'Giao dịch',
    badgeClass: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
  },
  commercial: {
    label: 'Thương mại',
    badgeClass: 'bg-amber-500/15 text-amber-400 border-amber-500/30',
  },
  informational: {
    label: 'Thông tin',
    badgeClass: 'bg-sky-500/15 text-sky-400 border-sky-500/30',
  },
  navigational: {
    label: 'Điều hướng',
    badgeClass: 'bg-purple-500/15 text-purple-400 border-purple-500/30',
  },
  general: {
    label: 'Chung',
    badgeClass: 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] border-[var(--border-subtle)]',
  },
}

function downloadCsvFile(filename: string, items: KeywordSuggestionItem[]) {
  const escapeCsv = (val: unknown) => `"${String(val ?? '').replace(/"/g, '""')}"`
  const header = [
    'Keyword',
    'Category',
    'Modifier',
    'Intent',
    'Google Score',
    'Suggest Rank',
    'Hits',
    'Words',
    'Characters',
    'GSC Clicks',
    'GSC Impressions',
    'GSC Position',
  ].join(',')
  const rows = items.map((i) =>
    [
      escapeCsv(i.keyword),
      escapeCsv(i.category),
      escapeCsv(i.modifier),
      escapeCsv(INTENT_META[i.intent].label),
      i.relevance,
      i.rank,
      i.hits,
      i.wordCount,
      i.charCount,
      i.gscClicks ?? '',
      i.gscImpressions ?? '',
      i.gscPosition ? i.gscPosition.toFixed(1) : '',
    ].join(',')
  )
  // UTF-8 BOM so Vietnamese characters render cleanly in Excel
  const blob = new Blob(['\uFEFF' + [header, ...rows].join('\n')], {
    type: 'text/csv;charset=utf-8',
  })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}

export const KeywordToolView: React.FC = () => {
  const { addToast, showConfirm } = useAppStore()

  // Query controls
  const [seedInput, setSeedInput] = useState('')
  const [channel, setChannel] = useState<KeywordSourceChannel>('google')
  const [gl, setGl] = useState('vn')
  const [hl, setHl] = useState('vi')
  const [depth, setDepth] = useState<'standard' | 'deep'>('standard')

  // Scan state
  const [scanning, setScanning] = useState(false)
  const [progress, setProgress] = useState<{ done: number; total: number; found: number }>({
    done: 0,
    total: 0,
    found: 0,
  })
  const abortRef = useRef<AbortController | null>(null)

  // Current batch & history in SQLite DB
  const [currentBatch, setCurrentBatch] = useState<KeywordResearchBatch | null>(null)
  const [historyList, setHistoryList] = useState<KeywordResearchBatch[]>([])
  const [gscLookup, setGscLookup] = useState<Map<string, GscLookupEntry>>(new Map())

  // Filters & Table state
  const [activeTab, setActiveTab] = useState<ActiveKwTab>('all')
  const [includeFilter, setIncludeFilter] = useState('')
  const [negativeFilter, setNegativeFilter] = useState('')
  const [intentFilter, setIntentFilter] = useState<'all' | KeywordIntent>('all')
  const [minWords, setMinWords] = useState<number>(0)
  const [gscOnlyFilter, setGscOnlyFilter] = useState<'all' | 'matched' | 'unmatched'>('all')
  const [sortBy, setSortBy] = useState<SortField>('relevance')
  const [selectedKeywords, setSelectedKeywords] = useState<Set<string>>(new Set())

  // Load cached batches & GSC cross-check lookup from local SQLite DB
  useEffect(() => {
    let active = true

    localDb.getCache<KeywordResearchBatch[]>('keyword_tool', 'history').then((res) => {
      if (!active || !res?.data) return
      const batches = Array.isArray(res.data)
        ? res.data.filter((b) => b && Array.isArray(b.items))
        : []
      setHistoryList(batches)
      if (batches[0]) {
        setCurrentBatch(batches[0])
        setSeedInput(batches[0].seed)
        setChannel(batches[0].channel)
        setGl(batches[0].gl)
        setHl(batches[0].hl)
      }
    })

    // Cross-reference locally cached Search Console keywords if user has synced GSC before
    localDb.getNamespaceCache<any>('gsc').then((entries) => {
      if (!active) return
      const map = new Map<string, GscLookupEntry>()
      for (const rec of Object.values(entries)) {
        const queries: GscSearchRow[] = rec?.data?.topQueries
        if (!Array.isArray(queries)) continue
        for (const row of queries) {
          const kw = row.keys?.[0]?.toLowerCase().trim()
          if (!kw) continue
          const prev = map.get(kw)
          if (!prev || row.clicks > prev.clicks || row.impressions > prev.impressions) {
            map.set(kw, {
              clicks: row.clicks,
              impressions: row.impressions,
              position: row.position,
            })
          }
        }
      }
      setGscLookup(map)
    })

    return () => {
      active = false
      abortRef.current?.abort()
    }
  }, [])

  const handleStartScan = async (e?: React.FormEvent) => {
    e?.preventDefault()
    const seed = seedInput.trim()
    if (!seed) return

    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller

    setScanning(true)
    setSelectedKeywords(new Set())
    if (activeTab === 'history') setActiveTab('all')
    setProgress({ done: 0, total: 1, found: 0 })

    const batchId = `${channel}:${gl}:${hl}:${seed.toLowerCase()}`
    const liveBatchBase: KeywordResearchBatch = {
      id: batchId,
      seed,
      channel,
      gl,
      hl,
      depth,
      items: [],
      syncedAt: String(Date.now()),
    }

    try {
      const items = await runGoogleKeywordResearch({
        seed,
        channel,
        gl,
        hl,
        depth,
        gscLookup,
        signal: controller.signal,
        onProgress: (info) => {
          setProgress({ done: info.done, total: info.total, found: info.found })
          setCurrentBatch({ ...liveBatchBase, items: info.items })
        },
      })

      const finalBatch: KeywordResearchBatch = {
        ...liveBatchBase,
        items,
        syncedAt: String(Date.now()),
      }

      if (items.length > 0) {
        finalBatch.syncedAt = String(Date.now())
        const nextHistory = [finalBatch, ...historyList.filter((b) => b.id !== finalBatch.id)].slice(0, 30)
        const ts = await localDb.setCache('keyword_tool', 'history', nextHistory)
        finalBatch.syncedAt = ts
        setCurrentBatch(finalBatch)
        setHistoryList(nextHistory)
        addToast({
          type: 'success',
          title: controller.signal.aborted ? 'Đã dừng & lưu kết quả tạm' : 'Tìm từ khóa hoàn tất',
          message: `Thu thập được ${items.length.toLocaleString()} từ khóa thực tế từ Google Suggest (${gl.toUpperCase()}).`,
        })
      } else {
        setCurrentBatch(finalBatch)
        addToast({
          type: 'warning',
          message: 'Không tìm thấy gợi ý từ khóa nào cho truy vấn này.',
        })
      }
    } catch (err: any) {
      addToast({
        type: 'error',
        title: 'Lỗi quét Google Suggest',
        message: err?.message || 'Không thể kết nối tới Google Autocomplete.',
      })
    } finally {
      setScanning(false)
    }
  }

  const handleStopScan = () => {
    abortRef.current?.abort()
  }

  const items = currentBatch?.items || []

  const categoryCounts = useMemo(() => {
    const counts = { all: items.length, suggestions: 0, questions: 0, prepositions: 0, comparisons: 0 }
    for (const item of items) {
      counts[item.category] += 1
    }
    return counts
  }, [items])

  const filteredItems = useMemo(() => {
    const inc = includeFilter.trim().toLowerCase()
    const negs = negativeFilter
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)

    const list = items.filter((item) => {
      if (activeTab !== 'all' && activeTab !== 'history' && item.category !== activeTab) {
        return false
      }
      const lower = item.keyword.toLowerCase()
      if (inc && !lower.includes(inc)) return false
      if (negs.length > 0 && negs.some((neg) => lower.includes(neg))) return false
      if (intentFilter !== 'all' && item.intent !== intentFilter) return false
      if (minWords > 0 && item.wordCount < minWords) return false
      if (gscOnlyFilter === 'matched' && item.gscClicks === undefined) return false
      if (gscOnlyFilter === 'unmatched' && item.gscClicks !== undefined) return false
      return true
    })

    return [...list].sort((a, b) => {
      switch (sortBy) {
        case 'hits':
          return b.hits - a.hits || b.relevance - a.relevance
        case 'words-desc':
          return b.wordCount - a.wordCount || b.relevance - a.relevance
        case 'words-asc':
          return a.wordCount - b.wordCount || b.relevance - a.relevance
        case 'alpha':
          return a.keyword.localeCompare(b.keyword, 'vi')
        case 'relevance':
        default:
          return b.relevance - a.relevance || b.hits - a.hits || a.rank - b.rank
      }
    })
  }, [items, activeTab, includeFilter, negativeFilter, intentFilter, minWords, gscOnlyFilter, sortBy])

  const allVisibleSelected =
    filteredItems.length > 0 && filteredItems.every((i) => selectedKeywords.has(i.keyword))

  const toggleSelectAllVisible = () => {
    setSelectedKeywords((prev) => {
      const next = new Set(prev)
      if (allVisibleSelected) {
        for (const item of filteredItems) next.delete(item.keyword)
      } else {
        for (const item of filteredItems) next.add(item.keyword)
      }
      return next
    })
  }

  const toggleRow = (kw: string) => {
    setSelectedKeywords((prev) => {
      const next = new Set(prev)
      if (next.has(kw)) next.delete(kw)
      else next.add(kw)
      return next
    })
  }

  const getExportTargetItems = (): KeywordSuggestionItem[] => {
    if (selectedKeywords.size > 0) {
      return filteredItems.filter((i) => selectedKeywords.has(i.keyword))
    }
    return filteredItems
  }

  const handleCopyKeywords = async () => {
    const target = getExportTargetItems()
    if (target.length === 0) return
    await copyToClipboard(target.map((t) => t.keyword).join('\n'))
    addToast({
      type: 'success',
      message: `Đã sao chép ${target.length.toLocaleString()} từ khóa vào clipboard`,
    })
  }

  const handleExportCsv = () => {
    const target = getExportTargetItems()
    if (target.length === 0) return
    const slug = (currentBatch?.seed || 'keywords').replace(/[^a-z0-9-_]+/gi, '-').toLowerCase()
    downloadCsvFile(`keywordtool-${slug}-${gl}.csv`, target)
    addToast({ type: 'success', message: `Đã xuất ${target.length} từ khóa ra file CSV` })
  }

  const handleExportTxt = () => {
    const target = getExportTargetItems()
    if (target.length === 0) return
    const slug = (currentBatch?.seed || 'keywords').replace(/[^a-z0-9-_]+/gi, '-').toLowerCase()
    downloadTxtFile(
      `keywordtool-${slug}-${gl}.txt`,
      target.map((t) => t.keyword)
    )
    addToast({ type: 'success', message: `Đã xuất ${target.length} từ khóa ra file TXT` })
  }

  const handleDeleteHistoryBatch = (batch: KeywordResearchBatch) => {
    showConfirm({
      title: `Xóa lịch sử từ khóa "${batch.seed}"?`,
      message: 'Bản lưu từ khóa này sẽ bị xóa khỏi SQLite DB local.',
      confirmText: 'Xóa',
      isDestructive: true,
      onConfirm: async () => {
        const nextHistory = historyList.filter((b) => b.id !== batch.id)
        await localDb.setCache('keyword_tool', 'history', nextHistory)
        setHistoryList(nextHistory)
        if (currentBatch?.id === batch.id) {
          setCurrentBatch(null)
        }
        addToast({ type: 'info', message: `Đã xóa "${batch.seed}"` })
      },
    })
  }

  const longTailCount = useMemo(() => items.filter((i) => i.wordCount >= 4).length, [items])
  const gscMatchedCount = useMemo(
    () => items.filter((i) => i.gscClicks !== undefined).length,
    [items]
  )

  return (
    <div className="flex-1 h-full overflow-y-auto p-6 space-y-5 animate-fade-in">
      {/* Top Channel Pills (KeywordTool.io style) */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-2xl bg-[var(--bg-base)] border border-[var(--border-subtle)]">
          {KEYWORD_CHANNELS.map((ch) => {
            const active = channel === ch.id
            return (
              <button
                key={ch.id}
                type="button"
                onClick={() => setChannel(ch.id)}
                title={ch.desc}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-medium transition-all ${
                  active
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {ch.label}
              </button>
            )
          })}
        </div>

        <div className="flex items-center gap-2 text-[11px] text-[var(--text-muted)]">
          <Database size={12} className="text-indigo-400" />
          <span>
            DB local: <span className="font-mono text-[var(--text-secondary)]">{formatSyncedAt(currentBatch?.syncedAt)}</span>
          </span>
          {gscLookup.size > 0 && (
            <span className="px-2 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400">
              Đối chiếu {gscLookup.size.toLocaleString()} từ khóa GSC
            </span>
          )}
        </div>
      </div>

      {/* Seed Search Bar Card */}
      <form onSubmit={handleStartScan} className="p-4 rounded-2xl glass-card space-y-3">
        <div className="flex flex-col lg:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              type="text"
              value={seedInput}
              onChange={(e) => setSeedInput(e.target.value)}
              placeholder="Nhập từ khóa gốc (VD: tải video tiktok, thiết kế website, phần mềm crm...)"
              className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] focus:border-indigo-500 text-xs text-[var(--text-primary)] outline-none"
              required
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)]">
              <Globe2 size={13} className="text-[var(--text-muted)]" />
              <select
                value={gl}
                onChange={(e) => setGl(e.target.value)}
                className="bg-transparent text-xs text-[var(--text-primary)] outline-none"
              >
                {KEYWORD_MARKETS.map((m) => (
                  <option key={m.gl} value={m.gl}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)]">
              <Languages size={13} className="text-[var(--text-muted)]" />
              <select
                value={hl}
                onChange={(e) => setHl(e.target.value)}
                className="bg-transparent text-xs text-[var(--text-primary)] outline-none"
              >
                {KEYWORD_LANGUAGES.map((l) => (
                  <option key={l.hl} value={l.hl}>
                    {l.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)]">
              <Layers size={13} className="text-[var(--text-muted)]" />
              <select
                value={depth}
                onChange={(e) => setDepth(e.target.value as 'standard' | 'deep')}
                className="bg-transparent text-xs text-[var(--text-primary)] outline-none"
              >
                <option value="standard">Tiêu chuẩn (A-Z, 0-9, Câu hỏi)</option>
                <option value="deep">Chuyên sâu (+Đảo đầu A-Z & Dấu)</option>
              </select>
            </div>

            {scanning ? (
              <button
                type="button"
                onClick={handleStopScan}
                className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-medium flex items-center gap-2 shrink-0"
              >
                <StopCircle size={14} />
                <span>Dừng quét</span>
              </button>
            ) : (
              <button
                type="submit"
                disabled={!seedInput.trim()}
                className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-medium flex items-center gap-2 shrink-0 shadow-sm"
              >
                <Search size={14} />
                <span>Tìm từ khóa</span>
              </button>
            )}
          </div>
        </div>

        {/* Live Scan Progress */}
        {scanning && (
          <div className="space-y-1.5 pt-1">
            <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
              <span className="flex items-center gap-1.5">
                <Loader2 size={12} className="animate-spin text-indigo-400" />
                Đang quét Google Autocomplete ({progress.done}/{progress.total} truy vấn)...
              </span>
              <span className="font-mono text-indigo-400 font-semibold">
                {progress.found.toLocaleString()} từ khóa
              </span>
            </div>
            <div className="h-1.5 rounded-full bg-[var(--bg-base)] overflow-hidden">
              <div
                className="h-full bg-indigo-500 transition-all duration-150"
                style={{
                  width: `${progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0}%`,
                }}
              />
            </div>
          </div>
        )}
      </form>

      {/* Summary KPI Row */}
      {items.length > 0 && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-4 rounded-2xl glass-card space-y-1">
            <div className="text-[11px] text-[var(--text-muted)]">Tổng từ khóa duy nhất</div>
            <div className="text-xl font-bold text-[var(--text-primary)]">{items.length.toLocaleString()}</div>
            <div className="text-[11px] text-[var(--text-secondary)] truncate">
              Seed: "{currentBatch?.seed}" ({currentBatch?.channel.toUpperCase()})
            </div>
          </div>
          <div className="p-4 rounded-2xl glass-card space-y-1">
            <div className="text-[11px] text-[var(--text-muted)]">Từ khóa Câu hỏi</div>
            <div className="text-xl font-bold text-sky-400">{categoryCounts.questions.toLocaleString()}</div>
            <div className="text-[11px] text-[var(--text-secondary)]">Rất tốt cho bài Blog / FAQ</div>
          </div>
          <div className="p-4 rounded-2xl glass-card space-y-1">
            <div className="text-[11px] text-[var(--text-muted)]">Long-tail (&ge; 4 từ)</div>
            <div className="text-xl font-bold text-emerald-400">{longTailCount.toLocaleString()}</div>
            <div className="text-[11px] text-[var(--text-secondary)]">Cạnh tranh thấp, dễ SEO</div>
          </div>
          <div className="p-4 rounded-2xl glass-card space-y-1">
            <div className="text-[11px] text-[var(--text-muted)]">Trùng từ khóa GSC của bạn</div>
            <div className="text-xl font-bold text-amber-400">{gscMatchedCount.toLocaleString()}</div>
            <div className="text-[11px] text-[var(--text-secondary)]">
              {(items.length - gscMatchedCount).toLocaleString()} từ khóa cơ hội mới
            </div>
          </div>
        </div>
      )}

      {/* Sub Tabs (KeywordTool.io Style) */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border-subtle)] pb-3">
        {[
          { id: 'all', label: 'Keyword Suggestions', icon: Sparkles, badge: categoryCounts.all },
          { id: 'questions', label: 'Questions', icon: HelpCircle, badge: categoryCounts.questions },
          { id: 'prepositions', label: 'Prepositions', icon: Filter, badge: categoryCounts.prepositions },
          { id: 'comparisons', label: 'Comparisons', icon: GitCompareArrows, badge: categoryCounts.comparisons },
          { id: 'history', label: 'Lịch sử DB', icon: History, badge: historyList.length },
        ].map((tab) => {
          const Icon = tab.icon
          const active = activeTab === tab.id
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as ActiveKwTab)}
              className={`px-3.5 py-2 rounded-xl text-xs font-medium flex items-center gap-2 transition-all ${
                active
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Icon size={14} />
              <span>{tab.label}</span>
              <span className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono ${active ? 'bg-white/20' : 'bg-[var(--bg-base)]'}`}>
                {tab.badge.toLocaleString()}
              </span>
            </button>
          )
        })}
      </div>

      {/* History Tab */}
      {activeTab === 'history' ? (
        historyList.length === 0 ? (
          <div className="p-10 rounded-2xl glass-card text-center space-y-2">
            <p className="text-sm font-medium text-[var(--text-primary)]">Chưa có lịch sử tìm kiếm từ khóa</p>
            <p className="text-xs text-[var(--text-muted)]">
              Nhập từ khóa gốc ở trên và nhấn "Tìm từ khóa" để lưu kết quả vào SQLite DB local.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {historyList.map((batch) => (
              <div
                key={batch.id}
                onClick={() => {
                  setCurrentBatch(batch)
                  setSeedInput(batch.seed)
                  setChannel(batch.channel)
                  setGl(batch.gl)
                  setHl(batch.hl)
                  setSelectedKeywords(new Set())
                  setActiveTab('all')
                }}
                className={`p-4 rounded-2xl glass-card cursor-pointer hover:border-indigo-500/40 transition-all flex items-center justify-between gap-3 ${
                  currentBatch?.id === batch.id ? 'border border-indigo-500/40' : ''
                }`}
              >
                <div className="min-w-0 space-y-1">
                  <h4 className="text-xs font-semibold text-[var(--text-primary)] truncate">
                    "{batch.seed}"
                  </h4>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    {batch.items.length.toLocaleString()} từ khóa • {batch.channel.toUpperCase()} • {batch.gl.toUpperCase()}/{batch.hl}
                  </p>
                  <p className="text-[10px] font-mono text-[var(--text-muted)]">
                    {formatSyncedAt(batch.syncedAt)}
                  </p>
                </div>
                <button
                  onClick={(e) => {
                    e.stopPropagation()
                    handleDeleteHistoryBatch(batch)
                  }}
                  className="p-1.5 rounded-lg hover:bg-rose-500/10 text-[var(--text-muted)] hover:text-rose-400 shrink-0"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
        )
      ) : items.length === 0 && !scanning ? (
        <div className="p-12 rounded-2xl glass-card text-center space-y-3">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center text-indigo-400">
            <Search size={22} />
          </div>
          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              Nghiên cứu từ khóa chuẩn Google Autocomplete
            </h3>
            <p className="text-xs text-[var(--text-secondary)] max-w-lg mx-auto">
              Nhập 1 từ khóa gốc (Seed Keyword), công cụ sẽ tự động mở rộng theo bảng chữ cái A-Z, số 0-9, câu hỏi (Questions), giới từ (Prepositions) và từ khóa so sánh (VS) trực tiếp từ Google Suggest theo đúng quốc gia & ngôn ngữ bạn chọn.
            </p>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Filters + Export Basket Toolbar */}
          <div className="p-4 rounded-2xl glass-card space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-2.5">
              <div className="relative">
                <Filter size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
                <input
                  type="text"
                  value={includeFilter}
                  onChange={(e) => setIncludeFilter(e.target.value)}
                  placeholder="Lọc chứa từ..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] outline-none"
                />
              </div>

              <div className="relative">
                <Ban size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-rose-400" />
                <input
                  type="text"
                  value={negativeFilter}
                  onChange={(e) => setNegativeFilter(e.target.value)}
                  placeholder="Loại trừ (cách dấu phẩy)..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] outline-none"
                />
              </div>

              <select
                value={intentFilter}
                onChange={(e) => setIntentFilter(e.target.value as any)}
                className="px-3 py-1.5 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] outline-none"
              >
                <option value="all">Mọi Intent tìm kiếm</option>
                <option value="informational">Thông tin (Informational)</option>
                <option value="commercial">Thương mại (Commercial)</option>
                <option value="transactional">Giao dịch (Transactional)</option>
                <option value="navigational">Điều hướng (Navigational)</option>
                <option value="general">Chung</option>
              </select>

              <select
                value={minWords}
                onChange={(e) => setMinWords(Number(e.target.value))}
                className="px-3 py-1.5 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] outline-none"
              >
                <option value={0}>Mọi độ dài từ</option>
                <option value={2}>&ge; 2 từ</option>
                <option value={3}>&ge; 3 từ (Long-tail)</option>
                <option value={4}>&ge; 4 từ (Ngách sâu)</option>
                <option value={5}>&ge; 5 từ</option>
              </select>

              <div className="flex gap-2">
                <select
                  value={gscOnlyFilter}
                  onChange={(e) => setGscOnlyFilter(e.target.value as any)}
                  className="flex-1 px-2.5 py-1.5 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] outline-none"
                >
                  <option value="all">GSC: Tất cả</option>
                  <option value="unmatched">Chưa có trên GSC</option>
                  <option value="matched">Đã có trên GSC</option>
                </select>
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as SortField)}
                  className="flex-1 px-2.5 py-1.5 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] outline-none"
                >
                  <option value="relevance">Google Score ↓</option>
                  <option value="hits">Tần suất xuất hiện ↓</option>
                  <option value="words-desc">Số từ ↓</option>
                  <option value="words-asc">Số từ ↑</option>
                  <option value="alpha">A → Z</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border-subtle)]">
              <div className="text-xs text-[var(--text-secondary)] flex items-center gap-3">
                <span>
                  Hiển thị <strong className="font-mono text-[var(--text-primary)]">{filteredItems.length.toLocaleString()}</strong> / {items.length.toLocaleString()} từ khóa
                </span>
                {selectedKeywords.size > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-400 text-[11px] font-medium">
                    Đã chọn {selectedKeywords.size} từ khóa
                    <button
                      type="button"
                      onClick={() => setSelectedKeywords(new Set())}
                      className="ml-2 underline hover:text-indigo-300"
                    >
                      Bỏ chọn
                    </button>
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyKeywords}
                  disabled={filteredItems.length === 0}
                  className="px-3 py-1.5 rounded-xl bg-[var(--bg-elevated)] hover:bg-[var(--bg-card)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-primary)] flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Copy size={13} />
                  <span>
                    Sao chép ({selectedKeywords.size > 0 ? selectedKeywords.size : filteredItems.length})
                  </span>
                </button>
                <button
                  type="button"
                  onClick={handleExportCsv}
                  disabled={filteredItems.length === 0}
                  className="px-3 py-1.5 rounded-xl bg-emerald-600/15 hover:bg-emerald-600/25 border border-emerald-500/30 text-xs font-medium text-emerald-400 flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Download size={13} />
                  <span>Xuất CSV</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportTxt}
                  disabled={filteredItems.length === 0}
                  className="px-3 py-1.5 rounded-xl bg-[var(--bg-elevated)] hover:bg-[var(--bg-card)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-primary)] flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Download size={13} />
                  <span>Xuất TXT</span>
                </button>
              </div>
            </div>
          </div>

          {/* Keywords Table */}
          <div className="rounded-2xl glass-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-base)]/60 text-[11px] font-semibold text-[var(--text-muted)] uppercase tracking-wider">
                    <th className="py-3 px-4 w-10">
                      <button
                        type="button"
                        onClick={toggleSelectAllVisible}
                        className="text-[var(--text-secondary)] hover:text-indigo-400"
                        title="Chọn tất cả từ khóa đang hiển thị"
                      >
                        {allVisibleSelected ? <CheckSquare size={15} className="text-indigo-400" /> : <Square size={15} />}
                      </button>
                    </th>
                    <th className="py-3 px-3">Từ khóa (Keywords)</th>
                    <th className="py-3 px-3">Nhóm / Modifier</th>
                    <th className="py-3 px-3">Search Intent</th>
                    <th className="py-3 px-3">Google Score</th>
                    <th className="py-3 px-3 text-right">Số từ</th>
                    <th className="py-3 px-3">GSC Site</th>
                    <th className="py-3 px-4 text-right">Kiểm tra</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]/60 text-xs">
                  {filteredItems.map((item) => {
                    const checked = selectedKeywords.has(item.keyword)
                    const intentCfg = INTENT_META[item.intent]
                    const scorePct = Math.min(100, Math.max(12, Math.round(((item.relevance - 480) / 820) * 100)))
                    return (
                      <tr
                        key={item.keyword}
                        className={`hover:bg-[var(--bg-elevated)]/40 transition-colors ${
                          checked ? 'bg-indigo-500/5' : ''
                        }`}
                      >
                        <td className="py-2.5 px-4">
                          <button
                            type="button"
                            onClick={() => toggleRow(item.keyword)}
                            className="text-[var(--text-secondary)] hover:text-indigo-400"
                          >
                            {checked ? <CheckSquare size={15} className="text-indigo-400" /> : <Square size={15} />}
                          </button>
                        </td>
                        <td className="py-2.5 px-3 font-medium text-[var(--text-primary)]">
                          <div className="flex items-center gap-2">
                            <span>{item.keyword}</span>
                          </div>
                        </td>
                        <td className="py-2.5 px-3">
                          <span className="px-2 py-0.5 rounded-md bg-[var(--bg-base)] border border-[var(--border-subtle)] text-[10px] font-mono text-[var(--text-secondary)]">
                            {item.modifier}
                          </span>
                        </td>
                        <td className="py-2.5 px-3">
                          <span className={`px-2 py-0.5 rounded-full border text-[10px] font-medium ${intentCfg.badgeClass}`}>
                            {intentCfg.label}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 min-w-[140px]">
                          <div className="flex items-center gap-2">
                            <div className="flex-1 h-1.5 rounded-full bg-[var(--bg-base)] overflow-hidden">
                              <div
                                className="h-full rounded-full bg-indigo-500"
                                style={{ width: `${scorePct}%` }}
                              />
                            </div>
                            <span className="text-[11px] font-mono text-[var(--text-secondary)] w-12 text-right">
                              {item.relevance}
                            </span>
                            <span className="text-[10px] font-mono text-[var(--text-muted)]" title="Thứ hạng gợi ý Google (#1 cao nhất)">
                              #{item.rank}
                            </span>
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-[11px] text-[var(--text-secondary)]">
                          {item.wordCount}
                        </td>
                        <td className="py-2.5 px-3">
                          {item.gscClicks !== undefined ? (
                            <span className="text-[10px] font-mono text-emerald-400">
                              {item.gscClicks}c / {item.gscImpressions}i (#{item.gscPosition?.toFixed(1)})
                            </span>
                          ) : (
                            <span className="text-[10px] text-[var(--text-muted)]">—</span>
                          )}
                        </td>
                        <td className="py-2.5 px-4 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                openExternalUrl(
                                  `https://www.google.com/search?q=${encodeURIComponent(item.keyword)}&gl=${gl}&hl=${hl}`
                                )
                              }
                              title="Tìm trên Google"
                              className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-indigo-400"
                            >
                              <ExternalLink size={13} />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                openExternalUrl(
                                  `https://trends.google.com/trends/explore?q=${encodeURIComponent(item.keyword)}&geo=${gl.toUpperCase()}`
                                )
                              }
                              title="Xem Google Trends"
                              className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-emerald-400"
                            >
                              <TrendingUp size={13} />
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                await copyToClipboard(item.keyword)
                                addToast({ type: 'success', message: `Đã copy "${item.keyword}"` })
                              }}
                              title="Copy từ khóa"
                              className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] text-[var(--text-secondary)]"
                            >
                              <Copy size={13} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
