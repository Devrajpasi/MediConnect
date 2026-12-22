import { redactString } from './auditService.js'

const escapeRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const addressValues = (address = {}) => [
  address.line1,
  address.line2,
  address.city,
  address.state,
  address.pincode
]

const nameVariants = (name) => {
  const full = String(name || '').trim()
  if (!full) return []
  const withoutTitle = full.replace(/^(?:Dr\.?|Mr\.?|Ms\.?|Mrs\.?)\s+/i, '').trim()
  const variants = [full, withoutTitle]
  for (const part of withoutTitle.split(/\s+/)) {
    if (part.length >= 4) variants.push(part)
  }
  if (withoutTitle.includes(' ')) {
    const last = withoutTitle.split(/\s+/).slice(-1)[0]
    if (last.length >= 4) variants.push(`Dr. ${last}`)
  }
  return variants
}

const replaceAll = (text, value, replacement, wordBoundary = false) => {
  const clean = String(value || '').trim()
  if (clean.length < 3) return text
  const pattern = wordBoundary
    ? new RegExp(`\\b${escapeRegex(clean)}\\b`, 'gi')
    : new RegExp(escapeRegex(clean), 'gi')
  return text.replace(pattern, replacement)
}

// Best-effort PII redaction before sending doctor notes to the LLM.
// Redaction cannot guarantee that every possible identifier in free text is caught,
// so notes are also only ever stored as a length + SHA-256 fingerprint in audit logs,
// and raw LLM output text is never written to logs.
export const redactConsultationNotes = (notes, { patient, doctor, doctorProfile } = {}) => {
  let text = redactString(String(notes ?? ''), 10000)

  text = text.replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[REDACTED_EMAIL]')
  text = text.replace(
    /(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{3}\)?[\s.-]?)\d{3}[\s.-]?\d{4}\b/g,
    '[REDACTED_PHONE]'
  )
  text = text.replace(/\b\d{10,13}\b/g, '[REDACTED_PHONE]')

  const exactValues = []
  const names = []
  for (const record of [patient, doctor, doctorProfile]) {
    if (!record) continue
    names.push(...nameVariants(record.name))
    exactValues.push(record.email, record.phone, ...addressValues(record.address))
  }

  const uniqueNames = [...new Set(names.map((value) => String(value).trim()).filter((v) => v.length >= 3))]
    .sort((a, b) => b.length - a.length)
  for (const name of uniqueNames) {
    text = replaceAll(text, name, '[REDACTED_NAME]', true)
  }

  const uniqueExact = [...new Set(exactValues.map((value) => String(value || '').trim()).filter((v) => v.length >= 3))]
    .sort((a, b) => b.length - a.length)
  for (const value of uniqueExact) {
    text = replaceAll(text, value, '[REDACTED_ADDRESS]')
  }

  text = text.replace(
    /\b\d{1,5}\s+[A-Za-z0-9.'-]+(?:\s+[A-Za-z0-9.'-]+){0,4}\s+(?:Street|St\.?|Avenue|Ave\.?|Road|Rd\.?|Lane|Ln\.?|Drive|Dr\.?|Boulevard|Blvd\.?|Suite|Flat|Apartment|Apt\.?)\b/gi,
    '[REDACTED_ADDRESS]'
  )

  return text
}
