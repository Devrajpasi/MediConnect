import { AppError } from '../../utils/AppError.js'
import { recordAuditEvent } from '../services/auditService.js'
import { createApiClient } from './apiClient.js'
import { buildPatientTools } from './patientTools.js'

const FORBIDDEN_IDENTITY_KEYS = new Set([
  'userid',
  'user_id',
  'patientid',
  'patient_id',
  'patient',
  'role',
  'token',
  'authorization',
  'baseurl',
  'base_url',
  'apiurl',
  'api_url'
])

// Strictly strip forbidden identity/routing keys and any key not declared in the tool schema.
export const sanitizeToolArgs = (tool, rawArgs = {}) => {
  const input = rawArgs && typeof rawArgs === 'object' && !Array.isArray(rawArgs) ? rawArgs : {}
  const allowedKeys = new Set(Object.keys(tool?.parameters?.properties || {}))

  const clean = {}
  const strippedKeys = []

  for (const [key, value] of Object.entries(input)) {
    if (FORBIDDEN_IDENTITY_KEYS.has(key.toLowerCase()) || !allowedKeys.has(key)) {
      strippedKeys.push(key)
      continue
    }
    clean[key] = value
  }

  return { clean, strippedKeys }
}

const summarizeResult = (result) => {
  if (!result || typeof result !== 'object') return {}
  if (result.confirmationRequired && result.confirmation) {
    return {
      confirmationRequired: true,
      confirmationId: String(result.confirmation.id),
      action: result.confirmation.action
    }
  }
  if (Array.isArray(result.doctors)) return { doctorsCount: result.doctors.length, total: result.total }
  if (Array.isArray(result.availableSlots)) return { availableSlotsCount: result.availableSlots.length, date: result.date }
  if (Array.isArray(result.appointments)) return { appointmentsCount: result.appointments.length }
  if (Array.isArray(result.specialities)) return { specialitiesCount: result.specialities.length }
  if (result.doctor?.id) return { doctorId: result.doctor.id, available: result.doctor.available }
  return { ok: true }
}

export const createToolRegistry = ({
  role,
  apiClient = createApiClient(),
  getConfig
} = {}) => {
  // MVP scope: patient assistant only. Doctor/admin toolsets come later.
  const tools = role === 'patient' ? buildPatientTools({ apiClient, getConfig }) : []
  const toolMap = new Map(tools.map((tool) => [tool.name, tool]))

  const getDeclarations = () =>
    tools.map(({ name, description, parameters }) => ({ name, description, parameters }))

  const executeTool = async ({ name, args, session, step = 0 }) => {
    const startedAt = Date.now()
    const tool = toolMap.get(name)

    if (!tool) {
      await recordAuditEvent({
        requestId: session.requestId,
        userId: session.userId,
        role: session.role,
        toolName: name || 'unknown',
        phase: 'tool_call',
        status: 'blocked',
        step,
        args,
        errorMessage: 'Tool is not allowed for this role',
        durationMs: Date.now() - startedAt
      })
      return {
        ok: false,
        error: `Tool "${name}" is not available`,
        statusCode: 403
      }
    }

    const { clean, strippedKeys } = sanitizeToolArgs(tool, args)

    try {
      const result = await tool.execute(clean, session)
      const isConfirmation = tool.mode === 'write_confirm' && result?.confirmationRequired

      await recordAuditEvent({
        requestId: session.requestId,
        userId: session.userId,
        role: session.role,
        toolName: tool.name,
        phase: isConfirmation ? 'confirmation_requested' : 'tool_call',
        status: 'ok',
        step,
        args: strippedKeys.length ? { ...clean, _strippedKeys: strippedKeys } : clean,
        resultSummary: summarizeResult(result),
        durationMs: Date.now() - startedAt
      })

      return {
        ok: true,
        mode: tool.mode,
        result
      }
    } catch (error) {
      const isValidation = error instanceof AppError && error.statusCode >= 400 && error.statusCode < 500
      await recordAuditEvent({
        requestId: session.requestId,
        userId: session.userId,
        role: session.role,
        toolName: tool.name,
        phase: 'tool_call',
        status: isValidation ? 'validation_error' : 'error',
        step,
        args: strippedKeys.length ? { ...clean, _strippedKeys: strippedKeys } : clean,
        errorMessage: error?.message || 'Tool execution failed',
        durationMs: Date.now() - startedAt
      })

      return {
        ok: false,
        error: error?.isOperational ? error.message : 'Unable to complete that lookup right now',
        statusCode: error?.statusCode || 500
      }
    }
  }

  return {
    getDeclarations,
    executeTool
  }
}
