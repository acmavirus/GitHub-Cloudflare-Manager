import { http } from '../../lib/http'
import {
  KeywordCategory,
  KeywordIntent,
  KeywordSourceChannel,
  KeywordSuggestionItem,
} from '../../types'

export const KEYWORD_CHANNELS: Array<{
  id: KeywordSourceChannel
  label: string
  ds: string
  desc: string
}> = [
  { id: 'google', label: 'Google', ds: '', desc: 'Google Web Autocomplete' },
  { id: 'images', label: 'Images', ds: 'i', desc: 'Google Hình ảnh' },
  { id: 'news', label: 'News', ds: 'n', desc: 'Google Tin tức' },
  { id: 'shopping', label: 'Shopping', ds: 'sh', desc: 'Google Mua sắm' },
  { id: 'youtube', label: 'YouTube', ds: 'yt', desc: 'YouTube Autocomplete' },
]

export const KEYWORD_MARKETS = [
  { gl: 'vn', label: 'Việt Nam (google.com.vn)', flag: 'VN' },
  { gl: 'us', label: 'United States (google.com)', flag: 'US' },
  { gl: 'gb', label: 'United Kingdom (google.co.uk)', flag: 'UK' },
  { gl: 'sg', label: 'Singapore (google.com.sg)', flag: 'SG' },
  { gl: 'au', label: 'Australia (google.com.au)', flag: 'AU' },
  { gl: 'ca', label: 'Canada (google.ca)', flag: 'CA' },
  { gl: 'jp', label: 'Japan (google.co.jp)', flag: 'JP' },
  { gl: 'kr', label: 'South Korea (google.co.kr)', flag: 'KR' },
  { gl: 'tw', label: 'Taiwan (google.com.tw)', flag: 'TW' },
  { gl: 'th', label: 'Thailand (google.co.th)', flag: 'TH' },
  { gl: 'id', label: 'Indonesia (google.co.id)', flag: 'ID' },
  { gl: 'de', label: 'Germany (google.de)', flag: 'DE' },
  { gl: 'fr', label: 'France (google.fr)', flag: 'FR' },
] as const

export const KEYWORD_LANGUAGES = [
  { hl: 'vi', label: 'Tiếng Việt (vi)' },
  { hl: 'en', label: 'English (en)' },
  { hl: 'ja', label: '日本語 (ja)' },
  { hl: 'ko', label: '한국어 (ko)' },
  { hl: 'zh-TW', label: '繁體中文 (zh-TW)' },
  { hl: 'zh-CN', label: '简体中文 (zh-CN)' },
  { hl: 'th', label: 'ไทย (th)' },
  { hl: 'id', label: 'Bahasa Indonesia (id)' },
  { hl: 'de', label: 'Deutsch (de)' },
  { hl: 'fr', label: 'Français (fr)' },
] as const

interface ProbeSpec {
  query: string
  category: KeywordCategory
  modifier: string
}

const ASCII_LETTERS = 'abcdefghijklmnopqrstuvwxyz'.split('')
const DIGITS = '0123456789'.split('')

const VI_QUESTIONS = [
  'là gì',
  'như thế nào',
  'tại sao',
  'vì sao',
  'cách',
  'làm sao',
  'ở đâu',
  'khi nào',
  'bao nhiêu',
  'có nên',
  'nào tốt',
  'ai',
]

const EN_QUESTIONS = [
  'how',
  'how to',
  'what',
  'what is',
  'why',
  'where',
  'when',
  'which',
  'who',
  'can',
  'is',
  'are',
]

const VI_PREPOSITIONS = [
  'cho',
  'với',
  'không',
  'tại',
  'từ',
  'trên',
  'gần',
  'bằng',
  'về',
  'của',
  'giá',
  'miễn phí',
  'online',
  'uy tín',
]

const EN_PREPOSITIONS = [
  'for',
  'with',
  'without',
  'near',
  'to',
  'from',
  'in',
  'on',
  'under',
  'best',
  'free',
  'online',
]

const COMPARISONS_VI = ['vs', 'hay', 'và', 'so với', 'giống', 'thay thế']
const COMPARISONS_EN = ['vs', 'or', 'and', 'versus', 'alternative', 'like']

