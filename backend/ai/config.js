import { AppError } from '../utils/AppError.js'

export const SUPPORTED_PROVIDERS = ['gemini', 'openai', 'claude']
export const HARD_MAX_STEPS = 6

const parsePositiveInt = (value, fallback, { min = 1, max = Number.MAX_SAFE_INTEGER } = {}) => {
  if (value === undefined || value === null || String(value).trim() === '') return fallback
  const parsed = Number(value)
  if (!Number.isInteger(parsed) || parsed < min) return fallback
  return Math.min(parsed, max)
}

const isValidTimeZone = (timeZone) => {
  try {
    Intl.DateTimeFormat('en-US', { timeZone })
    return true
  } catch {
    return false
  }
}

export const getAiConfig = () => {
  const enabled = String(process.env.AI_ENABLED || 'false').trim().toLowerCase() === 'true'
  const provider = String(process.env.LLM_PROVIDER || 'gemini').trim().toLowerCase()
  const model = String(process.env.LLM_MODEL || '').trim()
  const geminiApiKey = String(process.env.GEMINI_API_KEY || '').trim()

  const rawTimeZone = String(process.env.AI_CLINIC_TIMEZONE || 'Asia/Kolkata').trim()
  const clinicTimezone = isValidTimeZone(rawTimeZone) ? rawTimeZone : 'Asia/Kolkata'

  const openHour = parsePositiveInt(process.env.AI_CLINIC_OPEN_HOUR, 10, { min: 0, max: 23 })
  const closeHour = parsePositiveInt(process.env.AI_CLINIC_CLOSE_HOUR, 21, { min: 1, max: 24 })
  const slotMinutes = parsePositiveInt(process.env.AI_SLOT_MINUTES, 30, { min: 5, max: 120 })
  const maxBookingDays = parsePositiveInt(process.env.AI_MAX_BOOKING_DAYS, 7, { min: 1, max: 30 })

  const maxSteps = parsePositiveInt(process.env.AI_MAX_STEPS, HARD_MAX_STEPS, {
    min: 1,
    max: HARD_MAX_STEPS
  })

  const port = parsePositiveInt(process.env.PORT, 4000, { min: 1, max: 65535 })
  const internalApiUrl = String(process.env.AI_INTERNAL_API_URL || `http://127.0.0.1:${port}`)
    .trim()
    .replace(/\/+$/, '')

  return {
    enabled,
    provider,
    model,
    keys: {
      gemini: geminiApiKey
    },
    timeoutMs: parsePositiveInt(process.env.LLM_TIMEOUT_MS, 20000, { min: 1000, max: 60000 }),
    maxSteps,
    rateLimit: {
      windowMs: parsePositiveInt(process.env.AI_RATE_LIMIT_WINDOW_MS, 60000, { min: 1000, max: 3600000 }),
      maxRequests: parsePositiveInt(process.env.AI_RATE_LIMIT_MAX_REQUESTS, 20, { min: 1, max: 1000 })
    },
    confirmationTtlMs: parsePositiveInt(process.env.AI_CONFIRMATION_TTL_MS, 300000, {
      min: 30000,
      max: 1800000
    }),
    clinic: {
      timeZone: clinicTimezone,
      openHour,
      closeHour: closeHour > openHour ? closeHour : 21,
      slotMinutes,
      maxBookingDays
    },
    internalApiUrl,
    embedding: {
      // Never hardcode an embedding model; configured through EMBEDDING_MODEL.
      model: String(process.env.EMBEDDING_MODEL || '').trim(),
      dimension: parsePositiveInt(process.env.AI_EMBEDDING_DIMENSION, 768, {
        min: 128,
        max: 3072
      })
    }
  }
}

export const assertProviderConfigured = (config = getAiConfig()) => {
  if (!config.enabled) {
    throw new AppError(503, 'The AI assistant is currently disabled')
  }

  if (!SUPPORTED_PROVIDERS.includes(config.provider)) {
    throw new AppError(500, 'Unsupported LLM_PROVIDER configuration')
  }

  if (config.provider !== 'gemini') {
    throw new AppError(
      501,
      `LLM provider "${config.provider}" is not wired yet. Set LLM_PROVIDER=gemini.`
    )
  }

  if (!config.model) {
    throw new AppError(503, 'AI model is not configured on the server (set LLM_MODEL)')
  }

  if (!config.keys.gemini) {
    throw new AppError(503, 'AI provider credentials are not configured on the server')
  }

  return config
}

export const getPublicAiConfig = (config = getAiConfig()) => ({
  enabled: config.enabled,
  provider: config.provider,
  configured: Boolean(
    config.enabled &&
    config.provider === 'gemini' &&
    config.model &&
    config.keys.gemini
  ),
  maxSteps: config.maxSteps,
  clinic: {
    timeZone: config.clinic.timeZone,
    openHour: config.clinic.openHour,
    closeHour: config.clinic.closeHour,
    slotMinutes: config.clinic.slotMinutes,
    maxBookingDays: config.clinic.maxBookingDays
  }
})
