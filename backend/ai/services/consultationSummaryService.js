import appointmentModel from '../../models/appointmentModel.js'
import doctorModel from '../../models/doctorModel.js'
import userModel from '../../models/userModel.js'
import { AppError } from '../../utils/AppError.js'
import aiConsultationSummaryModel from '../models/aiConsultationSummaryModel.js'
import { generateConsultationSummary } from '../genai/consultationSummary.js'
import { recordAuditEvent } from './auditService.js'
import { redactConsultationNotes } from './redaction.js'

const isDuplicateKeyError = (error) => error?.code === 11000

const auditAction = async (session, {
  toolName,
  phase = 'tool_call',
  status,
  args = {},
  resultSummary = {},
  errorMessage = '',
  durationMs = 0
}) => {
  await recordAuditEvent({
    requestId: session.requestId,
    userId: session.userId,
    role: session.role,
    toolName,
    phase,
    status,
    step: 0,
    // Notes passed under the `notes` key are auto-fingerprinted by sanitizeForAudit.
    // Never pass LLM output text or redacted notes into audit arguments.
    args,
    resultSummary,
    errorMessage,
    durationMs
  })
}

const auditFailureStatus = (error) =>
  error instanceof AppError && error.statusCode >= 400 && error.statusCode < 500
    ? 'validation_error'
    : 'error'

export const serializeDoctorSummary = (doc) => ({
  id: doc._id,
  appointmentId: doc.appointment,
  doctorId: doc.doctor,
  patientId: doc.patient,
  status: doc.status,
  soapNote: {
    subjective: doc.soapNote?.subjective || '',
    objective: doc.soapNote?.objective || '',
    assessment: doc.soapNote?.assessment || '',
    plan: doc.soapNote?.plan || ''
  },
  patientSummary: doc.patientSummary || '',
  followUpInstructions: doc.followUpInstructions || [],
  medicationsMentioned: doc.medicationsMentioned || [],
  aiGenerated: doc.aiGenerated !== false,
  doctorEdited: Boolean(doc.doctorEdited),
  approvedAt: doc.approvedAt || null,
  createdAt: doc.createdAt
})

// Patient-visible projection: never includes the SOAP note or internal identifiers.
export const serializePatientSummary = (doc) => ({
  patientSummary: doc.patientSummary || '',
  followUpInstructions: doc.followUpInstructions || [],
  medicationsMentioned: doc.medicationsMentioned || []
})

const resolveDoctorProfileId = async (user) => {
  const profile = await doctorModel
    .findOne({ user: user._id, 'verification.status': 'approved' })
    .select('_id')
    .lean()
  return profile?._id || null
}

const assertDraftConflict = async ({ id, doctorId }) => {
  const existing = await aiConsultationSummaryModel
    .findOne({ _id: id, doctor: doctorId })
    .select('status')
    .lean()

  if (existing?.status === 'approved') {
    throw new AppError(409, 'This summary has already been approved and is final')
  }
  if (existing?.status === 'discarded') {
    throw new AppError(409, 'This summary has already been discarded')
  }
  throw new AppError(404, 'Summary not found')
}

export const summarizeConsultation = async ({
  appointmentId,
  notes,
  doctorProfile,
  doctorUser,
  session,
  provider
}) => {
  const startedAt = Date.now()
  const args = { appointmentId, notes }

  try {
    const appointment = await appointmentModel
      .findOne({ _id: appointmentId, doctor: doctorProfile._id })
      .lean()

    if (!appointment) throw new AppError(404, 'Appointment not found')
    if (appointment.status === 'cancelled') {
      throw new AppError(400, 'Cancelled appointments cannot be summarized')
    }
    if (new Date(appointment.slotStart) > new Date()) {
      throw new AppError(400, 'Notes can only be summarized after the appointment has started')
    }

    const alreadyApproved = await aiConsultationSummaryModel.exists({
      appointment: appointment._id,
      status: 'approved'
    })
    if (alreadyApproved) {
      throw new AppError(409, 'A summary has already been approved for this appointment')
    }

    const patientUser = await userModel
      .findById(appointment.patient)
      .select('name email phone address')
      .lean()

    const redactedNotes = redactConsultationNotes(notes, {
      patient: patientUser,
      doctor: doctorUser,
      doctorProfile
    })
    const { data, attempts } = await generateConsultationSummary({ notes: redactedNotes, provider })

    let draft
    try {
      draft = await aiConsultationSummaryModel.findOneAndUpdate(
        { appointment: appointment._id, doctor: doctorProfile._id, status: 'draft' },
        {
          $set: {
            patient: appointment.patient,
            soapNote: data.soapNote,
            patientSummary: data.patientSummary,
            followUpInstructions: data.followUpInstructions,
            medicationsMentioned: data.medicationsMentioned,
            aiGenerated: true,
            doctorEdited: false,
            approvedAt: null
          }
        },
        { returnDocument: 'after', upsert: true, runValidators: true, setDefaultsOnInsert: true }
      )
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        throw new AppError(409, 'A draft already exists for this appointment')
      }
      throw error
    }

    await auditAction(session, {
      toolName: 'consultation_summarize',
      status: 'ok',
      args,
      resultSummary: {
        summaryId: String(draft._id),
        appointmentId: String(appointment._id),
        status: draft.status,
        attempts,
        soapSectionsFilled: Object.keys(draft.soapNote).filter((key) => draft.soapNote[key]),
        followUpCount: draft.followUpInstructions.length,
        medicationCount: draft.medicationsMentioned.length
      },
      durationMs: Date.now() - startedAt
    })

    return serializeDoctorSummary(draft)
  } catch (error) {
    await auditAction(session, {
      toolName: 'consultation_summarize',
      status: auditFailureStatus(error),
      args,
      errorMessage: error?.message || 'Could not summarize consultation notes',
      durationMs: Date.now() - startedAt
    })
    throw error
  }
}

