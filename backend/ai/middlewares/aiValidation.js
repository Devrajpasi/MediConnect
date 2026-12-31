import mongoose from 'mongoose'
import { AppError } from '../../utils/AppError.js'

export const MAX_MESSAGE_LENGTH = 1000
export const MAX_HISTORY_MESSAGES = 12
export const MAX_HISTORY_TEXT_LENGTH = 2000
export const MAX_SYMPTOMS_LENGTH = 1000
export const MAX_SUMMARY_NOTES_LENGTH = 6000
export const MAX_SOAP_FIELD_LENGTH = 2000
export const MAX_PATIENT_SUMMARY_LENGTH = 1500
export const MAX_FOLLOW_UP_ITEMS = 10
export const MAX_FOLLOW_UP_LENGTH = 300
export const MAX_MEDICATION_ITEMS = 10
export const MAX_MEDICATION_LENGTH = 200

const ALLOWED_HISTORY_ROLES = new Set(['user', 'assistant'])
const ALLOWED_HISTORY_KEYS = new Set(['role', 'text'])
const SOAP_KEYS = ['subjective', 'objective', 'assessment', 'plan']
const SUMMARY_PATCH_KEYS = new Set([
  'soapNote',
  'patientSummary',
  'followUpInstructions',
  'medicationsMentioned'
])

const isPlainObject = (value) =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value)

const validateStringField = (value, { field, max, allowEmpty = false }) => {
  if (typeof value !== 'string') {
    return { field, message: `${field} must be a string` }
  }
  const text = value.trim()
  if (!allowEmpty && !text) {
    return { field, message: `${field} cannot be empty` }
  }
  if (text.length > max) {
    return { field, message: `${field} must be under ${max} characters` }
  }
  return null
}

const validateStringArray = (value, { field, maxItems, maxItemLength }) => {
  if (!Array.isArray(value)) {
    return { field, message: `${field} must be an array of strings` }
  }
  if (value.length > maxItems) {
    return { field, message: `${field} cannot exceed ${maxItems} items` }
  }
  for (let index = 0; index < value.length; index += 1) {
    const error = validateStringField(value[index], {
      field: `${field}[${index}]`,
      max: maxItemLength
    })
    if (error) return error
  }
  return null
}

const validateSoapNote = (soapNote, { requireAll = false } = {}) => {
  if (!isPlainObject(soapNote)) {
    return { field: 'soapNote', message: 'soapNote must be an object' }
  }
  const keys = Object.keys(soapNote)
  const extraKeys = keys.filter((key) => !SOAP_KEYS.includes(key))
  if (extraKeys.length) {
    return { field: 'soapNote', message: `Unsupported soapNote fields: ${extraKeys.join(', ')}` }
  }
  if (requireAll && SOAP_KEYS.some((key) => !Object.prototype.hasOwnProperty.call(soapNote, key))) {
    return { field: 'soapNote', message: 'soapNote must include subjective, objective, assessment and plan' }
  }
  for (const key of keys) {
    const error = validateStringField(soapNote[key], {
      field: `soapNote.${key}`,
      max: MAX_SOAP_FIELD_LENGTH,
      allowEmpty: true
    })
    if (error) return error
  }
  return null
}

// Shared caps for LLM output validation and doctor draft edits.
export const validateSummaryContentShape = (value) => {
  const errors = []
  if (!isPlainObject(value)) return [{ field: 'body', message: 'Summary must be a JSON object' }]

  const extraKeys = Object.keys(value).filter((key) => !SUMMARY_PATCH_KEYS.has(key))
  if (extraKeys.length) {
    errors.push({ field: 'body', message: `Unsupported summary fields: ${extraKeys.join(', ')}` })
  }

  if (value.soapNote !== undefined) {
    const error = validateSoapNote(value.soapNote)
    if (error) errors.push(error)
  }
  if (value.patientSummary !== undefined) {
    const error = validateStringField(value.patientSummary, {
      field: 'patientSummary',
      max: MAX_PATIENT_SUMMARY_LENGTH
    })
    if (error) errors.push(error)
  }
  if (value.followUpInstructions !== undefined) {
    const error = validateStringArray(value.followUpInstructions, {
      field: 'followUpInstructions',
      maxItems: MAX_FOLLOW_UP_ITEMS,
      maxItemLength: MAX_FOLLOW_UP_LENGTH
    })
    if (error) errors.push(error)
  }
  if (value.medicationsMentioned !== undefined) {
    const error = validateStringArray(value.medicationsMentioned, {
      field: 'medicationsMentioned',
      maxItems: MAX_MEDICATION_ITEMS,
      maxItemLength: MAX_MEDICATION_LENGTH
    })
    if (error) errors.push(error)
  }

  return errors
}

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

export const validateObjectIdParam = (paramName = 'id', label = 'identifier') => (req, res, next) => {
  const id = String(req.params[paramName] || '').trim()
  if (!mongoose.Types.ObjectId.isValid(id)) {
    return next(new AppError(400, `Invalid ${label}`))
  }
  next()
}

export const validateConfirmationIdParam = (req, res, next) =>
  validateObjectIdParam('id', 'confirmation identifier')(req, res, next)

export const validateSummaryNotesBody = (req, res, next) => {
  if (!isPlainObject(req.body)) {
    return next(new AppError(400, 'Request body must be a JSON object'))
  }

  const extraKeys = Object.keys(req.body).filter((key) => key !== 'notes')
  if (extraKeys.length) {
    return next(new AppError(400, 'Invalid summary request',
      extraKeys.map((field) => ({ field, message: 'Unsupported field' }))))
  }

  const notes = typeof req.body.notes === 'string' ? req.body.notes.trim() : ''
  if (!notes) {
    return next(new AppError(400, 'Enter consultation notes to summarize', [
      { field: 'notes', message: 'Notes are required' }
    ]))
  }
  if (notes.length > MAX_SUMMARY_NOTES_LENGTH) {
    return next(new AppError(400, `Notes must be under ${MAX_SUMMARY_NOTES_LENGTH} characters`, [
      { field: 'notes', message: `Keep notes under ${MAX_SUMMARY_NOTES_LENGTH} characters` }
    ]))
  }

  req.validatedAiBody = { notes }
  next()
}

export const validateSummaryPatchBody = (req, res, next) => {
  if (!isPlainObject(req.body)) {
    return next(new AppError(400, 'Request body must be a JSON object'))
  }

  const errors = validateSummaryContentShape(req.body)
  if (!Object.keys(req.body).length) {
    errors.push({ field: 'body', message: 'Provide at least one draft field to update' })
  }
  if (errors.length) {
    return next(new AppError(400, 'Invalid summary update', errors))
  }

  const updates = {}
  if (req.body.soapNote !== undefined) {
    updates.soapNote = {}
    for (const key of Object.keys(req.body.soapNote)) {
      updates.soapNote[key] = req.body.soapNote[key].trim()
    }
  }
  if (req.body.patientSummary !== undefined) {
    updates.patientSummary = req.body.patientSummary.trim()
  }
  if (req.body.followUpInstructions !== undefined) {
    updates.followUpInstructions = req.body.followUpInstructions.map((item) => item.trim())
  }
  if (req.body.medicationsMentioned !== undefined) {
    updates.medicationsMentioned = req.body.medicationsMentioned.map((item) => item.trim())
  }

  req.validatedAiBody = { updates }
  next()
}

