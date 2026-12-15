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
  | 'settings'

export type SettingsTab = 'general' | 'github' | 'cloudflare' | 'seo'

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

// Toast Notification
export interface Toast {
  id: string
  title?: string
  message: string
  type: 'success' | 'error' | 'info' | 'warning'
}
