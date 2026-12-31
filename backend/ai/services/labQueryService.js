import appointmentModel from '../../models/appointmentModel.js'
import userModel from '../../models/userModel.js'
import { AppError } from '../../utils/AppError.js'
import {
  generateLabAnswer,
  GROUNDING_FAILED_ANSWER,
  NOT_FOUND_ANSWER,
  sanitizeLabAnswer
} from '../genai/labAnswer.js'
import { recordAuditEvent } from './auditService.js'
import { redactConsultationNotes } from './redaction.js'
import { retrieveTopLabChunks } from './labRetrieval.js'

// Free Gemini tier may use prompts to improve Google products; use only fake data there.
export const askLabReports = async ({
  appointmentId,
  question,
  doctorProfile,
  session = {},
  provider,
  deps = {}
} = {}) => {
  const startedAt = Date.now()
  const auditTool = 'lab_document_ask'
  const baseAudit = {
    requestId: session.requestId,
    userId: session.userId,
    role: session.role || 'doctor',
    toolName: auditTool,
    // Question is passed under `notes`, which sanitizeForAudit fingerprints
    // as length + SHA-256. Never log excerpts, document text, or answers.
    args: { appointmentId, notes: question },
    resultSummary: {}
  }

  try {
    // Derive the doctor from the authenticated session's approved profile, and the
    // patient from a non-cancelled appointment belonging to that doctor.
    const appointment = await (deps.appointmentModel || appointmentModel)
      .findOne({
        _id: appointmentId,
        doctor: doctorProfile._id,
        status: { $ne: 'cancelled' }
      })
      .lean()

    if (!appointment) {
      throw new AppError(404, 'Appointment not found')
    }

    const patient = await (deps.userModel || userModel)
      .findById(appointment.patient)
      .select('name email phone address')
      .lean()

    // Best-effort PII redaction before any provider call (embedding or LLM);
    // lab numbers, units, reference ranges and dates survive unchanged.
    const redactedQuestion = redactConsultationNotes(question, { patient })

    const { chunks, scannedCount } = await retrieveTopLabChunks({
      patientId: appointment.patient,
      question: redactedQuestion,
      provider,
      deps
    })

    let result
    let attempts = 0
    if (!chunks.length) {
      result = { found: false, answer: NOT_FOUND_ANSWER, citations: [] }
    } else {
      const excerpts = chunks.map((chunk) => ({
        ...chunk,
        text: redactConsultationNotes(chunk.text, { patient })
      }))

      const generated = await generateLabAnswer({
        question: redactedQuestion,
        excerpts,
        provider
      })
      attempts = generated.attempts
      result = sanitizeLabAnswer(generated.data, chunks)
    }

    await (deps.recordAudit || recordAuditEvent)({
      ...baseAudit,
      phase: 'confirmed',
      status: 'ok',
      resultSummary: {
        found: result.found,
        citationCount: result.citations.length,
        groundingFailed: result.answer === GROUNDING_FAILED_ANSWER,
        retrievedChunkCount: chunks.length,
        scannedChunkCount: scannedCount,
        attempts
      },
      durationMs: Date.now() - startedAt
    })

    return result
  } catch (error) {
    const isClientError = error instanceof AppError &&
      error.statusCode >= 400 && error.statusCode < 500
    await (deps.recordAudit || recordAuditEvent)({
      ...baseAudit,
      phase: 'tool_call',
      status: isClientError ? 'validation_error' : 'error',
      errorMessage: error instanceof AppError ? error.message : 'Lab report query failed',
      durationMs: Date.now() - startedAt
    })
    throw error
  }
}
