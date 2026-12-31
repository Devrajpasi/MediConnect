import mongoose from 'mongoose'
import { AppError } from '../../utils/AppError.js'
import aiPendingActionModel from '../models/aiPendingActionModel.js'
import { getAiConfig } from '../config.js'
import { recordAuditEvent, redactString } from './auditService.js'

const serializeConfirmation = (doc) => ({
  id: doc._id,
  action: doc.action,
  summary: doc.summary,
  status: doc.status,
  expiresAt: doc.expiresAt
})

export const createPendingAction = async ({
  userId,
  requestId,
  action,
  payload,
  summary,
  ttlMs = getAiConfig().confirmationTtlMs
}) => {
  const expiresAt = new Date(Date.now() + ttlMs)
  const doc = await aiPendingActionModel.create({
    user: userId,
    action,
    payload,
    summary,
    status: 'pending',
    requestId,
    expiresAt
  })
  return serializeConfirmation(doc)
}

const resolveMissingPendingError = async ({ confirmationId, userId, now }) => {
  const existing = await aiPendingActionModel
    .findOne({ _id: confirmationId, user: userId })
    .select('status expiresAt')
    .lean()

  if (!existing) {
    throw new AppError(404, 'Confirmation request not found')
  }

  if (existing.status === 'pending' && existing.expiresAt <= now) {
    await aiPendingActionModel.updateOne(
      { _id: confirmationId, user: userId, status: 'pending' },
      { $set: { status: 'expired' } }
    )
    throw new AppError(410, 'This confirmation has expired. Please request it again.')
  }

  if (existing.status === 'expired') {
    throw new AppError(410, 'This confirmation has expired. Please request it again.')
  }
  if (existing.status === 'confirmed') {
    throw new AppError(409, 'This confirmation has already been completed')
  }
  if (existing.status === 'rejected') {
    throw new AppError(409, 'This confirmation was already cancelled')
  }
  if (existing.status === 'failed') {
    throw new AppError(409, 'This confirmation previously failed. Please create a new request.')
  }

  throw new AppError(409, 'This confirmation can no longer be processed')
}

export const confirmPendingAction = async ({ confirmationId, session, apiClient }) => {
  if (!mongoose.Types.ObjectId.isValid(confirmationId)) {
    throw new AppError(400, 'Invalid confirmation identifier')
  }

  const startedAt = Date.now()
  const now = new Date()

  // Atomic pending -> confirmed transition with explicit expiresAt check in code.
  const pending = await aiPendingActionModel.findOneAndUpdate(
    {
      _id: confirmationId,
      user: session.userId,
      status: 'pending',
      expiresAt: { $gt: now }
    },
    {
      $set: { status: 'confirmed', consumedAt: now }
    },
    { returnDocument: 'after' }
  )

  if (!pending) {
    await resolveMissingPendingError({ confirmationId, userId: session.userId, now })
  }

  // Always execute from the stored server-validated payload, never client input.
  const storedPayload = pending.payload || {}

  try {
    let response
    if (pending.action === 'book_appointment') {
      response = await apiClient.request('/api/appointments', {
        method: 'POST',
        token: session.token,
        body: {
          doctorId: storedPayload.doctorId,
          slotStart: storedPayload.slotStart,
          slotDate: storedPayload.slotDate,
          slotTime: storedPayload.slotTime,
          notes: storedPayload.notes || ''
        }
      })
    } else if (pending.action === 'cancel_appointment') {
      response = await apiClient.request(
        `/api/appointments/${encodeURIComponent(storedPayload.appointmentId)}/cancel`,
        {
          method: 'PATCH',
          token: session.token
        }
      )
    } else {
      throw new AppError(400, 'Unsupported confirmation action')
    }

    const appointmentId = response?.appointment?.id || null
    if (appointmentId) {
      await aiPendingActionModel.updateOne(
        { _id: pending._id },
        { $set: { resultAppointmentId: appointmentId } }
      )
    }

    await recordAuditEvent({
      requestId: pending.requestId,
      userId: session.userId,
      role: session.role,
      toolName: pending.action,
      phase: 'confirmed',
      status: 'ok',
      args: storedPayload,
      resultSummary: {
        confirmationId: String(pending._id),
        appointmentId: appointmentId ? String(appointmentId) : null,
        status: response?.appointment?.status || ''
      },
      durationMs: Date.now() - startedAt
    })

    return {
      action: pending.action,
      message: response?.message || 'Action completed successfully',
      appointment: response?.appointment || null
    }
  } catch (error) {
    // Never leave a pending action marked 'confirmed' if the downstream API call failed.
    await aiPendingActionModel.updateOne(
      { _id: pending._id },
      {
        $set: {
          status: 'failed',
          failureReason: redactString(error?.message || 'Booking API call failed', 300)
        }
      }
    )

    await recordAuditEvent({
      requestId: pending.requestId,
      userId: session.userId,
      role: session.role,
      toolName: pending.action,
      phase: 'confirmed',
      status: 'error',
      args: storedPayload,
      resultSummary: { confirmationId: String(pending._id), pendingStatus: 'failed' },
      errorMessage: error?.message || 'Downstream API call failed',
      durationMs: Date.now() - startedAt
    })

    throw error
  }
}

export const rejectPendingAction = async ({ confirmationId, session }) => {
  if (!mongoose.Types.ObjectId.isValid(confirmationId)) {
    throw new AppError(400, 'Invalid confirmation identifier')
  }

  const startedAt = Date.now()
  const now = new Date()

  const pending = await aiPendingActionModel.findOneAndUpdate(
    {
      _id: confirmationId,
      user: session.userId,
      status: 'pending',
      expiresAt: { $gt: now }
    },
    {
      $set: { status: 'rejected', consumedAt: now }
    },
    { returnDocument: 'after' }
  )

  if (!pending) {
    await resolveMissingPendingError({ confirmationId, userId: session.userId, now })
  }

  await recordAuditEvent({
    requestId: pending.requestId,
    userId: session.userId,
    role: session.role,
    toolName: pending.action,
    phase: 'rejected',
    status: 'ok',
    args: { confirmationId: String(pending._id) },
    resultSummary: { confirmationId: String(pending._id), pendingStatus: 'rejected' },
    durationMs: Date.now() - startedAt
  })

  return {
    confirmation: serializeConfirmation(pending),
    message: 'Request cancelled. No changes were made to your appointments.'
  }
}
