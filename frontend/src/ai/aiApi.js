import { apiRequest } from '../context/AppContext'

export const MAX_CHAT_HISTORY = 12
export const MAX_HISTORY_TEXT_LENGTH = 2000
export const MAX_CHAT_MESSAGE_LENGTH = 1000

const toCleanText = (value, maxLength = MAX_HISTORY_TEXT_LENGTH) =>
  typeof value === 'string' ? value.trim().slice(0, maxLength) : ''

// Defense in depth: only prior chat turns are eligible, never cards, errors, or identity fields.
export const normalizeChatHistory = (history = []) => {
  if (!Array.isArray(history)) return []

  return history
    .filter((entry) => entry && (entry.role === 'user' || entry.role === 'assistant'))
    .map((entry) => ({ role: entry.role, text: toCleanText(entry.text) }))
    .filter((entry) => entry.text)
    .slice(-MAX_CHAT_HISTORY)
}

export const getAiStatus = () => apiRequest('/api/ai/status')

export const sendAiChat = ({ message, history = [], token } = {}) => {
  const cleanMessage = toCleanText(message, MAX_CHAT_MESSAGE_LENGTH)
  if (!cleanMessage) return Promise.reject(new Error('Enter a message to send'))

  return apiRequest('/api/ai/chat', {
    method: 'POST',
    token,
    body: {
      message: cleanMessage,
      history: normalizeChatHistory(history)
    }
  })
}

// Confirm/reject deliberately send no body: the server derives the user from the bearer token
// and uses only the confirmation id in the path.
export const confirmAiAction = (id, token) =>
  apiRequest(`/api/ai/confirmations/${encodeURIComponent(String(id || '').trim())}/confirm`, {
    method: 'POST',
    token
  })

export const rejectAiAction = (id, token) =>
  apiRequest(`/api/ai/confirmations/${encodeURIComponent(String(id || '').trim())}/reject`, {
    method: 'POST',
    token
  })
