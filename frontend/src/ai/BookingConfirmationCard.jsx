import { useContext, useState } from 'react'
import { AppContext } from '../context/AppContext'
import { confirmAiAction, rejectAiAction } from './aiApi'

const NOTES_PREVIEW_LENGTH = 160

const displayValue = (value, fallback = 'Not provided') => {
  if (value === undefined || value === null) return fallback
  const text = String(value).trim()
  return text || fallback
}

const describeError = (error) => {
  const status = error?.status
  const message = String(error?.message || '').toLowerCase()

  if (status === 410) {
    return {
      final: true,
      message: 'This request has expired. Ask the assistant to prepare it again.'
    }
  }

  if (status === 429) {
    return {
      final: false,
      message: 'Too many requests. Please wait a moment, then try again.'
    }
  }

  if (status === 409) {
    if (message.includes('slot') || message.includes('booked')) {
      return {
        final: true,
        message: 'That time slot was just booked. Ask the assistant to find another slot.'
      }
    }
    return {
      final: true,
      message: 'This request can no longer be processed. Ask the assistant to prepare a new one.'
    }
  }

  if (status === 401 || status === 403) {
    return {
      final: false,
      message: 'Your session has changed. Please log in again before confirming.'
    }
  }

  return {
    final: false,
    message: error?.message || 'Could not update this request. Please try again.'
  }
}

const BookingConfirmationCard = ({ confirmation, onComplete }) => {
  const { token, currencySymbol } = useContext(AppContext)
  const [pendingAction, setPendingAction] = useState('')
  const [error, setError] = useState('')
  const [settled, setSettled] = useState(null)

  const id = String(confirmation?.id || '').trim()
  const summary = confirmation?.summary || {}
  const isCancellation = confirmation?.action === 'cancel_appointment'
  const notes = String(summary.notes || '')
  const notesPreview = notes.length > NOTES_PREVIEW_LENGTH
    ? `${notes.slice(0, NOTES_PREVIEW_LENGTH)}…`
    : notes
  const busy = Boolean(pendingAction)

  const handleAction = async (action) => {
    if (!id || busy || settled) return

    setPendingAction(action)
    setError('')
    let completed = null

    try {
      const data = action === 'confirm'
        ? await confirmAiAction(id, token)
        : await rejectAiAction(id, token)

      const type = action === 'confirm' ? 'confirmed' : 'cancelled'
      const message = String(
        data?.message || (action === 'confirm'
          ? 'Your appointment is confirmed.'
          : 'Request cancelled. No changes were made to your appointments.')
      )

      setSettled({ type, message })
      completed = { type, confirmationId: id, data }
    } catch (actionError) {
      const details = describeError(actionError)
      if (details.final) {
        setSettled({ type: 'unavailable', message: details.message })
      } else {
        setError(details.message)
      }
    } finally {
      setPendingAction('')
    }

    if (completed && typeof onComplete === 'function') {
      try {
        await onComplete(completed)
      } catch {
        // A refresh failure must not undo or obscure a completed confirmation.
      }
    }
  }

  if (!id) return null

  return (
    <div className='mt-2 rounded-xl border border-[brand]/30 bg-white p-3 text-sm text-zinc-700'>
      <p className='font-semibold text-neutral-800'>
        {isCancellation ? 'Confirm cancellation' : 'Confirm booking'}
      </p>

      <dl className='mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs'>
        <dt className='font-medium text-gray-500'>Doctor</dt>
        <dd className='whitespace-pre-wrap break-words'>{displayValue(summary.doctorName)}</dd>

        <dt className='font-medium text-gray-500'>Speciality</dt>
        <dd className='whitespace-pre-wrap break-words'>{displayValue(summary.speciality)}</dd>

        <dt className='font-medium text-gray-500'>Date</dt>
        <dd className='whitespace-pre-wrap break-words'>{displayValue(summary.slotDate)}</dd>

        <dt className='font-medium text-gray-500'>Time</dt>
        <dd className='whitespace-pre-wrap break-words'>{displayValue(summary.slotTime)}</dd>

        <dt className='font-medium text-gray-500'>Fee</dt>
        <dd className='whitespace-pre-wrap break-words'>
          {summary.fee === undefined || summary.fee === null
            ? 'Not provided'
            : `${currencySymbol} ${summary.fee}`}
        </dd>

        <dt className='font-medium text-gray-500'>Notes</dt>
        <dd className='whitespace-pre-wrap break-words'>{displayValue(notesPreview, 'No notes added')}</dd>
      </dl>

      {error && (
        <p className='mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700' role='alert'>
          {error}
        </p>
      )}

      {settled ? (
        <p
          className={`mt-3 rounded-lg border px-3 py-2 text-xs ${
            settled.type === 'unavailable'
              ? 'border-amber-200 bg-amber-50 text-amber-800'
              : 'border-green-200 bg-green-50 text-green-700'
          }`}
          role='status'
        >
          {settled.message}
        </p>
      ) : (
        <div className='mt-3 flex gap-2'>
          <button
            type='button'
            onClick={() => handleAction('confirm')}
            disabled={busy}
            className='flex-1 rounded-full bg-[brand] px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-[brand-hover] disabled:cursor-not-allowed disabled:opacity-60'
          >
            {pendingAction === 'confirm' ? 'Confirming...' : 'Confirm'}
          </button>
          <button
            type='button'
            onClick={() => handleAction('reject')}
            disabled={busy}
            className='flex-1 rounded-full border border-gray-300 px-3 py-2 text-xs font-medium text-gray-600 transition-colors hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-60'
          >
            {pendingAction === 'reject' ? 'Cancelling...' : 'Cancel'}
          </button>
        </div>
      )}
    </div>
  )
}

export default BookingConfirmationCard
