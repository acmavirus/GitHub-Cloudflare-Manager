// Navigation views
export type ActiveView =
  | 'github'
  | 'github-trending'
  | 'github-commits'
  | 'cf-domains'
  | 'cf-edge'
  | 'domain-lookup'
  | 'ga-report'
  | 'gsc'
  | 'bing'
  | 'keyword-tool'
  | 'dailymotion'
  | 'youtube'
  | 'vimeo'
  | 'peertube'
  | 'bunnystream'
  | 'settings'

export type SettingsTab = 'general' | 'github' | 'cloudflare' | 'seo' | 'social'

// GitHub Types
export interface GitHubUser {
  login: string
  id: number
  avatar_url: string
  html_url: string
  name: string
  company: string | null
  blog: string
  location: string | null
  bio: string | null
  public_repos: number
  public_gists: number
  followers: number
  following: number
}

export interface GitHubRepo {
  id: number
  node_id?: string
  name: string
  full_name: string
  private: boolean
  owner: {
    login: string
    id: number
    avatar_url: string
    html_url: string
    type: string
  }
  html_url: string
  description: string | null
  fork: boolean
  url: string
  clone_url: string
  created_at: string
  updated_at: string
  pushed_at: string
  homepage: string | null
  size: number
  stargazers_count: number
  watchers_count: number
  language: string | null
  forks_count: number
  archived: boolean
  disabled: boolean
  open_issues_count: number
  default_branch: string
}

export interface RepoStats {
  branches: number
  commits: number
  loading?: boolean
}

export interface GitHubCommit {
  sha: string
  commit: {
    author: {
      name: string
      email?: string
      date: string
    }
    message: string
  }
  author?: {
    login: string
    avatar_url: string
    html_url: string
  } | null
  html_url: string
  repository?: {
    name: string
    full_name: string
  }
}

// Cloudflare Types
export interface CloudflareAccount {
  id: string
  name: string
  email: string
  apiKey: string
}

export interface CloudflareZone {
  id: string
  name: string
  status: string
  paused: boolean
  type: string
  development_mode: number
  name_servers: string[]
  account: {
    id: string
    name: string
  }
}

export interface CloudflareDnsRecord {
  id: string
  zone_id: string
  zone_name: string
  name: string
  type: 'A' | 'AAAA' | 'CNAME' | 'TXT' | 'MX' | 'NS' | 'SRV' | string
  content: string
  proxiable: boolean
  proxied: boolean
  ttl: number
  comment?: string
  tags?: string[]
}

export interface CloudflareZoneSetting {
  id: string
  value: string | number | boolean
  editable: boolean
  modified_on?: string
}

// DNS & RDAP Lookup Types
export interface DnsAnswer {
  name: string
  type: number
  typeName: string
  TTL: number
  data: string
}

export interface RdapDomainInfo {
  ldhName: string
  status: string[]
  registrar: string | null
  registeredAt: string | null
  expiresAt: string | null
  updatedAt: string | null
  nameservers: string[]
}

// Google OAuth & Search Console Types
export interface GoogleAuthConfig {
  accessToken: string
  clientId?: string
  clientSecret?: string
  refreshToken?: string
  expiresAt?: number // epoch ms
}

export interface GscSite {
  siteUrl: string
  permissionLevel: string
}

export interface GscSearchRow {
  keys: string[]
  clicks: number
  impressions: number
  ctr: number
  position: number
}

export interface GscSitemap {
  path: string
  lastSubmitted?: string
  isPending?: boolean
  isSitemapsIndex?: boolean
  warnings?: string
  errors?: string
}

// Bing Webmaster Types
export interface BingSite {
  Url: string
  IsVerified: boolean
}

export interface BingQueryStat {
  Query: string
  Clicks: number
  Impressions: number
  AvgClickPosition?: number
  AvgImpressionPosition?: number
}

export interface BingTrafficStat {
  Date: string
  Clicks: number
  Impressions: number
}

export interface BingCrawlStat {
  Date: string
  CrawledPages: number
  CrawlErrors: number
  InIndex: number
}

export interface BingQuota {
  DailyQuota: number
  MonthlyQuota: number
}

// Google Analytics Types
export interface GAProperty {
  id: string
  name: string
  propertyId: string
  measurementId: string
  active: boolean
}

// Dailymotion Social Studio Types
export type DailymotionAuthMode = 'client_credentials' | 'password'

export interface DailymotionAccount {
  id: string
  name: string
  apiKey: string
  apiSecret: string
  authMode: DailymotionAuthMode
  username?: string
  password?: string
  accessToken?: string
  refreshToken?: string
  expiresAt?: number
  apiFlavor?: 'v1' | 'v2'
  profileId?: string
  profileName?: string
}

