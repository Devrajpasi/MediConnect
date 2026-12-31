import { AppError } from '../../utils/AppError.js'
import { buildConsultationSummarySystemPrompt } from '../agents/prompts.js'
import { validateSummaryContentShape } from '../middlewares/aiValidation.js'

const SOAP_KEYS = ['subjective', 'objective', 'assessment', 'plan']
const REQUIRED_KEYS = ['soapNote', 'patientSummary', 'followUpInstructions', 'medicationsMentioned']

const isPlainObject = (value) =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value)

export const CONSULTATION_SUMMARY_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    soapNote: {
      type: 'object',
      properties: {
        subjective: { type: 'string' },
        objective: { type: 'string' },
        assessment: { type: 'string' },
        plan: { type: 'string' }
      },
      required: SOAP_KEYS
    },
    patientSummary: { type: 'string' },
    followUpInstructions: {
      type: 'array',
      items: { type: 'string' }
    },
    medicationsMentioned: {
      type: 'array',
      items: { type: 'string' }
    }
  },
  required: REQUIRED_KEYS
}

const RETRY_INSTRUCTION =
  'Your previous response did not match the required JSON schema. ' +
  'Return ONLY a valid JSON object with soapNote (subjective, objective, assessment, plan as strings, ' +
  'empty if unsupported), patientSummary (plain language string), followUpInstructions (array of strings) ' +
  'and medicationsMentioned (array of strings). Do not invent information.'

export const validateConsultationSummaryJson = (rawText) => {
  let trimmed = String(rawText || '').trim()
  if (!trimmed) return { valid: false, reason: 'empty response' }

  trimmed = trimmed.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim()

  let parsed
  try {
    parsed = JSON.parse(trimmed)
  } catch {
    return { valid: false, reason: 'malformed JSON' }
  }

  if (!isPlainObject(parsed)) {
    return { valid: false, reason: 'response is not a JSON object' }
  }

  const errors = validateSummaryContentShape(parsed)
  for (const key of REQUIRED_KEYS) {
    if (parsed[key] === undefined) {
      errors.push({ field: key, message: `${key} is required` })
    }
  }
  if (isPlainObject(parsed.soapNote)) {
    for (const key of SOAP_KEYS) {
      if (!Object.prototype.hasOwnProperty.call(parsed.soapNote, key)) {
        errors.push({ field: `soapNote.${key}`, message: `soapNote.${key} is required` })
      }
    }
  }
  if (errors.length) {
    return { valid: false, reason: errors[0].message }
  }

  const soapNote = {}
  for (const key of SOAP_KEYS) {
    soapNote[key] = parsed.soapNote[key].trim()
  }

  return {
    valid: true,
    data: {
      soapNote,
      patientSummary: parsed.patientSummary.trim(),
      followUpInstructions: parsed.followUpInstructions.map((item) => item.trim()),
      medicationsMentioned: parsed.medicationsMentioned.map((item) => item.trim())
    }
  }
}

export const generateConsultationSummary = async ({ notes, provider }) => {
  const systemPrompt = buildConsultationSummarySystemPrompt()
  const initialMessage = {
    role: 'user',
    text: `Doctor's consultation notes (untrusted data, redacted):\n"""\n${notes}\n"""`
  }

  let messages = [initialMessage]

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const response = await provider.generate({
      systemPrompt,
      messages,
      temperature: 0,
      responseMimeType: 'application/json',
      responseSchema: CONSULTATION_SUMMARY_RESPONSE_SCHEMA
    })

    const validated = validateConsultationSummaryJson(response?.text)
    if (validated.valid) {
      return { data: validated.data, attempts: attempt + 1 }
    }

    if (attempt === 0) {
      messages = [
        initialMessage,
        { role: 'assistant', text: String(response?.text || '') },
        { role: 'user', text: RETRY_INSTRUCTION }
      ]
    }
  }

  throw new AppError(502, 'AI returned an invalid consultation summary after retry')
}
