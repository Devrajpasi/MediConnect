import crypto from 'crypto'
import { allowRoles, protect } from '../../middlewares/authMiddleware.js'
import { AppError } from '../../utils/AppError.js'
import { getAiConfig } from '../config.js'

export const createRequireAiEnabled = (getConfig = getAiConfig) => (req, res, next) => {
  const { enabled } = getConfig()
  if (!enabled) {
    return res.status(503).json({
      success: false,
      enabled: false,
      message: 'The AI assistant is currently disabled'
    })
  }
  next()
}

export const requireAiEnabled = createRequireAiEnabled()

export const attachRequestId = (req, res, next) => {
  req.aiRequestId = crypto.randomUUID()
  next()
}

export const extractBearerToken = (req, res, next) => {
  const header = req.headers.authorization || ''
  const [scheme, token] = header.split(' ')
  if (scheme !== 'Bearer' || !token) {
    return next(new AppError(401, 'Please log in to access this resource'))
  }
  req.aiToken = token
  next()
}

export const createAiRateLimiter = ({
  getConfig = getAiConfig,
  nowFn = () => Date.now(),
  scope = 'default'
} = {}) => {
  const buckets = new Map()
  let lastCleanup = nowFn()

  return (req, res, next) => {
    const { windowMs, maxRequests } = getConfig().rateLimit
    const now = nowFn()
    const cutoff = now - windowMs

    if (now - lastCleanup > windowMs) {
      for (const [key, timestamps] of buckets.entries()) {
        const recent = timestamps.filter((ts) => ts > cutoff)
        if (recent.length) buckets.set(key, recent)
        else buckets.delete(key)
      }
      lastCleanup = now
    }

    const identity = `${scope}:${req.user?._id ? `user:${String(req.user._id)}` : `ip:${req.ip || 'unknown'}`}`
    const recent = (buckets.get(identity) || []).filter((ts) => ts > cutoff)

    if (recent.length >= maxRequests) {
      const oldest = recent[0]
      const retryAfterSec = Math.max(Math.ceil((oldest + windowMs - now) / 1000), 1)
      res.set('Retry-After', String(retryAfterSec))
      return res.status(429).json({
        success: false,
        message: 'Too many AI requests. Please wait a moment and try again.'
      })
    }

    recent.push(now)
    buckets.set(identity, recent)
    next()
  }
}

export const requirePatientAi = [protect, allowRoles('patient'), extractBearerToken, attachRequestId]
