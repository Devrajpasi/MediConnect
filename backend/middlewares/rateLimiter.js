import { normalizeEmail } from '../utils/validation.js'

const parsePositiveInt = (value, fallback, { min = 1, max = Number.MAX_SAFE_INTEGER } = {}) => {
  if (value === undefined || value === null || String(value).trim() === '') return fallback
  const parsed = Number(value)
  if (!Number.isInteger(parsed) || parsed < min) return fallback
  return Math.min(parsed, max)
}

const resolve = (value) => (typeof value === 'function' ? value() : value)

// Fixed-window in-memory limiter. windowMs/maxRequests may be numbers or
// functions evaluated per request so tests and env changes take effect
// without rebuilding the middleware. Not shared across instances — each
// call to createRateLimiter owns an isolated bucket map.
export const createRateLimiter = ({
  windowMs = 15 * 60 * 1000,
  maxRequests = 20,
  keyFn = (req) => `ip:${req.ip || 'unknown'}`,
  message = 'Too many requests. Please wait a moment and try again.',
  nowFn = () => Date.now()
} = {}) => {
  const buckets = new Map()
  let lastCleanup = nowFn()

  return (req, res, next) => {
    const window = resolve(windowMs)
    const max = resolve(maxRequests)
    const now = nowFn()
    const cutoff = now - window

    if (now - lastCleanup > window) {
      for (const [key, timestamps] of buckets.entries()) {
        const recent = timestamps.filter((ts) => ts > cutoff)
        if (recent.length) buckets.set(key, recent)
        else buckets.delete(key)
      }
      lastCleanup = now
    }

    const key = keyFn(req)
    const recent = (buckets.get(key) || []).filter((ts) => ts > cutoff)

    if (recent.length >= max) {
      const retryAfterSec = Math.max(Math.ceil((recent[0] + window - now) / 1000), 1)
      res.set('Retry-After', String(retryAfterSec))
      return res.status(429).json({ success: false, message })
    }

    recent.push(now)
    buckets.set(key, recent)
    next()
  }
}

const envInt = (name, fallback, options) => () =>
  parsePositiveInt(process.env[name], fallback, options)

// Login is keyed by IP + email so credential stuffing is throttled per
// account even when the source IP rotates, while shared-office IPs only
// throttle the specific account being attacked.
export const loginRateLimiter = createRateLimiter({
  windowMs: envInt('AUTH_LOGIN_RATE_LIMIT_WINDOW_MS', 15 * 60 * 1000, { min: 1000, max: 3600000 }),
  maxRequests: envInt('AUTH_LOGIN_RATE_LIMIT_MAX_REQUESTS', 10, { min: 1, max: 1000 }),
  keyFn: (req) => `login:${req.ip || 'unknown'}:${normalizeEmail(req.body?.email) || 'unknown'}`,
  message: 'Too many login attempts. Please wait a few minutes and try again.'
})

export const registerRateLimiter = createRateLimiter({
  windowMs: envInt('AUTH_REGISTER_RATE_LIMIT_WINDOW_MS', 15 * 60 * 1000, { min: 1000, max: 3600000 }),
  maxRequests: envInt('AUTH_REGISTER_RATE_LIMIT_MAX_REQUESTS', 20, { min: 1, max: 1000 }),
  keyFn: (req) => `register:${req.ip || 'unknown'}`,
  message: 'Too many registration attempts. Please wait a few minutes and try again.'
})
