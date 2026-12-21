import { AppError } from '../../utils/AppError.js'
import { getAiConfig } from '../config.js'

const DEFAULT_TIMEOUT_MS = 10000

const assertSafePath = (path) => {
  if (typeof path !== 'string' || !path.startsWith('/api/')) {
    throw new AppError(400, 'Disallowed internal API path')
  }
  if (path.includes('://') || path.startsWith('//')) {
    throw new AppError(400, 'Disallowed internal API path')
  }
  return path
}

const buildQueryString = (query = {}) => {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== null && value !== '') {
      params.set(key, String(value))
    }
  }
  const suffix = params.toString()
  return suffix ? `?${suffix}` : ''
}

// baseUrl is always sourced from server config (never from tool arguments or client input).
export const createApiClient = ({
  baseUrl = getAiConfig().internalApiUrl,
  fetchImpl = fetch,
  timeoutMs = DEFAULT_TIMEOUT_MS
} = {}) => {
  const normalizedBaseUrl = String(baseUrl || '').trim().replace(/\/+$/, '')

  if (!/^https?:\/\//i.test(normalizedBaseUrl)) {
    throw new AppError(500, 'Invalid AI_INTERNAL_API_URL configuration')
  }

  const request = async (path, { method = 'GET', query, body, token } = {}) => {
    const safePath = assertSafePath(path)
    const url = `${normalizedBaseUrl}${safePath}${buildQueryString(query)}`

    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)

    let response
    try {
      response = await fetchImpl(url, {
        method,
        headers: {
          ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
        signal: controller.signal
      })
    } catch (error) {
      if (error?.name === 'AbortError') {
        throw new AppError(504, 'MediConnect API request timed out')
      }
      throw new AppError(502, 'Unable to reach MediConnect API')
    } finally {
      clearTimeout(timer)
    }

    let data = null
    try {
      data = await response.json()
    } catch {
      data = null
    }

    if (!response.ok) {
      throw new AppError(
        response.status,
        data?.message || `MediConnect API returned status ${response.status}`,
        data?.details
      )
    }

    return data
  }

  return { request }
}
