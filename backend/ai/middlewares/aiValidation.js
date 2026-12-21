import mongoose from 'mongoose'
import { AppError } from '../../utils/AppError.js'

export const MAX_MESSAGE_LENGTH = 1000
export const MAX_HISTORY_MESSAGES = 12
export const MAX_HISTORY_TEXT_LENGTH = 2000
export const MAX_SYMPTOMS_LENGTH = 1000

const ALLOWED_HISTORY_ROLES = new Set(['user', 'assistant'])
const ALLOWED_HISTORY_KEYS = new Set(['role', 'text'])

const isPlainObject = (value) =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value)

export const validateChatBody = (req, res, next) => {
  if (!isPlainObject(req.body)) {
    return next(new AppError(400, 'Request body must be a JSON object'))
  }

  const errors = []
  const rawMessage = req.body.message
  const message = typeof rawMessage === 'string' ? rawMessage.trim() : ''

  if (!message) {
    errors.push({ field: 'message', message: 'Enter a message to send' })
  } else if (message.length > MAX_MESSAGE_LENGTH) {
    errors.push({ field: 'message', message: `Message must be under ${MAX_MESSAGE_LENGTH} characters` })
  }

  const cleanHistory = []
  if (req.body.history !== undefined) {
    if (!Array.isArray(req.body.history)) {
      errors.push({ field: 'history', message: 'History must be an array' })
    } else if (req.body.history.length > MAX_HISTORY_MESSAGES) {
      errors.push({
        field: 'history',
        message: `History cannot exceed ${MAX_HISTORY_MESSAGES} messages`
      })
    } else {
      req.body.history.forEach((entry, index) => {
        if (!isPlainObject(entry)) {
          errors.push({ field: `history[${index}]`, message: 'Each history entry must be an object' })
          return
        }

        const extraKeys = Object.keys(entry).filter((key) => !ALLOWED_HISTORY_KEYS.has(key))
        if (extraKeys.length) {
          errors.push({
            field: `history[${index}]`,
            message: `Unsupported history fields: ${extraKeys.join(', ')}`
          })
          return
        }

        if (!ALLOWED_HISTORY_ROLES.has(entry.role)) {
          errors.push({
            field: `history[${index}].role`,
            message: 'History role must be user or assistant'
          })
          return
        }

        const text = typeof entry.text === 'string' ? entry.text.trim() : ''
        if (!text || text.length > MAX_HISTORY_TEXT_LENGTH) {
          errors.push({
            field: `history[${index}].text`,
            message: `History text must be 1-${MAX_HISTORY_TEXT_LENGTH} characters`
          })
          return
        }

        cleanHistory.push({ role: entry.role, text })
      })
    }
  }

  if (errors.length) {
    return next(new AppError(400, 'Invalid chat request', errors))
  }

  req.validatedAiBody = {
    message,
    history: cleanHistory
  }
  next()
}

export const validateTriageBody = (req, res, next) => {
  if (!isPlainObject(req.body)) {
    return next(new AppError(400, 'Request body must be a JSON object'))
  }

  const rawSymptoms = req.body.symptoms
  const symptoms = typeof rawSymptoms === 'string' ? rawSymptoms.trim() : ''

  if (!symptoms) {
    return next(new AppError(400, 'Describe your symptoms first', [
      { field: 'symptoms', message: 'Symptoms description is required' }
    ]))
  }
  if (symptoms.length > MAX_SYMPTOMS_LENGTH) {
    return next(new AppError(400, `Symptoms description must be under ${MAX_SYMPTOMS_LENGTH} characters`, [
      { field: 'symptoms', message: `Keep description under ${MAX_SYMPTOMS_LENGTH} characters` }
    ]))
  }

  req.validatedAiBody = { symptoms }
  next()
}

export const validateConfirmationIdParam = (req, res, next) => {
  const id = String(req.params.id || '').trim()
  if (!mongoose.Types.ObjectId.isValid(id)) {
    return next(new AppError(400, 'Invalid confirmation identifier'))
  }
  next()
}