export const editDraftSummary = async ({ id, updates, doctorProfile, session }) => {
  const startedAt = Date.now()
  const args = { summaryId: String(id), fields: Object.keys(updates), doctorEdited: true }

  try {
    const existing = await aiConsultationSummaryModel
      .findOne({ _id: id, doctor: doctorProfile._id, status: 'draft' })
      .lean()

    if (!existing) {
      await assertDraftConflict({ id, doctorId: doctorProfile._id })
    }

    const set = { ...updates, doctorEdited: true }
    if (updates.soapNote) {
      set.soapNote = { ...(existing?.soapNote || {}), ...updates.soapNote }
    }

    const draft = await aiConsultationSummaryModel.findOneAndUpdate(
      { _id: id, doctor: doctorProfile._id, status: 'draft' },
      { $set: set },
      { returnDocument: 'after', runValidators: true }
    )
    if (!draft) {
      await assertDraftConflict({ id, doctorId: doctorProfile._id })
    }

    await auditAction(session, {
      toolName: 'consultation_summary_edit',
      status: 'ok',
      args,
      resultSummary: { summaryId: String(draft._id), status: draft.status, doctorEdited: true },
      durationMs: Date.now() - startedAt
    })

    return serializeDoctorSummary(draft)
  } catch (error) {
    await auditAction(session, {
      toolName: 'consultation_summary_edit',
      status: auditFailureStatus(error),
      args,
      errorMessage: error?.message || 'Could not edit draft summary',
      durationMs: Date.now() - startedAt
    })
    throw error
  }
}

export const approveDraftSummary = async ({ id, doctorProfile, session }) => {
  const startedAt = Date.now()
  const args = { summaryId: String(id) }

  try {
    let approved
    try {
      approved = await aiConsultationSummaryModel.findOneAndUpdate(
        { _id: id, doctor: doctorProfile._id, status: 'draft' },
        { $set: { status: 'approved', approvedAt: new Date() } },
        { returnDocument: 'after' }
      )
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        throw new AppError(409, 'A summary has already been approved for this appointment')
      }
      throw error
    }

    if (!approved) {
      await assertDraftConflict({ id, doctorId: doctorProfile._id })
    }

    await auditAction(session, {
      toolName: 'consultation_summary_approve',
      phase: 'confirmed',
      status: 'ok',
      args,
      resultSummary: { summaryId: String(approved._id), status: 'approved' },
      durationMs: Date.now() - startedAt
    })

    return serializeDoctorSummary(approved)
  } catch (error) {
    await auditAction(session, {
      toolName: 'consultation_summary_approve',
      phase: 'confirmed',
      status: auditFailureStatus(error),
      args,
      errorMessage: error?.message || 'Could not approve summary',
      durationMs: Date.now() - startedAt
    })
    throw error
  }
}