export function buildKeywordProbes(
  seedRaw: string,
  hl: string,
  depth: 'standard' | 'deep'
): ProbeSpec[] {
  const seed = seedRaw.trim()
  const probes: ProbeSpec[] = []
  const seenQueries = new Set<string>()

  const pushProbe = (query: string, category: KeywordCategory, modifier: string) => {
    const clean = query.replace(/\s+/g, ' ').trim()
    if (!clean || seenQueries.has(clean.toLowerCase())) return
    seenQueries.add(clean.toLowerCase())
    probes.push({ query: clean, category, modifier })
  }

  // 1. Seed direct & space-padded wildcards
  pushProbe(seed, 'suggestions', 'Seed')
  pushProbe(` ${seed}`, 'suggestions', 'Prefix Space')
  pushProbe(`${seed} `, 'suggestions', 'Suffix Space')

  // 2. Suffix A-Z & 0-9 (Core KeywordTool.io expansion)
  for (const ch of ASCII_LETTERS) {
    pushProbe(`${seed} ${ch}`, 'suggestions', `A-Z (${ch.toUpperCase()})`)
  }
  for (const d of DIGITS) {
    pushProbe(`${seed} ${d}`, 'suggestions', `0-9 (${d})`)
  }

  // 3. Questions
  const qWords = hl === 'vi' ? VI_QUESTIONS : EN_QUESTIONS
  for (const q of qWords) {
    if (hl === 'vi') {
      pushProbe(`${q} ${seed}`, 'questions', q)
      pushProbe(`${seed} ${q}`, 'questions', q)
    } else {
      pushProbe(`${q} ${seed}`, 'questions', q)
    }
  }

  // 4. Prepositions
  const prepWords = hl === 'vi' ? VI_PREPOSITIONS : EN_PREPOSITIONS
  for (const p of prepWords) {
    pushProbe(`${seed} ${p}`, 'prepositions', p)
  }

  // 5. Comparisons
  const cmpWords = hl === 'vi' ? COMPARISONS_VI : COMPARISONS_EN
  for (const c of cmpWords) {
    pushProbe(`${seed} ${c}`, 'comparisons', c)
  }

  // 6. Deep mode: Prefix A-Z + Vietnamese diacritics + pre-seed wildcards
  if (depth === 'deep') {
    for (const ch of ASCII_LETTERS) {
      pushProbe(`${ch} ${seed}`, 'suggestions', `Prefix (${ch.toUpperCase()})`)
    }
    if (hl === 'vi') {
      for (const dia of ['ă', 'â', 'đ', 'ê', 'ô', 'ơ', 'ư']) {
        pushProbe(`${seed} ${dia}`, 'suggestions', `VN (${dia})`)
      }
      for (const prep of ['cho', 'tải', 'hướng dẫn']) {
        pushProbe(`${prep} ${seed}`, 'prepositions', prep)
      }
    }
  }

  return probes
}

export function classifyKeywordIntent(keyword: string): KeywordIntent {
  const kw = keyword.toLowerCase()
  if (
    /\b(mua|báo giá|giá|bảng giá|khuyến mãi|giảm giá|voucher|mã giảm|tải|download|đăng ký|thuê|đặt mua|order|buy|price|pricing|cheap|discount|coupon|shop)\b/i.test(
      kw
    )
  ) {
    return 'transactional'
  }
  if (
    /\b(tốt nhất|review|đánh giá|so sánh|vs|top|nên|chính hãng|uy tín|chất lượng|hay nhất|best|compare|comparison|alternative|alternatives)\b/i.test(
      kw
    )
  ) {
    return 'commercial'
  }
  if (
    /\b(là gì|cách|hướng dẫn|tại sao|vì sao|như thế nào|làm sao|ở đâu|khi nào|ai|nghĩa là gì|what|how|why|where|when|guide|tutorial|tips|example)\b/i.test(
      kw
    )
  ) {
    return 'informational'
  }
  if (/\b(đăng nhập|login|sign in|trang chủ|official|chính thức|app|apk|\.com|\.vn)\b/i.test(kw)) {
    return 'navigational'
  }
  return 'general'
}

interface RawSuggestResult {
  keyword: string
  relevance: number
  rank: number
}

