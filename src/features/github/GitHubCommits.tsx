import React, { useState, useEffect, useMemo, useCallback } from 'react'
import {
  Search,
  RotateCw,
  GitCommitHorizontal,
  GitFork,
  User,
  Clock,
  ExternalLink,
  Copy,
  Loader2,
  AlertCircle,
} from 'lucide-react'
import { githubApi } from './api'
import { GitHubCommit, GitHubRepo } from '../../types'
import { useAppStore } from '../../lib/useAppStore'
import { copyToClipboard, formatDate } from '../../lib/utils'
import { localDb, formatSyncedAt } from '../../lib/db'

export const GitHubCommits: React.FC = () => {
  const { githubToken, addToast } = useAppStore()

  const [repos, setRepos] = useState<GitHubRepo[]>([])
  const [selectedRepo, setSelectedRepo] = useState<string>('all')
  const [commits, setCommits] = useState<GitHubCommit[]>([])
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(false)
  const [syncedAt, setSyncedAt] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const readFromDb = useCallback(async (repoFilter: string) => {
    const [cachedRepos, cachedCommits] = await Promise.all([
      localDb.getCache<GitHubRepo[]>('github', 'repos'),
      localDb.getCache<GitHubCommit[]>('github', `commits:${repoFilter}`),
    ])
    if (cachedRepos) setRepos(cachedRepos.data)
    if (cachedCommits) {
      setCommits(cachedCommits.data)
      setSyncedAt(cachedCommits.syncedAt)
    } else {
      setCommits([])
      setSyncedAt(null)
    }
  }, [])

  const loadReposAndCommits = useCallback(
    async (repoFilter: string, refreshRepos = false) => {
      if (!githubToken) return
      setLoading(true)
      setError(null)
      try {
        let currentRepos = refreshRepos ? [] : repos
        if (currentRepos.length === 0) {
          currentRepos = await githubApi.getRepos(githubToken)
          setRepos(currentRepos)
          await localDb.setCache('github', 'repos', currentRepos)
        }

        let data: GitHubCommit[]
        if (repoFilter === 'all') {
          data = await githubApi.getGlobalCommits(githubToken, currentRepos)
        } else {
          const [owner, name] = repoFilter.split('/')
          data = await githubApi.getRepoCommits(githubToken, owner, name, 30)
        }
        setCommits(data)
        const ts = await localDb.setCache('github', `commits:${repoFilter}`, data)
        setSyncedAt(ts)
        addToast({ type: 'success', message: `Đã cập nhật ${data.length} commits vào DB local.` })
      } catch (err: any) {
        const msg = err?.message || 'Không thể tải lịch sử commit'
        setError(msg)
        addToast({ type: 'error', title: 'Lỗi tải commits', message: msg })
      } finally {
        setLoading(false)
      }
    },
    [githubToken, repos, addToast]
  )

  useEffect(() => {
    setSelectedRepo('all')
    readFromDb('all')
  }, [githubToken, readFromDb])

  const handleRepoChange = (repoFilter: string) => {
    setSelectedRepo(repoFilter)
    readFromDb(repoFilter)
  }

  const filteredCommits = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return commits
    return commits.filter((c) => {
      const msg = c.commit.message.toLowerCase()
      const sha = c.sha.toLowerCase()
      const author = c.commit.author.name.toLowerCase()
      const repoName = c.repository?.full_name.toLowerCase() || ''
      return msg.includes(q) || sha.includes(q) || author.includes(q) || repoName.includes(q)
    })
  }, [commits, search])

  const handleCopySha = async (sha: string) => {
    try {
      await copyToClipboard(sha)
      addToast({ type: 'success', title: 'Đã sao chép', message: `SHA: ${sha.slice(0, 7)}` })
    } catch {
      addToast({ type: 'error', message: 'Không thể truy cập clipboard' })
    }
  }

  return (
    <div className="flex-1 h-full flex flex-col p-6 overflow-hidden animate-fade-in select-none">
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[var(--border-subtle)]">
        <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[260px]">
          <div className="relative flex-1 min-w-[200px] max-w-md">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              type="text"
              placeholder="Tìm commit theo message, SHA, tác giả, repo..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)] focus:border-indigo-500 text-xs text-[var(--text-primary)] outline-none transition-colors"
            />
          </div>

          <select
            value={selectedRepo}
            onChange={(e) => handleRepoChange(e.target.value)}
            aria-label="Chọn repository"
            className="px-3 py-1.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)] focus:border-indigo-500 text-xs text-[var(--text-primary)] outline-none max-w-[240px]"
          >
            <option value="all">10 repositories cập nhật gần nhất</option>
            {repos.map((r) => (
              <option key={r.id} value={r.full_name}>
                {r.full_name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2.5">
          {syncedAt && (
            <span className="text-[10px] font-mono text-[var(--text-muted)] hidden md:inline">
              DB: {formatSyncedAt(syncedAt)}
            </span>
          )}
          <button
            onClick={() => loadReposAndCommits(selectedRepo, true)}
            disabled={loading}
            title="Cập nhật danh sách commit vào DB local"
            className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-medium flex items-center gap-1.5 transition-colors"
          >
            <RotateCw size={13} className={loading ? 'animate-spin' : ''} />
            <span>Cập nhật</span>
          </button>
        </div>
      </div>

      {/* Commit List */}
      <div className="flex-1 overflow-y-auto mt-4 space-y-2 pr-1">
        {loading ? (
          <div className="py-16 flex flex-col items-center justify-center gap-2 text-xs text-[var(--text-muted)]">
            <Loader2 size={24} className="animate-spin text-indigo-400" />
            <span>Đang tải lịch sử commit từ GitHub...</span>
          </div>
        ) : error ? (
          <div className="py-16 flex flex-col items-center justify-center gap-3 text-center">
            <AlertCircle size={28} className="text-rose-400" />
            <div className="text-xs text-rose-400 max-w-md">{error}</div>
            <button
              onClick={() => loadReposAndCommits(selectedRepo, true)}
              className="px-3 py-1.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)] hover:border-[var(--border-mid)] text-xs text-[var(--text-primary)]"
            >
              Thử lại
            </button>
          </div>
        ) : filteredCommits.length === 0 ? (
          <div className="py-16 flex flex-col items-center justify-center gap-3 text-xs text-[var(--text-muted)]">
            <GitCommitHorizontal size={24} className="text-[var(--text-muted)]" />
            <span>
              {!syncedAt
                ? 'Chưa có lịch sử commit trong DB local.'
                : 'Không tìm thấy commit nào phù hợp.'}
            </span>
            {!syncedAt && (
              <button
                onClick={() => loadReposAndCommits(selectedRepo, true)}
                className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium"
              >
                Cập nhật từ GitHub
              </button>
            )}
          </div>
        ) : (
          filteredCommits.map((commit) => {
            const firstLine = commit.commit.message.split('\n')[0]
            const shortSha = commit.sha.slice(0, 7)

            return (
              <div
                key={`${commit.repository?.full_name || 'repo'}-${commit.sha}`}
                className="flex items-center justify-between gap-4 p-3.5 rounded-xl glass-card"
              >
                <div className="flex items-center gap-3.5 min-w-0 flex-1">
                  <div className="w-8 h-8 rounded-lg bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center text-indigo-400 shrink-0">
                    <GitCommitHorizontal size={15} />
                  </div>

                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-2 min-w-0">
                      <button
                        onClick={() => handleCopySha(commit.sha)}
                        title="Copy full SHA"
                        className="px-1.5 py-0.5 rounded bg-[var(--bg-elevated)] border border-[var(--border-subtle)] hover:border-indigo-500/40 text-[10px] font-mono text-indigo-400 shrink-0 flex items-center gap-1 transition-colors"
                      >
                        <span>{shortSha}</span>
                        <Copy size={9} />
                      </button>
                      <span
                        title={commit.commit.message}
                        className="text-xs font-semibold text-[var(--text-primary)] truncate"
                      >
                        {firstLine}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[10px] text-[var(--text-muted)] font-mono">
                      {commit.repository && (
                        <span className="flex items-center gap-1 text-[var(--text-secondary)]">
                          <GitFork size={10} />
                          <span>{commit.repository.full_name}</span>
                        </span>
                      )}
                      <span className="flex items-center gap-1">
                        <User size={10} />
                        <span>{commit.commit.author.name}</span>
                      </span>
                      <span className="flex items-center gap-1">
                        <Clock size={10} />
                        <span>{formatDate(commit.commit.author.date)}</span>
                      </span>
                    </div>
                  </div>
                </div>

                <a
                  href={commit.html_url}
                  target="_blank"
                  rel="noreferrer"
                  title="Xem commit trên GitHub"
                  className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:text-indigo-400 transition-colors shrink-0"
                >
                  <ExternalLink size={14} />
                </a>
              </div>
            )
          })
        )}
      </div>
    </div>
  )
}
