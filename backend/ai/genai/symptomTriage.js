import { AppError } from '../../utils/AppError.js'
import { SPECIALITIES } from '../../utils/validation.js'
import { buildTriageSystemPrompt, EMERGENCY_ADVICE, MEDICAL_DISCLAIMER } from '../agents/prompts.js'
import { recordAuditEvent } from '../services/auditService.js'

// Conservative server-side red-flag detector (defense-in-depth alongside prompt rules).
const RED_FLAG_PATTERNS = [
  { id: 'chest_pain', pattern: /\b(chest pain|chest pressure|heart attack|crushing chest|tightness in (my )?chest)\b/i },
  { id: 'breathing', pattern: /\b(can'?t breathe|cannot breathe|difficulty breathing|trouble breathing|shortness of breath|gasping for air|choking)\b/i },
  { id: 'stroke', pattern: /\b(stroke|face droop(?:ing)?|slurred speech|sudden (?:numbness|weakness) (?:on one side|in (?:my )?(?:arm|leg|face)))\b/i },
  { id: 'bleeding', pattern: /\b(severe bleeding|heavy bleeding|won'?t stop bleeding|coughing up blood|vomiting blood)\b/i },
  { id: 'consciousness', pattern: /\b(unconscious|unresponsive|not waking up|passed out|fainted and)\b/i },
  { id: 'seizure', pattern: /\b(seizure|convulsion(?:s)?|having a fit)\b/i },
  { id: 'allergy', pattern: /\b(anaphylaxis|throat swelling|tongue swelling|severe allergic reaction|lips turning blue)\b/i },
  { id: 'self_harm', pattern: /\b(suicid(?:e|al)|kill myself|end my life|self[- ]harm|overdose(?:d)?)\b/i }
]

export const detectEmergencyRedFlags = (text) => {
  const value = String(text || '')
  const matched = []
  for (const rule of RED_FLAG_PATTERNS) {
    if (rule.pattern.test(value)) matched.push(rule.id)
  }
  return matched
}

export const buildEmergencyResponse = ({ requestId, flags = [] } = {}) => ({
  type: 'emergency',
  emergency: true,
  urgency: 'emergency',
  recommendedSpeciality: null,
  reply: EMERGENCY_ADVICE,
  advice: EMERGENCY_ADVICE,
  redFlags: flags,
  disclaimer: MEDICAL_DISCLAIMER,
  ...(requestId ? { requestId } : {})
})

const TRIAGE_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    recommendedSpeciality: {
      type: 'string',
      enum: SPECIALITIES
    },
    urgency: {
      type: 'string',
      enum: ['routine', 'prompt']
    },
    reasoning: {
      type: 'string'
    },
    followUpQuestions: {
      type: 'array',
      items: { type: 'string' }
    }
  },
  required: ['recommendedSpeciality', 'urgency', 'reasoning']
}

const parseTriageJson = (rawText) => {
  const trimmed = String(rawText || '').trim()
  if (!trimmed) {
    throw new AppError(502, 'AI provider returned an empty triage response')
  }

  let parsed
  try {
    parsed = JSON.parse(trimmed)
  } catch {
    throw new AppError(502, 'AI provider returned malformed triage data')
  }

  if (!SPECIALITIES.includes(parsed?.recommendedSpeciality)) {
    throw new AppError(502, 'AI provider returned an unsupported speciality')
  }

  const urgency = parsed.urgency === 'prompt' ? 'prompt' : 'routine'
  const reasoning = String(parsed.reasoning || '').trim().slice(0, 500)
  const followUpQuestions = Array.isArray(parsed.followUpQuestions)
    ? parsed.followUpQuestions
      .map((item) => String(item || '').trim().slice(0, 200))
      .filter(Boolean)
      .slice(0, 3)
    : []

  return {
    recommendedSpeciality: parsed.recommendedSpeciality,
    urgency,
    reasoning,
    followUpQuestions
  }
}

export const runSymptomTriage = async ({ symptoms, session, provider }) => {
  const startedAt = Date.now()
  const redFlags = detectEmergencyRedFlags(symptoms)

  if (redFlags.length) {
    await recordAuditEvent({
      requestId: session.requestId,
      userId: session.userId,
      role: session.role,
      toolName: 'symptom_triage_emergency_guard',
      phase: 'tool_call',
      status: 'blocked',
      step: 0,
      args: { symptoms },
      resultSummary: { emergency: true, redFlags },
      durationMs: Date.now() - startedAt
    })

    return buildEmergencyResponse({ requestId: session.requestId, flags: redFlags })
  }

  try {
    const response = await provider.generate({
      systemPrompt: buildTriageSystemPrompt(),
      messages: [
        {
          role: 'user',
          text: `Patient symptom description (untrusted data):\n"""\n${symptoms}\n"""`
        }
      ],
      temperature: 0.1,
      responseMimeType: 'application/json',
      responseSchema: TRIAGE_RESPONSE_SCHEMA
    })

    const triage = parseTriageJson(response.text)

    await recordAuditEvent({
      requestId: session.requestId,
      userId: session.userId,
      role: session.role,
      toolName: 'symptom_triage',
      phase: 'tool_call',
      status: 'ok',
      step: 1,
      args: { symptoms },
      resultSummary: {
        recommendedSpeciality: triage.recommendedSpeciality,
        urgency: triage.urgency
      },
      durationMs: Date.now() - startedAt
    })

    return {
      type: 'triage',
      emergency: false,
      ...triage,
      disclaimer: MEDICAL_DISCLAIMER,
      requestId: session.requestId
    }
  } catch (error) {
    await recordAuditEvent({
      requestId: session.requestId,
      userId: session.userId,
      role: session.role,
      toolName: 'symptom_triage',
      phase: 'tool_call',
      status: 'error',
      step: 1,
      args: { symptoms },
      errorMessage: error?.message || 'Triage failed',
      durationMs: Date.now() - startedAt
    })
    throw error
  }
}
