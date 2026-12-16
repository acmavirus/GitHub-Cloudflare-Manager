import React, { useState, useEffect, useCallback } from 'react'
import {
  Search,
  RotateCw,
  Flame,
  Star,
  GitFork,
  ExternalLink,
  Copy,
  Loader2,
  AlertCircle,
} from 'lucide-react'
import { githubApi } from './api'
import { GitHubRepo } from '../../types'
import { useAppStore } from '../../lib/useAppStore'
import { copyToClipboard } from '../../lib/utils'
import { localDb, formatSyncedAt } from '../../lib/db'

type Timeframe = 'daily' | 'weekly' | 'monthly'

const TIMEFRAME_LABELS: Record<Timeframe, string> = {
  daily: 'Daily',
  weekly: 'Weekly',
  monthly: 'Monthly',
}

export const GitHubTrending: React.FC = () => {
  const { githubToken, addToast } = useAppStore()

  const [timeframe, setTimeframe] = useState<Timeframe>('daily')
  const [query, setQuery] = useState('')
  const [submittedQuery, setSubmittedQuery] = useState('')
  const [repos, setRepos] = useState<GitHubRepo[]>([])
  const [loading, setLoading] = useState(false)
  const [syncedAt, setSyncedAt] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const cacheKey = `trending:${timeframe}:${submittedQuery}`

  useEffect(() => {
    let active = true
    localDb.getCache<GitHubRepo[]>('github', cacheKey).then((cached) => {
      if (!active) return
      if (cached) {
        setRepos(cached.data)
        setSyncedAt(cached.syncedAt)
      } else {
        setRepos([])
        setSyncedAt(null)
      }
    })
    return () => {
      active = false
    }
  }, [cacheKey])

  const loadTrending = useCallback(async (overrideQuery?: string) => {
    const q = overrideQuery !== undefined ? overrideQuery : submittedQuery
    const key = `trending:${timeframe}:${q}`
    setLoading(true)
    setError(null)
    try {
      const items = await githubApi.getTrending(timeframe, q, githubToken)
      setRepos(items)
      const ts = await localDb.setCache('github', key, items)
      setSyncedAt(ts)
      addToast({ type: 'success', message: `Đã cập nhật ${items.length} trending repos vào DB local.` })
    } catch (err: any) {
      const msg = err?.message || 'Không thể tải danh sách GitHub Trending'
      setError(msg)
      addToast({ type: 'error', title: 'Lỗi tải Trending', message: msg })
    } finally {
      setLoading(false)
    }
  }, [timeframe, submittedQuery, githubToken, addToast])

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    const clean = query.trim()
    setSubmittedQuery(clean)
    loadTrending(clean)
  }

  const handleCopyClone = async (cloneUrl: string) => {
    const cmd = `git clone ${cloneUrl}`
    try {
      await copyToClipboard(cmd)
      addToast({ type: 'success', title: 'Đã sao chép', message: `Đã copy: ${cmd}` })
    } catch {
      addToast({ type: 'error', message: 'Không thể truy cập clipboard' })
    }
  }

  return (
    <div className="flex-1 h-full flex flex-col p-6 overflow-hidden animate-fade-in select-none">
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[var(--border-subtle)]">
        <form onSubmit={handleSearchSubmit} className="flex items-center gap-2 flex-1 min-w-[240px] max-w-xl">
          <div className="relative flex-1">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              type="text"
              placeholder="Lọc theo chủ đề, ngôn ngữ (vd: react, rust, language:typescript)..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)] focus:border-amber-500 text-xs text-[var(--text-primary)] outline-none transition-colors"
            />
          </div>
          <button
            type="submit"
            className="px-3 py-1.5 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-400 hover:bg-amber-500/25 text-xs font-medium transition-colors"
          >
            Tìm
          </button>
        </form>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 bg-[var(--bg-card)] p-0.5 rounded-lg border border-[var(--border-subtle)] text-[11px]">
            {(['daily', 'weekly', 'monthly'] as const).map((tf) => (
              <button
                key={tf}
                onClick={() => setTimeframe(tf)}
                className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                  timeframe === tf
                    ? 'bg-amber-500/20 text-amber-400 font-semibold'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                {TIMEFRAME_LABELS[tf]}
              </button>
            ))}
          </div>

          {syncedAt && (
            <span className="text-[10px] font-mono text-[var(--text-muted)] hidden md:inline">
              DB: {formatSyncedAt(syncedAt)}
            </span>
          )}
          <button
            onClick={() => loadTrending()}
            disabled={loading}
            title="Cập nhật GitHub Trending vào DB local"
            className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white text-xs font-medium flex items-center gap-1.5 transition-colors"
          >
            <RotateCw size={13} className={loading ? 'animate-spin' : ''} />
            <span>Cập nhật</span>
          </button>
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto mt-4 pr-1">
        {loading ? (
          <div className="py-16 flex flex-col items-center justify-center gap-2 text-xs text-[var(--text-muted)]">
            <Loader2 size={24} className="animate-spin text-amber-400" />
            <span>Đang tải danh sách GitHub Trending...</span>
          </div>
        ) : error ? (
          <div className="py-16 flex flex-col items-center justify-center gap-3 text-center">
            <AlertCircle size={28} className="text-rose-400" />
            <div className="text-xs text-rose-400 max-w-md">{error}</div>
            <button
              onClick={() => loadTrending()}
              className="px-3 py-1.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)] hover:border-[var(--border-mid)] text-xs text-[var(--text-primary)]"
            >
              Thử lại
            </button>
          </div>
        ) : repos.length === 0 ? (
          <div className="py-16 flex flex-col items-center justify-center gap-3 text-xs text-[var(--text-muted)]">
            <Flame size={24} className="text-amber-400/50" />
            <span>
              {!syncedAt
                ? 'Chưa có dữ liệu Trending trong DB local.'
                : 'Không tìm thấy repository thịnh hành nào phù hợp.'}
            </span>
            {!syncedAt && (
              <button
                onClick={() => loadTrending()}
                className="px-3.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-medium"
              >
                Cập nhật từ GitHub
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pb-4">
            {repos.map((item) => (
              <div
                key={item.id}
                className="p-4 rounded-xl glass-card flex flex-col justify-between gap-3"
              >
                <div className="space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <a
                      href={item.html_url}
                      target="_blank"
                      rel="noreferrer"
                      className="text-xs font-semibold text-indigo-400 hover:underline flex items-center gap-1.5 min-w-0"
                    >
                      <span className="truncate">{item.full_name}</span>
                      <ExternalLink size={11} className="shrink-0" />
                    </a>
                    <div className="flex items-center gap-1 text-[11px] text-amber-400 font-mono shrink-0">
                      <Star size={11} />
                      <span>{item.stargazers_count.toLocaleString()}</span>
                    </div>
                  </div>
                  <p className="text-[11px] text-[var(--text-secondary)] line-clamp-2">
                    {item.description || 'Không có mô tả'}
                  </p>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-[var(--border-subtle)] text-[10px] text-[var(--text-muted)] font-mono">
                  <div className="flex items-center gap-3">
                    {item.language && (
                      <span className="flex items-center gap-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-indigo-400"></span>
                        <span>{item.language}</span>
                      </span>
                    )}
                    <span className="flex items-center gap-1">
                      <GitFork size={10} />
                      <span>{item.forks_count.toLocaleString()}</span>
                    </span>
                  </div>

                  <button
                    onClick={() => handleCopyClone(item.clone_url)}
                    title="Copy lệnh git clone"
                    className="p-1 rounded hover:bg-[var(--bg-elevated)] hover:text-indigo-400 transition-colors flex items-center gap-1"
                  >
                    <Copy size={11} />
                    <span>Clone</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