export interface DailymotionProfile {
  id: string
  username: string
  displayName: string
  avatarUrl?: string
  followersTotal: number
  videosTotal: number
  viewsTotal: number
  url?: string
}

export interface DailymotionVideo {
  id: string
  title: string
  description?: string
  channel?: string
  tags?: string[]
  published: boolean
  private: boolean
  status?: string
  duration: number
  views_total: number
  likes_total: number
  thumbnail_url?: string
  url: string
  embed_url?: string
  created_time?: number
}

export interface DailymotionPlaylist {
  id: string
  name: string
  description?: string
  videos_total: number
  private: boolean
  thumbnail_url?: string
  url: string
}

// YouTube Studio Types
export interface YouTubeChannel {
  id: string
  title: string
  customUrl?: string
  thumbnailUrl?: string
  subscriberCount: number
  videoCount: number
  viewCount: number
  uploadsPlaylistId?: string
}

export interface YouTubeVideo {
  id: string
  title: string
  description?: string
  tags?: string[]
  categoryId?: string
  privacyStatus: 'public' | 'unlisted' | 'private'
  durationSec: number
  viewCount: number
  likeCount: number
  commentCount: number
  thumbnailUrl?: string
  publishedAt?: string
  url: string
  embedUrl: string
}

export interface YouTubePlaylist {
  id: string
  title: string
  description?: string
  privacyStatus: 'public' | 'unlisted' | 'private'
  itemCount: number
  thumbnailUrl?: string
  url: string
}

// Vimeo Studio Types
export interface VimeoAccount {
  id: string
  name: string
  accessToken: string
  userId?: string
  userName?: string
  accountType?: string
}

export interface VimeoVideo {
  id: string
  uri: string
  title: string
  description?: string
  privacyView: string
  status?: string
  duration: number
  plays: number
  likes: number
  thumbnailUrl?: string
  url: string
  embedUrl: string
  createdTime?: string
}

export interface VimeoAlbum {
  id: string
  uri: string
  name: string
  description?: string
  videosTotal: number
  privacyView?: string
  url: string
}

// PeerTube Studio Types
export interface PeerTubeAccount {
  id: string
  name: string
  instanceUrl: string
  username?: string
  password?: string
  accessToken: string
  refreshToken?: string
  expiresAt?: number
  channelId?: number
  channelName?: string
}

export interface PeerTubeVideo {
  id: number
  uuid: string
  title: string
  description?: string
  privacyId: number
  privacyLabel?: string
  duration: number
  views: number
  likes: number
  thumbnailUrl?: string
  url: string
  embedUrl: string
  publishedAt?: string
}

export interface PeerTubePlaylist {
  id: number
  uuid: string
  displayName: string
  description?: string
  videosLength: number
  privacyId: number
  thumbnailUrl?: string
  url: string
}

// Bunny Stream Types
export interface BunnyAccount {
  id: string
  name: string
  libraryId: string
  apiKey: string
  cdnHostname?: string
}

export interface BunnyVideo {
  guid: string
  title: string
  collectionId?: string
  status: number
  lengthSec: number
  views: number
  storageSize: number
  encodeProgress: number
  thumbnailFileName?: string
  dateUploaded?: string
  embedUrl: string
  hlsUrl?: string
}

export interface BunnyCollection {
  guid: string
  name: string
  videoCount: number
  totalSize: number
}

// Keyword Tool (Google Suggest Research) Types
export type KeywordSourceChannel = 'google' | 'images' | 'news' | 'shopping' | 'youtube'
export type KeywordCategory = 'suggestions' | 'questions' | 'prepositions' | 'comparisons'
export type KeywordIntent = 'informational' | 'commercial' | 'transactional' | 'navigational' | 'general'

export interface KeywordSuggestionItem {
  keyword: string
  category: KeywordCategory
  modifier: string
  relevance: number
  rank: number
  hits: number
  wordCount: number
  charCount: number
  intent: KeywordIntent
  gscClicks?: number
  gscImpressions?: number
  gscPosition?: number
}

export interface KeywordResearchBatch {
  id: string
  seed: string
  channel: KeywordSourceChannel
  gl: string
  hl: string
  depth: 'standard' | 'deep'
  items: KeywordSuggestionItem[]
  syncedAt: string
}

// Toast Notification
export interface Toast {
  id: string
  title?: string
  message: string
  type: 'success' | 'error' | 'info' | 'warning'
}
