import React, { useState } from 'react'
import {
  Radar,
  Search,
  Globe,
  ShieldCheck,
  AlertTriangle,
  XCircle,
  Loader2,
  Copy,
  Clock,
  Server,
  Mail,
} from 'lucide-react'
import { http } from '../../lib/http'
import { useAppStore } from '../../lib/useAppStore'
import { DnsAnswer, RdapDomainInfo } from '../../types'
import { copyToClipboard, formatDate } from '../../lib/utils'

const RECORD_TYPES = ['A', 'AAAA', 'CNAME', 'MX', 'TXT', 'NS'] as const

const TYPE_CODE_TO_NAME: Record<number, string> = {
  1: 'A',
  2: 'NS',
  5: 'CNAME',
  15: 'MX',
  16: 'TXT',
  28: 'AAAA',
}

function normalizeDomain(input: string): string {
  const cleaned = input.trim().toLowerCase().replace(/^https?:\/\//, '').split('/')[0].split(':')[0]
  return cleaned.replace(/\.+$/, '')
}

function parseRdapResponse(data: any): RdapDomainInfo {
  const events: Array<{ eventAction?: string; eventDate?: string }> = Array.isArray(data.events) ? data.events : []
  const findEvent = (action: string) => events.find((e) => e.eventAction === action)?.eventDate || null

  let registrar: string | null = null
  const entities: any[] = Array.isArray(data.entities) ? data.entities : []
  const registrarEntity = entities.find((ent) => Array.isArray(ent.roles) && ent.roles.includes('registrar'))
  if (registrarEntity && Array.isArray(registrarEntity.vcardArray?.[1])) {
    const fnEntry = registrarEntity.vcardArray[1].find((item: any) => Array.isArray(item) && item[0] === 'fn')
    if (fnEntry && typeof fnEntry[3] === 'string') {
      registrar = fnEntry[3]
    }
  }

  const nameservers: string[] = Array.isArray(data.nameservers)
    ? data.nameservers.map((ns: any) => ns?.ldhName).filter((x: unknown): x is string => typeof x === 'string')
    : []

  return {
    ldhName: data.ldhName || '',
    status: Array.isArray(data.status) ? data.status : [],
    registrar,
    registeredAt: findEvent('registration'),
    expiresAt: findEvent('expiration'),
    updatedAt: findEvent('last changed'),
    nameservers,
  }
}

export const DomainLookup: React.FC = () => {
  const { addToast } = useAppStore()

  const [domainInput, setDomainInput] = useState('')
  const [activeDomain, setActiveDomain] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  const [dnsAnswers, setDnsAnswers] = useState<DnsAnswer[]>([])
  const [dmarcRecords, setDmarcRecords] = useState<string[]>([])
  const [dnsError, setDnsError] = useState<string | null>(null)

  const [rdapInfo, setRdapInfo] = useState<RdapDomainInfo | null>(null)
  const [rdapError, setRdapError] = useState<string | null>(null)

  const [httpsLatency, setHttpsLatency] = useState<{ status: number; ms: number } | null>(null)

  const queryDoh = async (name: string, type: string): Promise<DnsAnswer[]> => {
    const url = `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(name)}&type=${type}`
    const res = await http.get(url, { Accept: 'application/dns-json' })
    if (!res.ok) throw new Error(`DoH HTTP ${res.status}`)
    const data = await res.json()
    if (!Array.isArray(data.Answer)) return []
    return data.Answer.map((ans: any) => ({
      name: ans.name,
      type: ans.type,
      typeName: TYPE_CODE_TO_NAME[ans.type] || type,
      TTL: ans.TTL,
      data: String(ans.data || ''),
    }))
  }

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault()
    const domain = normalizeDomain(domainInput)
    if (!domain || !domain.includes('.')) {
      addToast({ type: 'warning', message: 'Vui lòng nhập tên miền hợp lệ (vd: example.com).' })
      return
    }

    setLoading(true)
    setActiveDomain(domain)
    setDnsAnswers([])
    setDmarcRecords([])
    setDnsError(null)
    setRdapInfo(null)
    setRdapError(null)
    setHttpsLatency(null)

    const dnsPromise = Promise.all([
      ...RECORD_TYPES.map((t) => queryDoh(domain, t)),
      queryDoh(`_dmarc.${domain}`, 'TXT'),
    ])
      .then((results) => {
        const dmarc = results[results.length - 1].map((r) => r.data.replace(/^"|"$/g, ''))
        const mainAnswers = results.slice(0, RECORD_TYPES.length).flat()
        setDnsAnswers(mainAnswers)
        setDmarcRecords(dmarc)
      })
      .catch((err: any) => {
        setDnsError(err?.message || 'Không thể truy vấn DNS-over-HTTPS')
      })

    const rdapPromise = http
      .get(`https://rdap.org/domain/${encodeURIComponent(domain)}`, { Accept: 'application/rdap+json, application/json' })
      .then(async (res) => {
        if (!res.ok) {
          throw new Error(`RDAP không có dữ liệu cho tên miền này (HTTP ${res.status})`)
        }
        const data = await res.json()
        setRdapInfo(parseRdapResponse(data))
      })
      .catch((err: any) => {
        setRdapError(err?.message || 'Không thể truy vấn WHOIS/RDAP')
      })

    const start = performance.now()
    const httpsPromise = http
      .get(`https://${domain}`)
      .then((res) => {
        setHttpsLatency({ status: res.status, ms: Math.round(performance.now() - start) })
      })
      .catch(() => {
        setHttpsLatency({ status: 0, ms: Math.round(performance.now() - start) })
      })

    await Promise.all([dnsPromise, rdapPromise, httpsPromise])
    setLoading(false)
  }

  const mxRecords = dnsAnswers.filter((a) => a.typeName === 'MX')
  const spfRecords = dnsAnswers.filter((a) => a.typeName === 'TXT' && a.data.toLowerCase().includes('v=spf1'))
  const dmarcValid = dmarcRecords.some((d) => d.toLowerCase().includes('v=dmarc1'))
  const nsRecords = dnsAnswers.filter((a) => a.typeName === 'NS')
  const isCloudflareNs = nsRecords.some((ns) => ns.data.toLowerCase().includes('cloudflare.com'))

  const daysUntilExpiry = (() => {
    if (!rdapInfo?.expiresAt) return null
    const diff = new Date(rdapInfo.expiresAt).getTime() - Date.now()
    return Math.ceil(diff / (1000 * 60 * 60 * 24))
  })()

  const handleCopy = async (val: string) => {
    try {
      await copyToClipboard(val)
      addToast({ type: 'success', message: `Đã copy: ${val}` })
    } catch {
      addToast({ type: 'error', message: 'Không thể truy cập clipboard' })
    }
  }

  return (
    <div className="flex-1 h-full p-6 overflow-hidden flex flex-col space-y-4 animate-fade-in select-none">
      {/* Search Bar */}
      <form
        onSubmit={handleLookup}
        className="p-4 rounded-xl glass-card border-l-4 border-sky-500 flex flex-wrap items-center justify-between gap-3 shrink-0"
      >
        <div className="flex items-center gap-3 flex-1 min-w-[260px]">
          <div className="relative flex-1 max-w-xl">
            <Globe size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              type="text"
              placeholder="Nhập tên miền cần tra cứu (vd: example.com)..."
              value={domainInput}
              onChange={(e) => setDomainInput(e.target.value)}
              className="w-full pl-9 pr-3 py-2 rounded-lg bg-[var(--bg-base)] border border-[var(--border-subtle)] focus:border-sky-500 text-xs font-mono text-[var(--text-primary)] outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={loading || !domainInput.trim()}
            className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white text-xs font-medium flex items-center gap-1.5 transition-colors shrink-0"
          >
            {loading ? (
              <>
                <Loader2 size={14} className="animate-spin" />
                <span>Đang tra cứu...</span>
              </>
            ) : (
              <>
                <Search size={14} />
                <span>Tra cứu DNS & WHOIS</span>
              </>
            )}
          </button>
        </div>

        {httpsLatency && activeDomain && (
          <div className="flex items-center gap-2 text-[11px] font-mono">
            <span
              className={`px-2 py-1 rounded border ${
                httpsLatency.status >= 200 && httpsLatency.status < 400
                  ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400'
                  : 'bg-rose-500/10 border-rose-500/20 text-rose-400'
              }`}
            >
              HTTPS: {httpsLatency.status === 0 ? 'UNREACHABLE' : `HTTP ${httpsLatency.status}`}
            </span>
            <span className="px-2 py-1 rounded bg-[var(--bg-base)] border border-[var(--border-subtle)] text-[var(--text-muted)] flex items-center gap-1">
              <Clock size={11} />
              <span>{httpsLatency.ms} ms</span>
            </span>
          </div>
        )}
      </form>

      {/* Body */}
      <div className="flex-1 overflow-y-auto pr-1">
        {loading ? (
          <div className="py-20 flex flex-col items-center justify-center gap-2 text-xs text-[var(--text-muted)]">
            <Loader2 size={26} className="animate-spin text-sky-400" />
            <span>Đang truy vấn DNS-over-HTTPS (1.1.1.1) và RDAP/WHOIS...</span>
          </div>
        ) : !activeDomain ? (
          <div className="py-20 flex flex-col items-center justify-center gap-3 text-center">
            <div className="w-12 h-12 rounded-2xl bg-sky-500/10 border border-sky-500/20 flex items-center justify-center text-sky-400">
              <Radar size={24} />
            </div>
            <div className="space-y-1">
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">DNS & WHOIS (RDAP) Lookup</h3>
              <p className="text-xs text-[var(--text-muted)] max-w-md">
                Kiểm tra bản ghi DNS thực tế (A, AAAA, CNAME, MX, TXT, NS), xác thực Email (SPF / DMARC) và thông tin hết hạn tên miền qua RDAP.
              </p>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 pb-4">
            {/* Left Col: RDAP & Email Health */}
            <div className="lg:col-span-5 space-y-4">
              {/* RDAP / WHOIS Card */}
              <div className="p-4 rounded-2xl glass-card space-y-3">
                <div className="flex items-center justify-between pb-2 border-b border-[var(--border-subtle)]">
                  <h3 className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                    <Server size={14} className="text-sky-400" />
                    <span>Thông tin Đăng ký (RDAP / WHOIS)</span>
                  </h3>
                  {daysUntilExpiry !== null && (
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-mono font-semibold border ${
                        daysUntilExpiry <= 30
                          ? 'bg-rose-500/10 border-rose-500/20 text-rose-400'
                          : 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400'
                      }`}
                    >
                      Còn {daysUntilExpiry} ngày
                    </span>
                  )}
                </div>

                {rdapError ? (
                  <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-[11px] text-amber-400">
                    {rdapError}
                  </div>
                ) : rdapInfo ? (
                  <div className="space-y-2 text-xs">
                    <div className="flex justify-between gap-2">
                      <span className="text-[var(--text-muted)]">Nhà đăng ký:</span>
                      <span className="font-medium text-[var(--text-primary)] text-right">
                        {rdapInfo.registrar || 'Không công khai'}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-[var(--text-muted)]">Ngày đăng ký:</span>
                      <span className="font-mono text-[var(--text-secondary)]">
                        {rdapInfo.registeredAt ? formatDate(rdapInfo.registeredAt) : 'N/A'}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-[var(--text-muted)]">Ngày hết hạn:</span>
                      <span className="font-mono text-[var(--text-primary)] font-semibold">
                        {rdapInfo.expiresAt ? formatDate(rdapInfo.expiresAt) : 'N/A'}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-[var(--text-muted)]">Cập nhật cuối:</span>
                      <span className="font-mono text-[var(--text-secondary)]">
                        {rdapInfo.updatedAt ? formatDate(rdapInfo.updatedAt) : 'N/A'}
                      </span>
                    </div>
                    {rdapInfo.nameservers.length > 0 && (
                      <div className="pt-2 border-t border-[var(--border-subtle)] space-y-1">
                        <div className="text-[11px] text-[var(--text-muted)]">Nameservers (RDAP):</div>
                        {rdapInfo.nameservers.map((ns) => (
                          <div key={ns} className="text-[11px] font-mono text-[var(--text-secondary)]">
                            • {ns.toLowerCase()}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ) : null}
              </div>

              {/* Email & NS Health Card */}
              <div className="p-4 rounded-2xl glass-card space-y-2.5">
                <h3 className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-1.5 pb-2 border-b border-[var(--border-subtle)]">
                  <Mail size={14} className="text-indigo-400" />
                  <span>Kiểm tra Email DNS & Cloudflare NS</span>
                </h3>

                {[
                  {
                    label: 'Cloudflare Nameserver',
                    ok: isCloudflareNs,
                    detail:
                      nsRecords.length > 0
                        ? nsRecords.map((n) => n.data).join(', ')
                        : 'Không thấy NS record',
                  },
                  {
                    label: 'MX (Mail Server)',
                    ok: mxRecords.length > 0,
                    detail: mxRecords.length > 0 ? `${mxRecords.length} bản ghi MX` : 'Chưa cấu hình MX',
                  },
                  {
                    label: 'SPF (v=spf1)',
                    ok: spfRecords.length > 0,
                    detail: spfRecords.length > 0 ? spfRecords[0].data : 'Chưa có bản ghi SPF',
                  },
                  {
                    label: 'DMARC (_dmarc)',
                    ok: dmarcValid,
                    detail: dmarcValid ? dmarcRecords[0] : 'Chưa có bản ghi DMARC',
                  },
                ].map((item) => (
                  <div
                    key={item.label}
                    className="p-2.5 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] space-y-1"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-[var(--text-primary)]">{item.label}</span>
                      {item.ok ? (
                        <ShieldCheck size={14} className="text-emerald-400" />
                      ) : (
                        <AlertTriangle size={14} className="text-amber-400" />
                      )}
                    </div>
                    <div className="text-[10px] font-mono text-[var(--text-muted)] break-all">{item.detail}</div>
                  </div>
                ))}
              </div>
            </div>

            {/* Right Col: Live DNS Records */}
            <div className="lg:col-span-7 p-4 rounded-2xl glass-card flex flex-col space-y-3">
              <div className="flex items-center justify-between pb-2 border-b border-[var(--border-subtle)]">
                <h3 className="text-xs font-semibold text-[var(--text-primary)]">
                  Bản ghi DNS thực tế ({dnsAnswers.length})
                </h3>
                <span className="text-[10px] font-mono text-[var(--text-muted)]">Resolver: 1.1.1.1 DoH</span>
              </div>

              {dnsError ? (
                <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/20 text-xs text-rose-400 flex items-center gap-2">
                  <XCircle size={15} />
                  <span>{dnsError}</span>
                </div>
              ) : dnsAnswers.length === 0 ? (
                <div className="py-12 text-center text-xs text-[var(--text-muted)]">
                  Không tìm thấy bản ghi DNS công khai nào cho {activeDomain}.
                </div>
              ) : (
                <div className="space-y-1.5">
                  {dnsAnswers.map((ans, idx) => (
                    <div
                      key={`${ans.typeName}-${ans.data}-${idx}`}
                      className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] text-xs"
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <span className="w-14 text-center py-0.5 rounded bg-[var(--bg-elevated)] text-sky-400 font-mono font-bold text-[10px] border border-[var(--border-subtle)] shrink-0">
                          {ans.typeName}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="text-[11px] font-mono text-[var(--text-primary)] break-all">
                            {ans.data}
                          </div>
                          <div className="text-[10px] font-mono text-[var(--text-muted)]">
                            {ans.name} • TTL {ans.TTL}s
                          </div>
                        </div>
                      </div>

                      <button
                        onClick={() => handleCopy(ans.data)}
                        title="Copy giá trị"
                        className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:text-sky-400 shrink-0"
                      >
                        <Copy size={12} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
