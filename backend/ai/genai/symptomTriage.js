import { AppError } from '../../utils/AppError.js'
import { SPECIALITIES } from '../../utils/validation.js'
import { buildTriageSystemPrompt, EMERGENCY_ADVICE, MEDICAL_DISCLAIMER } from '../agents/prompts.js'
import { recordAuditEvent } from '../services/auditService.js'

// Conservative server-side red-flag detector (defense-in-depth alongside prompt rules).
// Covers English plus common Hinglish (romanized) and Devanagari emergency phrases.
// Note: JS \b word boundaries do not work reliably for Devanagari, so those use substring regexes.
const RED_FLAG_PATTERNS = [
  {
    id: 'chest_pain',
    patterns: [
      /\b(chest pain|chest pressure|heart attack|crushing chest|tightness in (?:my )?chest)\b/i,
      /\b(seene mein dard|seene me dard|sine mein dard|sine me dard|chhati mein dard|chhati me dard|dil ka daura|chaati mein dard|chaati me dard)\b/i,
      /सीने में दर्द|छाती में दर्द|दिल का दौरा/
    ]
  },
  {
    id: 'breathing',
    patterns: [
      /\b(can'?t breathe|cannot breathe|difficulty breathing|trouble breathing|shortness of breath|gasping for air|choking)\b/i,
      /\b(saans lene mein takleef|saans lene me takleef|saans nahi aa rahi|saans nahi aa raha|saans phool rahi|dum ghut raha|saans ruk rahi)\b/i,
      /सांस लेने में तकलीफ|सांस नहीं आ रही|सांस फूल रही|दम घुट रहा/
    ]
  },
  {
    id: 'stroke',
    patterns: [
      /\b(stroke|face droop(?:ing)?|slurred speech|sudden (?:numbness|weakness) (?:on one side|in (?:my )?(?:arm|leg|face)))\b/i,
      /\b(lakwa|falij|faliq|chehra tedha|chehra tircha|bolne mein dikkat|bolne me dikkat|ek taraf kamzori|haath pair sunn)\b/i,
      /लकवा|चेहरा टेढ़ा|बोलने में दिक्कत|एक तरफ कमजोरी/
    ]
  },
  {
    id: 'bleeding',
    patterns: [
      /\b(severe bleeding|heavy bleeding|won'?t stop bleeding|coughing up blood|vomiting blood)\b/i,
      /\b(bahut khoon beh raha|khoon nahi ruk raha|khoon ki ulti|khansi mein khoon|tez khoon beh raha)\b/i,
      /बहुत खून बह रहा|खून नहीं रुक रहा|खून की उल्टी|खांसी में खून/
    ]
  },
  {
    id: 'consciousness',
    patterns: [
      /\b(unconscious|unresponsive|not waking up|passed out|fainted and)\b/i,
      /\b(behosh|be-hosh|hosh nahi|hosh mein nahi|uth nahi raha|uth nahi rahi)\b/i,
      /बेहोश|होश नहीं|उठ नहीं रहा|उठ नहीं रही/
    ]
  },
  {
    id: 'seizure',
    patterns: [
      /\b(seizure|convulsion(?:s)?|having a fit)\b/i,
      /\b(mirgi|daura pad raha|jhatke aa rahe)\b/i,
      /मिर्गी|दौरा पड़ रहा|झटके आ रहे/
    ]
  },
  {
    id: 'allergy',
    patterns: [
      /\b(anaphylaxis|throat swelling|tongue swelling|severe allergic reaction|lips turning blue)\b/i,
      /\b(gala suj raha|gale mein sujan|hoth neele pad rahe)\b/i,
      /गला सूज रहा|गले में सूजन|होंठ नीले/
    ]
  },
  {
    id: 'self_harm',
    patterns: [
      /\b(suicid(?:e|al)|kill myself|end my life|self[- ]harm|overdose(?:d)?)\b/i,
      /\b(khudkushi|aatmahatya|atmahatya|marna chahta|marna chahti|apni jaan lena|zahar kha liya|zeher kha liya)\b/i,
      /खुदकुशी|आत्महत्या|मरना चाहता|मरना चाहती|अपनी जान लेना|ज़हर खा लिया|जहर खा लिया/
    ]
  }
]

export const detectEmergencyRedFlags = (text) => {
  const value = String(text || '')
  const matched = []
  for (const rule of RED_FLAG_PATTERNS) {
    if (rule.patterns.some((pattern) => pattern.test(value))) {
      matched.push(rule.id)
    }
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
