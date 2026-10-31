let cachedFor: string | null = null
let cached: Uint8Array | null = null

const TEMPLATE_PATTERNS: RegExp[] = [
  /^your[-_]/i,
  /change[-_ ]?(in[-_ ]?)?production/i,
  /^(changeme|change-me|placeholder|secret|password|jwt-secret|xxxx+)$/i,
]

function isTemplatePlaceholder(secret: string): boolean {
  const value = secret.trim()
  return TEMPLATE_PATTERNS.some((pattern) => pattern.test(value))
}

const HINT =
  'Generate one with: node -e "console.log(require(\'crypto\').randomBytes(48).toString(\'base64url\'))" and set JWT_SECRET in .env'

/**
 * Fails closed: a missing JWT_SECRET must never silently fall back to a
 * hard-coded value, because anyone who knows that value can mint a session
 * cookie for any user id. Template placeholders (e.g. the sample value shipped
 * in .env) are rejected for the same reason — they are public knowledge.
 */
export function getJwtSecret(): Uint8Array {
  const secret = process.env.JWT_SECRET
  if (!secret || secret.trim().length === 0) {
    throw new Error("JWT_SECRET is not set. Refusing to sign or verify tokens.")
  }
  if (isTemplatePlaceholder(secret)) {
    throw new Error(`JWT_SECRET is still the template placeholder. ${HINT}`)
  }
  if (!cached || cachedFor !== secret) {
    cachedFor = secret
    cached = new TextEncoder().encode(secret)
  }
  return cached
}
