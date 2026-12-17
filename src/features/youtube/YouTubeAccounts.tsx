import React, { useState } from 'react'
import { KeyRound, ExternalLink, Loader2, CheckCircle2 } from 'lucide-react'
import { YouTubeIcon } from '../../components/common/Icons'
import { useAppStore } from '../../lib/useAppStore'
import { loginWithGoogleOAuth, GOOGLE_OAUTH_SCOPES } from '../google-auth/oauth'

interface YouTubeAccountsProps {
  embedded?: boolean
}

export const YouTubeAccounts: React.FC<YouTubeAccountsProps> = ({ embedded = false }) => {
  const { googleAuth, setGoogleAuth, youtubeApiKey, setYoutubeApiKey, addToast, openSettings } =
    useAppStore()
  const [apiKeyInput, setApiKeyInput] = useState(youtubeApiKey || '')
  const [reauthing, setReauthing] = useState(false)

  const handleAuthorizeYouTube = async () => {
    if (!googleAuth?.clientId) {
      addToast({
        type: 'warning',
        title: 'Chưa có Google OAuth Client',
        message: 'Hãy cấu hình Client ID ở tab SEO & GA4 hoặc nhập bên dưới.',
      })
      openSettings('seo')
      return
    }
    setReauthing(true)
    try {
      const result = await loginWithGoogleOAuth({
        clientId: googleAuth.clientId,
        clientSecret: googleAuth.clientSecret,
      })
      setGoogleAuth(result)
      addToast({
        type: 'success',
        title: 'Đã cấp quyền YouTube Studio',
        message: 'Google OAuth Token mới đã bao gồm quyền YouTube Data API v3, GA4 và Search Console.',
      })
    } catch (err: any) {
      addToast({ type: 'error', title: 'Lỗi cấp quyền Google OAuth', message: err?.message || 'Thất bại' })
    } finally {
      setReauthing(false)
    }
  }

  const handleSaveApiKey = (e: React.FormEvent) => {
    e.preventDefault()
    setYoutubeApiKey(apiKeyInput.trim() || null)
    addToast({
      type: 'success',
      message: apiKeyInput.trim() ? 'Đã lưu YouTube Data API Key' : 'Đã gỡ YouTube API Key',
    })
  }

  return (
    <div className={embedded ? 'space-y-5 animate-fade-in select-none' : 'p-6 space-y-5'}>
      <div className="p-4 rounded-xl glass-card border-l-4 border-red-500 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <h2 className="text-sm font-semibold text-[var(--text-primary)] flex items-center gap-2">
            <YouTubeIcon size={16} className="text-red-400" />
            <span>YouTube Data API v3 (OAuth 2.0 + API Key)</span>
          </h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Tái sử dụng kết nối Google OAuth 2.0 cổng 9000 sẵn có của app (bật YouTube Data API v3 trong Google Cloud Console).
          </p>
        </div>
        <div className="px-3 py-1.5 rounded-lg bg-red-500/10 border border-red-500/20 text-red-400 text-xs font-mono">
          {googleAuth?.accessToken ? 'Google OAuth Ready' : 'Chưa kết nối Google'}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="p-5 rounded-2xl glass-card space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-2">
              <CheckCircle2 size={15} className="text-emerald-400" />
              <span>Quyền YouTube qua Google OAuth 2.0</span>
            </h3>
          </div>
          <p className="text-[11px] text-[var(--text-muted)]">
            Nếu bạn đã đăng nhập Google trước đây cho GA4/GSC, hãy bấm nút bên dưới để cấp thêm scope YouTube mà vẫn giữ nguyên quyền GA4 & Search Console.
          </p>
          <div className="p-2.5 rounded-lg bg-[var(--bg-base)] border border-[var(--border-subtle)] text-[10px] font-mono text-[var(--text-secondary)] space-y-1">
            {GOOGLE_OAUTH_SCOPES.map((s) => (
              <div key={s} className="truncate">
                • {s}
              </div>
            ))}
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleAuthorizeYouTube}
              disabled={reauthing}
              className="flex-1 py-2 rounded-lg bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white text-xs font-medium flex items-center justify-center gap-2"
            >
              {reauthing ? <Loader2 size={14} className="animate-spin" /> : <ExternalLink size={14} />}
              <span>{googleAuth?.accessToken ? 'Cấp lại quyền YouTube (OAuth 2.0)' : 'Cấu hình Google OAuth'}</span>
            </button>
          </div>
        </div>

        <form onSubmit={handleSaveApiKey} className="p-5 rounded-2xl glass-card space-y-3 h-fit">
          <h3 className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-2">
            <KeyRound size={15} className="text-amber-400" />
            <span>YouTube Data API Key (Tùy chọn cho tìm kiếm public)</span>
          </h3>
          <p className="text-[11px] text-[var(--text-muted)]">
            Hữu ích để tìm kiếm video công khai trên YouTube mà không tiêu tốn OAuth token hoặc khi chưa đăng nhập OAuth.
          </p>
          <input
            type="password"
            value={apiKeyInput}
            onChange={(e) => setApiKeyInput(e.target.value)}
            placeholder="AIzaSy..."
            className="w-full px-3 py-2 rounded-lg bg-[var(--bg-base)] border border-[var(--border-subtle)] focus:border-red-500 text-xs font-mono text-[var(--text-primary)] outline-none"
          />
          <button
            type="submit"
            className="w-full py-2 rounded-lg bg-[var(--bg-elevated)] hover:bg-[var(--bg-card)] border border-[var(--border-mid)] text-xs font-medium text-[var(--text-primary)]"
          >
            Lưu YouTube API Key
          </button>
        </form>
      </div>
    </div>
  )
}
