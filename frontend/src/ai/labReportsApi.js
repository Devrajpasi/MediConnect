import { apiRequest } from '../context/AppContext'

// Matches backend ai/middlewares/labValidation.js and ai/genai/labAnswer.js caps/messages.
export const MAX_LAB_FILE_BYTES = 5 * 1024 * 1024
export const MAX_LAB_QUESTION_LENGTH = 500
export const NOT_FOUND_ANSWER = "not found in this patient's uploaded records"
export const GROUNDING_FAILED_ANSWER =
  'I could not verify these values in the report; please check the original document'
export const LAB_CONSENT_TEXT =
  'Doctors you have an appointment with can ask questions about these reports. Deleting a report removes it. Use only fake data in this demo.'

const encodeId = (id) => encodeURIComponent(String(id || '').trim())

export const getLabDocuments = (token) =>
  apiRequest('/api/ai/lab-documents', { token })

// apiRequest already detects FormData and skips Content-Type, letting the
// browser set the multipart boundary. No manual header is added here.
export const uploadLabDocument = (file, token) => {
  const formData = new FormData()
  formData.append('file', file)
  return apiRequest('/api/ai/lab-documents', {
    method: 'POST',
    token,
    body: formData
  })
}

export const deleteLabDocument = (id, token) =>
  apiRequest(`/api/ai/lab-documents/${encodeId(id)}`, {
    method: 'DELETE',
    token
  })

export const askLabReports = ({ appointmentId, question, token } = {}) => {
  const cleanQuestion = typeof question === 'string'
    ? question.trim().slice(0, MAX_LAB_QUESTION_LENGTH)
    : ''
  return apiRequest(`/api/ai/consultations/${encodeId(appointmentId)}/lab-ask`, {
    method: 'POST',
    token,
    body: { question: cleanQuestion }
  })
}

const errorDetails = (error) =>
  Array.isArray(error?.details)
    ? error.details.map((item) => item?.message).filter(Boolean).join(' ')
    : ''

export const describeLabError = (error, { notFoundMessage } = {}) => {
  const status = error?.status
  if (status === 400) {
    // Includes backend messages for scanned PDFs, page/doc limits and bad questions.
    return [error.message, errorDetails(error)].filter(Boolean).join(' ')
  }
  if (status === 404) {
    return notFoundMessage || error.message || 'The requested item was not found.'
  }
  if (status === 413) {
    return 'Lab report PDF must be 5 MB or smaller.'
  }
  if (status === 429) {
    return 'Too many AI requests. Please wait a moment and try again.'
  }
  if (status === 502) {
    return 'The AI service returned an invalid response. Please try again.'
  }
  if (status === 503) {
    return 'The AI assistant is temporarily unavailable. Please try again later.'
  }
  if (status === 401 || status === 403) {
    return 'Your session has changed. Please log in again to use lab reports.'
  }
  return error?.message || 'Something went wrong. Please try again.'
}