async function fetchSingleSuggest(
  query: string,
  ds: string,
  hl: string,
  gl: string
): Promise<RawSuggestResult[]> {
  const params = new URLSearchParams({
    client: 'chrome',
    hl,
    gl,
    q: query,
  })
  if (ds) params.set('ds', ds)

  const url = `https://suggestqueries.google.com/complete/search?${params.toString()}`
  const res = await http.get(url, {
    Accept: 'application/json',
  })
  if (!res.ok) return []

  const payload = await res.json().catch(() => null)
  if (!Array.isArray(payload) || !Array.isArray(payload[1])) return []

  const suggestions: unknown[] = payload[1]
  const meta = payload[4] && typeof payload[4] === 'object' ? (payload[4] as Record<string, any>) : null
  const relevances: number[] = Array.isArray(meta?.['google:suggestrelevance'])
    ? meta['google:suggestrelevance']
    : []

  const out: RawSuggestResult[] = []
  for (let i = 0; i < suggestions.length; i++) {
    const raw = suggestions[i]
    if (typeof raw !== 'string') continue
    const clean = raw.replace(/\s+/g, ' ').trim()
    if (!clean) continue
    const rel = Number.isFinite(Number(relevances[i])) ? Number(relevances[i]) : Math.max(500, 620 - i * 10)
    out.push({
      keyword: clean,
      relevance: rel,
      rank: i + 1,
    })
  }
  return out
}

export interface GscLookupEntry {
  clicks: number
  impressions: number
  position: number
}

export async function runGoogleKeywordResearch(params: {
  seed: string
  channel: KeywordSourceChannel
  gl: string
  hl: string
  depth: 'standard' | 'deep'
  gscLookup?: Map<string, GscLookupEntry>
  signal?: AbortSignal
  onProgress?: (info: {
    done: number
    total: number
    found: number
    items: KeywordSuggestionItem[]
  }) => void
}): Promise<KeywordSuggestionItem[]> {
  const channelCfg = KEYWORD_CHANNELS.find((c) => c.id === params.channel) || KEYWORD_CHANNELS[0]
  const probes = buildKeywordProbes(params.seed, params.hl, params.depth)
  const total = probes.length

  const map = new Map<string, KeywordSuggestionItem>()
  const CONCURRENCY = 5

  const mergeResults = (probe: ProbeSpec, results: RawSuggestResult[]) => {
    for (const r of results) {
      const key = r.keyword.toLowerCase()
      const existing = map.get(key)
      const gsc = params.gscLookup?.get(key)

      if (existing) {
        existing.hits += 1
        if (r.relevance > existing.relevance) existing.relevance = r.relevance
        if (r.rank < existing.rank) existing.rank = r.rank
        // Prefer specific category over generic suggestions if uncovered by question/prep/comparison probe
        if (existing.category === 'suggestions' && probe.category !== 'suggestions') {
          existing.category = probe.category
          existing.modifier = probe.modifier
        }
      } else {
        const words = r.keyword.split(/\s+/).filter(Boolean)
        map.set(key, {
          keyword: r.keyword,
          category: probe.category,
          modifier: probe.modifier,
          relevance: r.relevance,
          rank: r.rank,
          hits: 1,
          wordCount: words.length,
          charCount: r.keyword.length,
          intent: classifyKeywordIntent(r.keyword),
          ...(gsc
            ? {
                gscClicks: gsc.clicks,
                gscImpressions: gsc.impressions,
                gscPosition: gsc.position,
              }
            : {}),
        })
      }
    }
  }

  let done = 0
  for (let i = 0; i < probes.length; i += CONCURRENCY) {
    if (params.signal?.aborted) break

    const batch = probes.slice(i, i + CONCURRENCY)
    const batchResults = await Promise.all(
      batch.map(async (probe) => {
        try {
          const res = await fetchSingleSuggest(probe.query, channelCfg.ds, params.hl, params.gl)
          return { probe, res }
        } catch {
          return { probe, res: [] as RawSuggestResult[] }
        }
      })
    )

    for (const { probe, res } of batchResults) {
      mergeResults(probe, res)
    }

    done += batch.length
    const snapshot = sortKeywordItems(Array.from(map.values()))
    params.onProgress?.({
      done,
      total,
      found: snapshot.length,
      items: snapshot,
    })

    if (i + CONCURRENCY < probes.length && !params.signal?.aborted) {
      await new Promise((r) => setTimeout(r, 60))
    }
  }

  return sortKeywordItems(Array.from(map.values()))
}

function sortKeywordItems(items: KeywordSuggestionItem[]): KeywordSuggestionItem[] {
  return items.sort((a, b) => {
    if (b.relevance !== a.relevance) return b.relevance - a.relevance
    if (b.hits !== a.hits) return b.hits - a.hits
    return a.rank - b.rank
  })
}
