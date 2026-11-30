import dns from "node:dns/promises"
import net from "node:net"

export class UnsafeHostError extends Error {}

/** IPv4-mapped IPv6 must be checked against the v4 ranges, not the v6 ones. */
export function normalizeIp(address: string): string {
  const value = address.toLowerCase().replace(/^\[|\]$/g, "")
  const dotted = value.match(/^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/)
  if (dotted) return dotted[1]
  // WHATWG URL canonicalises ::ffff:a.b.c.d to ::ffff:abcd:ef01.
  const hex = value.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/)
  if (hex) {
    const hi = parseInt(hex[1], 16)
    const lo = parseInt(hex[2], 16)
    return `${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`
  }
  return value
}

export function isPrivateAddress(address: string): boolean {
  const value = normalizeIp(address)

  if (value === "localhost" || value.endsWith(".localhost") || value.endsWith(".local") || value.endsWith(".internal")) {
    return true
  }
  if (value === "::" || value === "::1" || value.startsWith("fe80") || value.startsWith("fc") || value.startsWith("fd")) {
    return true
  }
  if (value.startsWith("2001:db8")) return true // documentation range

  if (net.isIP(value) !== 4) return false
  const octets = value.split(".").map(Number)
  const [a, b] = octets
  if (a === 0 || a === 10 || a === 127) return true
  if (a === 169 && b === 254) return true // link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true
  if (a === 192 && b === 168) return true
  if (a === 100 && b >= 64 && b <= 127) return true // CGNAT
  if (a === 198 && (b === 18 || b === 19)) return true // benchmarking
  if (a === 192 && b === 0) return true // IETF protocol assignments
  if (a === 198 && b === 51) return true // documentation
  if (a === 203 && b === 0 && octets[2] === 113) return true // documentation
  if (a >= 224) return true // multicast and reserved
  return false
}

/**
 * Validate a host before the app opens an outbound connection to it. Used for
 * SMTP mailbox verification and website analysis so authenticated users cannot
 * turn those features into an internal port scanner or metadata-service proxy.
 */
export async function assertPublicHost(hostname: string): Promise<void> {
  const bare = hostname.replace(/^\[|\]$/g, "")
  if (!bare) throw new UnsafeHostError("Invalid host")

  if (net.isIP(bare)) {
    if (isPrivateAddress(bare)) throw new UnsafeHostError("Refusing to connect to a private address")
    return
  }

  try {
    const addresses = await dns.lookup(bare, { all: true })
    if (addresses.length === 0 || addresses.some((entry) => isPrivateAddress(entry.address))) {
      throw new UnsafeHostError("Refusing to connect to a private address")
    }
  } catch (error) {
    // A name that does not resolve cannot reach an internal service either;
    // let the caller's normal connection attempt report the failure.
    if (error instanceof UnsafeHostError) throw error
  }
}
