import crypto from 'crypto'
import aiAuditLogModel from '../models/aiAuditLogModel.js'

const SECRET_KEYS = new Set([
  'password',
  'token',
  'authorization',
  'apikey',
  'api_key',
  'secret',
  'cookie',
  'jwt',
  'x-goog-api-key',
  'gemini_api_key'
])

const PHI_OR_PII_KEYS = new Set([
  'notes',
  'symptoms',
  'email',
  'patientemail',
  'phone',
  'patientphone',
  'dob',
  'address'
])

const MAX_DEPTH = 4
const MAX_ARRAY_ITEMS = 20
const MAX_STRING_LENGTH = 200
const MAX_KEYS = 30

const fingerprint = (text) =>
  crypto.createHash('sha256').update(text).digest('hex').slice(0, 8)

export const redactString = (value, maxLength = MAX_STRING_LENGTH) => {
  let clean = String(value ?? '')
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED]')
    .replace(/([?&]key=)[^&\s]+/gi, '$1[REDACTED]')
    .replace(/\bAIza[0-9A-Za-z\-_]{20,}\b/g, '[REDACTED_KEY]')

  if (clean.length > maxLength) {
    clean = `${clean.slice(0, maxLength)}...[truncated]`
  }
  return clean
}

const redactSensitiveText = (value) => {
  const text = String(value ?? '')
  if (!text) return ''
  return `[REDACTED len=${text.length} sha256=${fingerprint(text)}]`
}

export const sanitizeForAudit = (value, depth = 0) => {
  if (value === null || value === undefined) return value
  if (typeof value === 'boolean' || typeof value === 'number') return value
  if (value instanceof Date) return value.toISOString()
  if (typeof value === 'string') return redactString(value)

  if (typeof value === 'object' && typeof value.toHexString === 'function') {
    return value.toHexString()
  }

  if (depth >= MAX_DEPTH) return '[MAX_DEPTH]'

  if (Array.isArray(value)) {
    const sliced = value.slice(0, MAX_ARRAY_ITEMS).map((item) => sanitizeForAudit(item, depth + 1))
    if (value.length > MAX_ARRAY_ITEMS) {
      sliced.push(`[+${value.length - MAX_ARRAY_ITEMS} more]`)
    }
    return sliced
  }

  const sanitized = {}
  const entries = Object.entries(value).slice(0, MAX_KEYS)
  for (const [key, entryValue] of entries) {
    const normalizedKey = key.toLowerCase()
    if (SECRET_KEYS.has(normalizedKey)) {
      sanitized[key] = '[REDACTED_SECRET]'
    } else if (PHI_OR_PII_KEYS.has(normalizedKey)) {
      sanitized[key] = entryValue && typeof entryValue === 'object'
        ? '[REDACTED_PII]'
        : redactSensitiveText(entryValue)
    } else {
      sanitized[key] = sanitizeForAudit(entryValue, depth + 1)
    }
  }

  const totalKeys = Object.keys(value).length
  if (totalKeys > MAX_KEYS) {
    sanitized._truncatedKeys = totalKeys - MAX_KEYS
  }

  return sanitized
}

export const recordAuditEvent = async ({
  requestId,
  userId,
  role = 'patient',
  toolName,
  phase = 'tool_call',
  status,
  step = 0,
  args = {},
  resultSummary = {},
  errorMessage = '',
  durationMs = 0
}) => {
  try {
    return await aiAuditLogModel.create({
      requestId: String(requestId || 'unknown').slice(0, 100),
      user: userId,
      role,
      toolName: String(toolName || 'unknown').slice(0, 100),
      phase,
      status,
      step: Math.min(Math.max(Number(step) || 0, 0), 6),
      sanitizedArgs: sanitizeForAudit(args),
      resultSummary: sanitizeForAudit(resultSummary),
      errorMessage: redactString(errorMessage, 500),
      durationMs: Math.max(Math.round(Number(durationMs) || 0), 0)
    })
  } catch (error) {
    // Log only a safe code/message so audit failures never leak request payloads.
    console.error('[ai-audit] failed to persist audit record:', error?.name || 'Error')
    return null
  }
}
