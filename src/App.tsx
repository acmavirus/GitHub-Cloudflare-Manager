import React, { useEffect } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useAppStore } from './lib/useAppStore'
import { Header } from './components/common/Header'
import { Sidebar } from './components/common/Sidebar'
import { ToastContainer } from './components/common/ToastContainer'
import { ConfirmModal } from './components/common/ConfirmModal'

// Features
import { GitHubAuth } from './features/github/GitHubAuth'
import { GitHubManager } from './features/github/GitHubManager'
import { GitHubTrending } from './features/github/GitHubTrending'
import { GitHubCommits } from './features/github/GitHubCommits'
import { CloudflareDomains } from './features/cloudflare/CloudflareDomains'
import { CloudflareEdge } from './features/cloudflare/CloudflareEdge'
import { DomainLookup } from './features/domain-lookup/DomainLookup'
import { GoogleAnalyticsReport } from './features/analytics/GoogleAnalyticsReport'
import { SearchConsoleView } from './features/search-console/SearchConsoleView'
import { BingWebmasterView } from './features/bing/BingWebmasterView'
import { KeywordToolView } from './features/keyword-tool/KeywordToolView'
import { DailymotionView } from './features/dailymotion/DailymotionView'
import { YouTubeView } from './features/youtube/YouTubeView'
import { VimeoView } from './features/vimeo/VimeoView'
import { PeerTubeView } from './features/peertube/PeerTubeView'
import { BunnyStreamView } from './features/bunnystream/BunnyStreamView'
import { SettingsView } from './features/settings/SettingsView'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
})

export const AppContent: React.FC = () => {
  const { activeView, githubToken, isInitialized, initApp } = useAppStore()

  useEffect(() => {
    initApp()
  }, [])

  if (!isInitialized) {
    return (
      <div className="w-screen h-screen flex items-center justify-center bg-[var(--bg-void)] text-xs text-[var(--text-muted)] font-mono">
        <div className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-indigo-500 animate-ping"></span>
          <span>Khởi động GITCORE Tauri Engine...</span>
        </div>
      </div>
    )
  }

  const renderActiveView = () => {
    switch (activeView) {
      case 'github':
        return githubToken ? <GitHubManager /> : <GitHubAuth />
      case 'github-trending':
        return <GitHubTrending />
      case 'github-commits':
        return githubToken ? <GitHubCommits /> : <GitHubAuth />
      case 'cf-domains':
        return <CloudflareDomains />
      case 'cf-edge':
        return <CloudflareEdge />
      case 'domain-lookup':
        return <DomainLookup />
      case 'ga-report':
        return <GoogleAnalyticsReport />
      case 'gsc':
        return <SearchConsoleView />
      case 'bing':
        return <BingWebmasterView />
      case 'keyword-tool':
        return <KeywordToolView />
      case 'dailymotion':
        return <DailymotionView />
      case 'youtube':
        return <YouTubeView />
      case 'vimeo':
        return <VimeoView />
      case 'peertube':
        return <PeerTubeView />
      case 'bunnystream':
        return <BunnyStreamView />
      case 'settings':
        return <SettingsView />
      default:
        return <GitHubManager />
    }
  }

  return (
    <div className="w-screen h-screen flex bg-[var(--bg-void)] text-[var(--text-primary)] overflow-hidden">
      <Sidebar />
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <Header />
        <main className="flex-1 overflow-hidden relative flex flex-col">
          {renderActiveView()}
        </main>
      </div>

      <ToastContainer />
      <ConfirmModal />
    </div>
  )
}

export const App: React.FC = () => {
  return (
    <QueryClientProvider client={queryClient}>
      <AppContent />
    </QueryClientProvider>
  )
}

export default App
