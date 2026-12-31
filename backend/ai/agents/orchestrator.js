import { HARD_MAX_STEPS, getAiConfig } from '../config.js'
import { buildEmergencyResponse, detectEmergencyRedFlags } from '../genai/symptomTriage.js'
import { recordAuditEvent } from '../services/auditService.js'
import { createToolRegistry } from '../tools/registry.js'
import { buildPatientSystemPrompt, MEDICAL_DISCLAIMER } from './prompts.js'

const CONFIRMATION_REPLY =
  'I have prepared your request below. Please review the details carefully and click Confirm to proceed, or Cancel to discard.'

export const runPatientAgent = async ({
  message,
  history = [],
  session,
  provider,
  apiClient,
  getConfig = getAiConfig
}) => {
  const config = getConfig()
  const maxSteps = Math.min(Math.max(Number(config.maxSteps) || HARD_MAX_STEPS, 1), HARD_MAX_STEPS)

  // Deterministic emergency check before invoking LLM or any tool.
  const redFlags = detectEmergencyRedFlags(message)
  if (redFlags.length) {
    await recordAuditEvent({
      requestId: session.requestId,
      userId: session.userId,
      role: session.role,
      toolName: 'emergency_guard',
      phase: 'tool_call',
      status: 'blocked',
      step: 0,
      args: { symptoms: message },
      resultSummary: { emergency: true, redFlags },
      durationMs: 0
    })

    return buildEmergencyResponse({ requestId: session.requestId, flags: redFlags })
  }

  const registry = createToolRegistry({
    role: session.role,
    apiClient,
    getConfig
  })
  const declarations = registry.getDeclarations()
  const systemPrompt = buildPatientSystemPrompt({ clinic: config.clinic })

  // History has already been restricted to { role: 'user' | 'assistant', text } by validation.
  const messages = [
    ...history.map((item) => ({ role: item.role, text: item.text })),
    { role: 'user', text: message }
  ]

  for (let step = 1; step <= maxSteps; step += 1) {
    const response = await provider.generate({
      systemPrompt,
      messages,
      tools: declarations,
      temperature: 0.2
    })

    const toolCalls = Array.isArray(response?.toolCalls) ? response.toolCalls : []

    if (!toolCalls.length) {
      return {
        type: 'message',
        reply: response?.text || 'How can I help you find a doctor or manage your appointments?',
        disclaimer: MEDICAL_DISCLAIMER,
        stepsUsed: step,
        maxStepsReached: false,
        requestId: session.requestId
      }
    }

    messages.push({
      role: 'assistant',
      text: response.text || '',
      toolCalls,
      rawModelParts: response.rawModelParts
    })

    const toolResults = []
    for (const call of toolCalls) {
      const outcome = await registry.executeTool({
        name: call.name,
        args: call.args,
        session,
        step
      })

      // Never execute book/cancel inside the orchestrator loop; stop at the confirmation card.
      if (outcome.ok && outcome.mode === 'write_confirm' && outcome.result?.confirmationRequired) {
        return {
          type: 'confirmation_required',
          reply: response.text || CONFIRMATION_REPLY,
          confirmation: outcome.result.confirmation,
          disclaimer: MEDICAL_DISCLAIMER,
          stepsUsed: step,
          maxStepsReached: false,
          requestId: session.requestId
        }
      }

      toolResults.push({
        id: call.id,
        name: call.name,
        result: outcome.ok ? outcome.result : { error: outcome.error }
      })
    }

    messages.push({
      role: 'tool',
      toolResults
    })
  }

  return {
    type: 'message',
    reply:
      'I reached the maximum number of lookup steps for this request. Please try asking a more specific question, such as a speciality or preferred date.',
    disclaimer: MEDICAL_DISCLAIMER,
    stepsUsed: maxSteps,
    maxStepsReached: true,
    requestId: session.requestId
  }
}
