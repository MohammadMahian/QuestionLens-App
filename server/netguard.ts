// Addresses the server may send a request to on an admin's say-so (an AI provider's base URL).
// A key must never be sent to, and the server must never be made to call, an address inside the
// machine or its network: loopback, private ranges, link-local and the cloud metadata service.
// Checked when the address is saved, and again before every call after a DNS lookup, so a name that
// later points to a private address (DNS rebinding) is refused too.
import { lookup as dnsLookup } from 'node:dns/promises'
import { isIP } from 'node:net'

/** Local AI on this computer (a mock or a model server for tests) only when QL_ALLOW_LOCAL_AI=1. */
export const localAiAllowed = (env: NodeJS.ProcessEnv = process.env) => env.QL_ALLOW_LOCAL_AI === '1'

const V4_BLOCKED: [number, number][] = [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24],
  ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4],
].map(([a, bits]) => [v4num(a as string), bits as number])

function v4num(ip: string): number {
  return ip.split('.').reduce((n, p) => n * 256 + Number(p), 0)
}
function v4Blocked(ip: string): boolean {
  const n = v4num(ip)
  return V4_BLOCKED.some(([base, bits]) => Math.floor(n / 2 ** (32 - bits)) === Math.floor(base / 2 ** (32 - bits)))
}
/** The 8 groups of an IPv6 address as numbers (handles :: and a trailing IPv4 part). */
function v6groups(ip: string): number[] | null {
  let s = ip.toLowerCase().replace(/^\[|\]$/g, '').split('%')[0]
  const v4 = /(\d+\.\d+\.\d+\.\d+)$/.exec(s)
  if (v4) {
    const n = v4num(v4[1])
    s = s.slice(0, -v4[1].length) + `${(n >>> 16).toString(16)}:${(n & 0xffff).toString(16)}`
  }
  const [head, tail] = s.split('::')
  const h = head ? head.split(':') : [], t = tail !== undefined && tail ? tail.split(':') : []
  const fill = s.includes('::') ? 8 - h.length - t.length : 0
  const all = [...h, ...Array(fill).fill('0'), ...t]
  if (all.length !== 8 || all.some((g) => !/^[0-9a-f]{1,4}$/.test(g))) return null
  return all.map((g) => parseInt(g, 16))
}

/** True for any address that is not a normal public internet address. */
export function isPrivateAddress(ip: string): boolean {
  const bare = ip.replace(/^\[|\]$/g, '')
  const kind = isIP(bare.split('%')[0])
  if (kind === 4) return v4Blocked(bare)
  if (kind !== 6) return true // not an address at all: never trusted
  const g = v6groups(bare)
  if (!g) return true
  const v4of = (a: number, b: number) => `${a >> 8}.${a & 255}.${b >> 8}.${b & 255}`
  if (g.slice(0, 6).every((x) => x === 0)) return g[6] === 0 && g[7] <= 1 ? true : v4Blocked(v4of(g[6], g[7])) // ::, ::1, IPv4-compatible
  if (g.slice(0, 5).every((x) => x === 0) && g[5] === 0xffff) return v4Blocked(v4of(g[6], g[7])) // ::ffff:a.b.c.d
  if (g[0] === 0x64 && g[1] === 0xff9b) return v4Blocked(v4of(g[6], g[7])) // NAT64
  if ((g[0] & 0xfe00) === 0xfc00) return true // unique local fc00::/7
  if ((g[0] & 0xffc0) === 0xfe80) return true // link-local
  if ((g[0] & 0xff00) === 0xff00) return true // multicast
  if (g[0] === 0x2001 && g[1] === 0x0db8) return true // documentation
  if (g[0] === 0x2002) return v4Blocked(v4of(g[1], g[2])) // 6to4 around a private IPv4
  return false
}

const LOOPBACK = new Set(['127.0.0.1', 'localhost', '[::1]'])
const BAD_NAME = /(^|\.)(localhost|local|internal|intranet|lan|home|corp|localdomain)$/i

/**
 * Why an admin-set AI base URL is refused (Bangla, shown to the admin), or null when it may be used.
 * https:// only, no user:password, no private address; http://127.0.0.1 (or localhost) only with QL_ALLOW_LOCAL_AI=1.
 */
export function baseUrlProblem(raw: string, allowLocal = localAiAllowed()): string | null {
  if (!raw) return null
  let u: URL
  try { u = new URL(raw) } catch { return 'ঠিকানাটি সঠিক নয়' }
  if (u.username || u.password) return 'ঠিকানায় ইউজারনেম/পাসওয়ার্ড দেওয়া যাবে না'
  const host = u.hostname.toLowerCase()
  if (allowLocal && LOOPBACK.has(host) && (u.protocol === 'http:' || u.protocol === 'https:')) return null
  if (u.protocol !== 'https:') return 'ঠিকানা https:// দিয়ে শুরু হতে হবে'
  if (isIP(host.replace(/^\[|\]$/g, ''))) return isPrivateAddress(host) ? 'এই সার্ভারের ভেতরের বা লোকাল নেটওয়ার্কের ঠিকানা দেওয়া যাবে না' : null
  if (!host.includes('.') || BAD_NAME.test(host)) return 'এই সার্ভারের ভেতরের বা লোকাল নেটওয়ার্কের ঠিকানা দেওয়া যাবে না'
  return null
}

export class BlockedUrl extends Error { code = 'blocked_url' }

type Lookup = (host: string, opts: { all: true; verbatim: true }) => Promise<{ address: string }[]>

/**
 * Before each call: the rules above, then every address the name resolves to right now must be public.
 * Throws BlockedUrl with a message that does not repeat the address.
 */
export async function assertPublicUrl(raw: string, opts: { allowLocal?: boolean; lookup?: Lookup } = {}): Promise<void> {
  if (!raw) return
  const allowLocal = opts.allowLocal ?? localAiAllowed()
  const why = baseUrlProblem(raw, allowLocal)
  if (why) throw new BlockedUrl(why)
  const host = new URL(raw).hostname.toLowerCase()
  if (allowLocal && LOOPBACK.has(host)) return
  if (isIP(host.replace(/^\[|\]$/g, ''))) return // a public address literal, checked above
  let addrs: { address: string }[]
  try { addrs = await (opts.lookup ?? (dnsLookup as unknown as Lookup))(host, { all: true, verbatim: true }) } catch { throw new BlockedUrl('AI সার্ভারের ঠিকানা খুঁজে পাওয়া যায়নি') }
  if (!addrs.length || addrs.some((a) => isPrivateAddress(a.address))) throw new BlockedUrl('AI সার্ভারের ঠিকানা এই সার্ভারের ভেতরের বা লোকাল নেটওয়ার্কের দিকে যায় — কল পাঠানো হয়নি')
}
