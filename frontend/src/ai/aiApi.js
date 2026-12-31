import { apiRequest } from '../context/AppContext'

export const MAX_CHAT_HISTORY = 12
export const MAX_HISTORY_TEXT_LENGTH = 2000
export const MAX_CHAT_MESSAGE_LENGTH = 1000

export const MAX_SUMMARY_NOTES_LENGTH = 6000
export const MAX_SOAP_FIELD_LENGTH = 2000
export const MAX_PATIENT_SUMMARY_LENGTH = 1500
export const MAX_FOLLOW_UP_ITEMS = 10
export const MAX_FOLLOW_UP_LENGTH = 300
export const MAX_MEDICATION_ITEMS = 10
export const MAX_MEDICATION_LENGTH = 200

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

// Public feature probe with no user data: cache once per page load so a dashboard
// with many appointment cards issues a single status request instead of one per card.
// Only a successful enabled result is cached; failures and disabled/503 responses are
// never cached so a slow backend start does not hide the panel until a hard reload.
let cachedAiStatus = null
let pendingAiStatus = null

export const getSharedAiStatus = () => {
  if (cachedAiStatus) return Promise.resolve(cachedAiStatus)
  if (!pendingAiStatus) {
    pendingAiStatus = getAiStatus()
      .then((data) => {
        if (data?.enabled && data?.configured !== false) cachedAiStatus = data
        return data
      })
      .finally(() => {
        pendingAiStatus = null
      })
  }
  return pendingAiStatus
}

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

const encodeId = (id) => encodeURIComponent(String(id || '').trim())

export const summarizeConsultation = ({ appointmentId, notes, token } = {}) =>
  apiRequest(`/api/ai/consultations/${encodeId(appointmentId)}/summarize`, {
    method: 'POST',
    token,
    body: { notes: String(notes || '').trim().slice(0, MAX_SUMMARY_NOTES_LENGTH) }
  })

export const updateConsultationSummary = ({ id, updates, token } = {}) =>
  apiRequest(`/api/ai/consultation-summaries/${encodeId(id)}`, {
    method: 'PATCH',
    token,
    body: updates
  })

export const approveConsultationSummary = (id, token) =>
  apiRequest(`/api/ai/consultation-summaries/${encodeId(id)}/approve`, {
    method: 'POST',
    token
  })

export const discardConsultationSummary = (id, token) =>
  apiRequest(`/api/ai/consultation-summaries/${encodeId(id)}/discard`, {
    method: 'POST',
    token
  })

export const getConsultationSummary = (id, token) =>
  apiRequest(`/api/ai/consultation-summaries/${encodeId(id)}`, { token })

export const getApprovedConsultationSummary = (appointmentId, token) =>
  apiRequest(`/api/ai/consultations/${encodeId(appointmentId)}/summary`, { token })

export const getDoctorConsultationSummary = (appointmentId, token) =>
  apiRequest(`/api/ai/consultations/${encodeId(appointmentId)}/summary/doctor`, { token })

// Matches the backend summary patch allowlist and caps as client-side defense in depth.
export const normalizeSummaryDraft = (draft = {}) => {
  const cleanString = (value, max, allowEmpty = false) => {
    const text = typeof value === 'string' ? value.trim().slice(0, max) : ''
    return allowEmpty || text ? text : ''
  }

  const soapNote = {}
  for (const key of ['subjective', 'objective', 'assessment', 'plan']) {
    soapNote[key] = cleanString(draft.soapNote?.[key], MAX_SOAP_FIELD_LENGTH, true)
  }

  const cleanArray = (value, maxItems, maxLength) => {
    if (!Array.isArray(value)) return []
    return value
      .map((item) => cleanString(item, maxLength))
      .filter(Boolean)
      .slice(0, maxItems)
  }

  return {
    soapNote,
    patientSummary: cleanString(draft.patientSummary, MAX_PATIENT_SUMMARY_LENGTH),
    followUpInstructions: cleanArray(draft.followUpInstructions, MAX_FOLLOW_UP_ITEMS, MAX_FOLLOW_UP_LENGTH),
    medicationsMentioned: cleanArray(draft.medicationsMentioned, MAX_MEDICATION_ITEMS, MAX_MEDICATION_LENGTH)
  }
}