export const discardDraftSummary = async ({ id, doctorProfile, session }) => {
  const startedAt = Date.now()
  const args = { summaryId: String(id) }

  try {
    const discarded = await aiConsultationSummaryModel.findOneAndUpdate(
      { _id: id, doctor: doctorProfile._id, status: 'draft' },
      { $set: { status: 'discarded' } },
      { returnDocument: 'after' }
    )
    if (!discarded) {
      await assertDraftConflict({ id, doctorId: doctorProfile._id })
    }

    await auditAction(session, {
      toolName: 'consultation_summary_discard',
      phase: 'rejected',
      status: 'ok',
      args,
      resultSummary: { summaryId: String(discarded._id), status: 'discarded' },
      durationMs: Date.now() - startedAt
    })

    return { id: discarded._id, status: discarded.status }
  } catch (error) {
    await auditAction(session, {
      toolName: 'consultation_summary_discard',
      phase: 'rejected',
      status: auditFailureStatus(error),
      args,
      errorMessage: error?.message || 'Could not discard summary',
      durationMs: Date.now() - startedAt
    })
    throw error
  }
}

export const getSummaryById = async ({ id, user, session }) => {
  const startedAt = Date.now()
  const args = { summaryId: String(id) }

  try {
    let result
    let visibility
    let status

    if (user?.role === 'patient') {
      const doc = await aiConsultationSummaryModel
        .findOne({ _id: id, patient: user._id, status: 'approved' })
        .lean()
      if (!doc) throw new AppError(404, 'Summary not found')
      result = serializePatientSummary(doc)
      visibility = 'patient_approved_fields'
      status = 'approved'
    } else if (user?.role === 'doctor') {
      const doctorId = await resolveDoctorProfileId(user)
      const doc = doctorId
        ? await aiConsultationSummaryModel.findOne({ _id: id, doctor: doctorId }).lean()
        : null
      if (!doc) throw new AppError(404, 'Summary not found')
      result = serializeDoctorSummary(doc)
      visibility = 'doctor_full'
      status = doc.status
    } else {
      throw new AppError(404, 'Summary not found')
    }

    await auditAction(session, {
      toolName: 'consultation_summary_get',
      status: 'ok',
      args,
      resultSummary: { found: true, status, visibility },
      durationMs: Date.now() - startedAt
    })

    return result
  } catch (error) {
    await auditAction(session, {
      toolName: 'consultation_summary_get',
      status: auditFailureStatus(error),
      args,
      errorMessage: error?.message || 'Summary not found',
      durationMs: Date.now() - startedAt
    })
    throw error
  }
}

export const getDoctorSummaryByAppointment = async ({
  appointmentId,
  doctorProfile,
  session
}) => {
  const startedAt = Date.now()
  const args = { appointmentId: String(appointmentId) }

  try {
    const appointment = await appointmentModel
      .findOne({ _id: appointmentId, doctor: doctorProfile._id })
      .select('_id')
      .lean()
    if (!appointment) throw new AppError(404, 'Summary not found')

    const doc = await aiConsultationSummaryModel
      .findOne({ appointment: appointment._id, doctor: doctorProfile._id })
      .lean()
    if (!doc) throw new AppError(404, 'Summary not found')

    await auditAction(session, {
      toolName: 'consultation_summary_get_doctor_appointment',
      status: 'ok',
      args,
      resultSummary: { found: true, status: doc.status, visibility: 'doctor_full' },
      durationMs: Date.now() - startedAt
    })

    return serializeDoctorSummary(doc)
  } catch (error) {
    await auditAction(session, {
      toolName: 'consultation_summary_get_doctor_appointment',
      status: auditFailureStatus(error),
      args,
      errorMessage: error?.message || 'Summary not found',
      durationMs: Date.now() - startedAt
    })
    throw error
  }
}

export const getApprovedSummaryByAppointment = async ({ appointmentId, user, session }) => {
  const startedAt = Date.now()
  const args = { appointmentId: String(appointmentId) }

  try {
    if (user?.role !== 'patient') {
      throw new AppError(404, 'Summary not found')
    }

    const belongsToPatient = await appointmentModel.exists({
      _id: appointmentId,
      patient: user._id
    })
    if (!belongsToPatient) throw new AppError(404, 'Summary not found')

    const doc = await aiConsultationSummaryModel
      .findOne({ appointment: appointmentId, patient: user._id, status: 'approved' })
      .lean()
    if (!doc) throw new AppError(404, 'Summary not found')

    await auditAction(session, {
      toolName: 'consultation_summary_get_appointment',
      status: 'ok',
      args,
      resultSummary: {
        found: true,
        status: 'approved',
        visibility: 'patient_approved_fields'
      },
      durationMs: Date.now() - startedAt
    })

    return serializePatientSummary(doc)
  } catch (error) {
    await auditAction(session, {
      toolName: 'consultation_summary_get_appointment',
      status: auditFailureStatus(error),
      args,
      errorMessage: error?.message || 'Summary not found',
      durationMs: Date.now() - startedAt
    })
    throw error
  }
}
