import React from 'react'
import {
  FolderGit2,
  Flame,
  GitCommitHorizontal,
  Globe2,
  Shield,
  Radar,
  BarChart3,
  Search,
  Compass,
  Sparkles,
  Video,
  Film,
  Tv,
  Clapperboard,
  Settings,
} from 'lucide-react'
import { YouTubeIcon } from './Icons'
import { useAppStore } from '../../lib/useAppStore'
import { ActiveView } from '../../types'

interface NavItem {
  id: ActiveView
  label: string
  icon: React.ElementType
  badge?: number | string
}

interface NavGroup {
  title: string
  items: NavItem[]
}

export const Sidebar: React.FC = () => {
  const { activeView, setActiveView } = useAppStore()

  const navGroups: NavGroup[] = [
    {
      title: 'GitHub',
      items: [
        {
          id: 'github',
          label: 'Repository',
          icon: FolderGit2,
        },
        {
          id: 'github-trending',
          label: 'Trending',
          icon: Flame,
        },
        {
          id: 'github-commits',
          label: 'Commit',
          icon: GitCommitHorizontal,
        },
      ],
    },
    {
      title: 'Domain Manager',
      items: [
        {
          id: 'cf-domains',
          label: 'Cloudflare Domains',
          icon: Globe2,
        },
        {
          id: 'cf-edge',
          label: 'Cache & SSL / Edge',
          icon: Shield,
        },
        {
          id: 'domain-lookup',
          label: 'DNS & WHOIS Lookup',
          icon: Radar,
        },
      ],
    },
    {
      title: 'SEO Audit',
      items: [
        {
          id: 'ga-report',
          label: 'Google Analytics 4',
          icon: BarChart3,
        },
        {
          id: 'gsc',
          label: 'Search Console',
          icon: Search,
        },
        {
          id: 'bing',
          label: 'Bing Webmaster',
          icon: Compass,
        },
        {
          id: 'keyword-tool',
          label: 'Keyword Tool',
          icon: Sparkles,
        },
      ],
    },
    {
      title: 'Social Studio',
      items: [
        {
          id: 'dailymotion',
          label: 'Dailymotion',
          icon: Video,
        },
        {
          id: 'youtube',
          label: 'YouTube',
          icon: YouTubeIcon,
        },
        {
          id: 'vimeo',
          label: 'Vimeo',
          icon: Film,
        },
        {
          id: 'peertube',
          label: 'PeerTube',
          icon: Tv,
        },
        {
          id: 'bunnystream',
          label: 'Bunny Stream',
          icon: Clapperboard,
        },
      ],
    },
    {
      title: 'System',
      items: [
        {
          id: 'settings',
          label: 'Settings',
          icon: Settings,
        },
      ],
    },
  ]

  return (
    <aside className="w-64 h-full bg-[var(--bg-base)] border-r border-[var(--border-subtle)] flex flex-col shrink-0 select-none">
      {/* Brand Header */}
      <div className="h-16 flex items-center gap-3 px-5 border-b border-[var(--border-subtle)]">
        <div className="w-8 h-8 rounded-lg bg-indigo-600/20 border border-indigo-500/30 flex items-center justify-center text-indigo-400 font-bold text-sm tracking-wider shadow-[0_0_15px_rgba(99,102,241,0.2)]">
          GC
        </div>
        <div>
          <div className="font-semibold text-sm tracking-tight text-[var(--text-primary)]">
            GITCORE
          </div>
          <div className="text-[11px] text-[var(--text-muted)] font-mono">
            v2.0 • Desktop Hub
          </div>
        </div>
      </div>

      {/* Navigation List */}
      <nav className="flex-1 p-3 space-y-4 overflow-y-auto">
        {navGroups.map((group) => (
          <div key={group.title} className="space-y-1">
            <div className="text-[10px] font-semibold tracking-wider text-[var(--text-muted)] uppercase px-3 py-1.5">
              {group.title}
            </div>

            {group.items.map((item) => {
              const Icon = item.icon
              const isActive = activeView === item.id

              return (
                <button
                  key={item.id}
                  onClick={() => setActiveView(item.id)}
                  className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-xs font-medium transition-all ${
                    isActive
                      ? 'bg-indigo-600/15 text-indigo-400 border border-indigo-500/30 shadow-[0_0_12px_rgba(99,102,241,0.15)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] border border-transparent'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Icon size={16} className={`shrink-0 ${isActive ? 'text-indigo-400' : 'text-[var(--text-muted)]'}`} />
                    <span className="truncate">{item.label}</span>
                  </div>

                  {item.badge !== undefined && (
                    <span className="px-1.5 py-0.5 text-[10px] rounded-full bg-[var(--bg-elevated)] text-[var(--text-muted)] font-mono border border-[var(--border-subtle)] shrink-0">
                      {item.badge}
                    </span>
                  )}
                </button>
              )
            })}
          </div>
        ))}
      </nav>

      {/* Footer Info */}
      <div className="p-3 border-t border-[var(--border-subtle)] text-[11px] text-[var(--text-muted)] font-mono flex items-center justify-between">
        <span>Tauri Native Engine</span>
        <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
      </div>
    </aside>
  )
}
