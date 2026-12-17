import React from 'react'
import { Sun, Moon, LogOut, ShieldCheck } from 'lucide-react'
import { GitHubIcon } from './Icons'
import { useAppStore } from '../../lib/useAppStore'

export const Header: React.FC = () => {
  const { theme, toggleTheme, githubUser, setGithubToken, activeView } = useAppStore()

  const getViewTitle = () => {
    switch (activeView) {
      case 'github':
        return { title: 'GitHub Repository', desc: 'Quản lý danh sách repositories cá nhân và tổ chức' }
      case 'github-trending':
        return { title: 'GitHub Trending', desc: 'Khám phá repositories nổi bật theo ngày, tuần, tháng' }
      case 'github-commits':
        return { title: 'GitHub Commits', desc: 'Theo dõi lịch sử commit gần đây trên các repositories' }
      case 'cf-domains':
        return { title: 'Cloudflare Domains & DNS', desc: 'Quản lý zones, DNS records và Bulk IP replacement' }
      case 'cf-edge':
        return { title: 'Cache & SSL / Edge', desc: 'Purge Cache hàng loạt, cấu hình SSL/TLS, HTTPS và chế độ bảo vệ Edge' }
      case 'domain-lookup':
        return { title: 'DNS & WHOIS Lookup', desc: 'Tra cứu DNS thực tế (DoH), kiểm tra hạn tên miền (RDAP) và Email SPF/DMARC' }
      case 'ga-report':
        return { title: 'Google Analytics 4', desc: 'Báo cáo Active Users, Sessions, Page Views & Channels từ GA4 Data API' }
      case 'gsc':
        return { title: 'Google Search Console', desc: 'Theo dõi Clicks, Impressions, CTR, kiểm tra Index URL & Sitemaps' }
      case 'bing':
        return { title: 'Bing Webmaster Tools', desc: 'Thống kê từ khóa, traffic, crawl stats và submit URL trực tiếp lên Bing' }
      case 'keyword-tool':
        return { title: 'Keyword Tool', desc: 'Nghiên cứu từ khóa mở rộng A-Z, Câu hỏi & So sánh trực tiếp từ Google Suggest' }
      case 'dailymotion':
        return { title: 'Dailymotion Studio', desc: 'Quản lý video, upload, playlist và khám phá kênh qua Dailymotion API' }
      case 'youtube':
        return { title: 'YouTube Studio', desc: 'Quản lý kênh, upload video, playlists và tìm kiếm YouTube Data API v3' }
      case 'vimeo':
        return { title: 'Vimeo Studio', desc: 'Quản lý video, upload TUS/URL và Showcases qua Vimeo API' }
      case 'peertube':
        return { title: 'PeerTube Studio', desc: 'Quản lý video, import URL và playlists trên các server PeerTube' }
      case 'bunnystream':
        return { title: 'Bunny Stream', desc: 'Quản lý thư viện video CDN, upload/fetch HLS và Collections qua Bunny API' }
      case 'settings':
        return { title: 'System Settings', desc: 'Cấu hình tập trung: Giao diện, GitHub, Cloudflare, SEO & Social Studio' }
      default:
        return { title: 'GITCORE Hub', desc: 'DevOps & Site Operations Dashboard' }
    }
  }

  const { title, desc } = getViewTitle()

  return (
    <header className="h-16 px-6 bg-[var(--bg-base)] border-b border-[var(--border-subtle)] flex items-center justify-between shrink-0 select-none">
      <div>
        <h1 className="text-sm font-semibold text-[var(--text-primary)] tracking-tight">
          {title}
        </h1>
        <p className="text-[11px] text-[var(--text-muted)]">
          {desc}
        </p>
      </div>

      <div className="flex items-center gap-3">
        {/* GitHub User Profile if connected */}
        {githubUser ? (
          <div className="flex items-center gap-2.5 px-3 py-1.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)]">
            <img
              src={githubUser.avatar_url}
              alt={githubUser.login}
              className="w-6 h-6 rounded-full border border-indigo-500/30"
            />
            <span className="text-xs font-medium text-[var(--text-primary)]">
              {githubUser.login}
            </span>
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-indigo-500/10 text-indigo-400 font-mono">
              {githubUser.public_repos} repos
            </span>
            <button
              onClick={() => setGithubToken(null)}
              title="Đăng xuất GitHub"
              className="p-1 rounded hover:bg-rose-500/15 hover:text-rose-400 text-[var(--text-muted)] transition-colors ml-1"
            >
              <LogOut size={13} />
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[var(--bg-card)] border border-[var(--border-subtle)] text-[11px] text-[var(--text-muted)] font-mono">
            <GitHubIcon size={13} />
            <span>Chưa đăng nhập</span>
          </div>
        )}

        {/* Security Badge */}
        <div className="flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-[11px] font-mono">
          <ShieldCheck size={13} />
          <span>Native IPC</span>
        </div>

        {/* Theme Toggle */}
        <button
          onClick={toggleTheme}
          title={theme === 'dark' ? 'Chuyển sang Giao diện sáng' : 'Chuyển sang Giao diện tối'}
          className="w-8 h-8 rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-mid)] transition-colors"
        >
          {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
        </button>
      </div>
    </header>
  )
}
