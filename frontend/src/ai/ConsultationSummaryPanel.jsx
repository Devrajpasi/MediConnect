import { useContext, useEffect, useRef, useState } from 'react'
import { AppContext } from '../context/AppContext'
import {
  approveConsultationSummary,
  discardConsultationSummary,
  getApprovedConsultationSummary,
  getDoctorConsultationSummary,
  getSharedAiStatus,
  MAX_FOLLOW_UP_ITEMS,
  MAX_FOLLOW_UP_LENGTH,
  MAX_MEDICATION_ITEMS,
  MAX_MEDICATION_LENGTH,
  MAX_PATIENT_SUMMARY_LENGTH,
  MAX_SOAP_FIELD_LENGTH,
  MAX_SUMMARY_NOTES_LENGTH,
  normalizeSummaryDraft,
  summarizeConsultation,
  updateConsultationSummary
} from './aiApi'

const BANNER = 'AI-generated, review before approving'

const describeError = (error) => {
  if (error?.status === 429) {
    return 'Too many AI requests. Please wait a moment and try again.'
  }
  if (error?.status === 503) {
    return 'The AI assistant is temporarily unavailable. Please try again later.'
  }
  if (error?.status === 409) {
    return error.message || 'This summary can no longer be changed.'
  }
  if (error?.status === 401 || error?.status === 403) {
    return 'Your session has changed. Please log in again to use the summary tool.'
  }
  if (error?.status === 400 || error?.status === 502) {
    const details = Array.isArray(error.details)
      ? error.details.map((item) => item?.message).filter(Boolean).join(' ')
      : ''
    return [error.message, details].filter(Boolean).join(' ')
  }
  return error?.message || 'Something went wrong. Please try again.'
}

const draftFromSummary = (summary) => ({
  soapNote: {
    subjective: summary?.soapNote?.subjective || '',
    objective: summary?.soapNote?.objective || '',
    assessment: summary?.soapNote?.assessment || '',
    plan: summary?.soapNote?.plan || ''
  },
  patientSummary: summary?.patientSummary || '',
  followUpText: Array.isArray(summary?.followUpInstructions)
    ? summary.followUpInstructions.join('\n')
    : '',
  medicationText: Array.isArray(summary?.medicationsMentioned)
    ? summary.medicationsMentioned.join('\n')
    : ''
})

const linesToArray = (text, maxItems, maxLength) =>
  String(text || '')
    .split('\n')
    .map((line) => line.trim().slice(0, maxLength))
    .filter(Boolean)
    .slice(0, maxItems)

const SOAP_FIELDS = [
  ['subjective', 'Subjective'],
  ['objective', 'Objective'],
  ['assessment', 'Assessment'],
  ['plan', 'Plan']
]

export const ConsultationSummaryPanel = ({ appointmentId, status }) => {
  const { token, user, authLoading } = useContext(AppContext)
  const userId = String(user?._id || user?.id || '')
  const isDoctor = Boolean(token) && !authLoading &&
    String(user?.role || '').toLowerCase() === 'doctor'
  // Notes can only be summarized for appointments that have started and are not cancelled.
  const isSummarizable = status === 'booked' || status === 'completed'

  const [enabled, setEnabled] = useState(false)
  const [open, setOpen] = useState(false)
  const [notes, setNotes] = useState('')
  const [summary, setSummary] = useState(null)
  const [draft, setDraft] = useState(null)
  const [loadingExisting, setLoadingExisting] = useState(false)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const loadSeq = useRef(0)
  const loadedOnce = useRef(false)

  useEffect(() => {
    loadSeq.current += 1
    loadedOnce.current = false
    setOpen(false)
    setNotes('')
    setSummary(null)
    setDraft(null)
    setLoadingExisting(false)
    setBusy('')
    setError('')
    setNotice('')
  }, [token, userId, appointmentId])

  useEffect(() => {
    if (!isDoctor) {
      setEnabled(false)
      return undefined
    }

    let active = true
    getSharedAiStatus()
      .then((data) => {
        if (active) setEnabled(Boolean(data?.enabled && data?.configured !== false))
      })
      .catch(() => {
        if (active) setEnabled(false)
      })

    return () => { active = false }
  }, [isDoctor, token, userId])

  // Lazy lookup only when the doctor opens this panel (never on mount, so a dashboard
  // with N appointments issues zero summary GETs until a card is expanded).
  // Once loaded for this appointment/user session, reopening uses the cached state.
  const handleToggle = () => {
    if (open) {
      setOpen(false)
      return
    }
    setOpen(true)
    if (loadedOnce.current || loadingExisting) return

    loadedOnce.current = true
    const seq = ++loadSeq.current
    setLoadingExisting(true)
    getDoctorConsultationSummary(appointmentId, token)
      .then((data) => {
        if (seq !== loadSeq.current) return
        const existing = data?.summary || null
        setSummary(existing)
        setDraft(existing ? draftFromSummary(existing) : null)
      })
      .catch(() => {
        // 404 (no saved summary), 503 (AI disabled) and network errors show the notes form.
        if (seq === loadSeq.current) {
          setSummary(null)
          setDraft(null)
        }
      })
      .finally(() => {
        if (seq === loadSeq.current) setLoadingExisting(false)
      })
  }

  if (!isDoctor || !enabled || !appointmentId || !isSummarizable) return null

  const runAction = async (kind, action) => {
    if (busy) return
    setBusy(kind)
    setError('')
    setNotice('')
    try {
      await action()
    } catch (actionError) {
      setError(describeError(actionError))
    } finally {
      setBusy('')
    }
  }

  const handleGenerate = () => {
    const cleanNotes = notes.trim()
    if (!cleanNotes) {
      setError('Enter consultation notes before generating a summary.')
      return
    }
    runAction('generate', async () => {
      const data = await summarizeConsultation({ appointmentId, notes: cleanNotes, token })
      setSummary(data.summary)
      setDraft(draftFromSummary(data.summary))
      setNotice('Draft ready. Review and edit every field before approving.')
    })
  }

  const handleSave = () => {
    if (!summary || summary.status !== 'draft' || !draft) return
    const updates = normalizeSummaryDraft({
      soapNote: draft.soapNote,
      patientSummary: draft.patientSummary,
      followUpInstructions: linesToArray(
        draft.followUpText,
        MAX_FOLLOW_UP_ITEMS,
        MAX_FOLLOW_UP_LENGTH
      ),
      medicationsMentioned: linesToArray(
        draft.medicationText,
        MAX_MEDICATION_ITEMS,
        MAX_MEDICATION_LENGTH
      )
    })
    runAction('save', async () => {
      const data = await updateConsultationSummary({ id: summary.id, updates, token })
      setSummary(data.summary)
      setDraft(draftFromSummary(data.summary))
      setNotice('Draft changes saved.')
    })
  }

  const handleApprove = () => {
    if (!summary || summary.status !== 'draft') return
    runAction('approve', async () => {
      const data = await approveConsultationSummary(summary.id, token)
      setSummary(data.summary)
      setDraft(draftFromSummary(data.summary))
      setNotice('Summary approved and shared with the patient.')
    })
  }

  const handleDiscard = () => {
    if (!summary || summary.status !== 'draft') return
    runAction('discard', async () => {
      await discardConsultationSummary(summary.id, token)
      setSummary(null)
      setDraft(null)
      setNotice('Draft discarded. No summary was shared with the patient.')
    })
  }

  const isDraft = summary?.status === 'draft'
  const isApproved = summary?.status === 'approved'
  const fieldsDisabled = Boolean(busy) || !isDraft || !draft

  return (
    <div>
      <button
        type='button'
        aria-label={`Consultation summary for appointment ${appointmentId}`}
        aria-expanded={open}
        onClick={handleToggle}
        disabled={Boolean(busy)}
        className='rounded-full border border-[#5f6FFF] px-4 py-2 text-xs font-medium text-[#5f6FFF] transition-colors hover:bg-[#5f6FFF] hover:text-white disabled:cursor-not-allowed disabled:opacity-60'
      >
        {open ? 'Hide AI summary' : 'AI consultation summary'}
      </button>

      {open && (
        <div className='mt-3 w-72 rounded-xl border border-gray-200 bg-gray-50 p-4 text-left text-xs text-gray-700 sm:w-96'>
          <div className='flex items-center justify-between gap-2'>
            <p className='font-semibold text-neutral-800'>Consultation summary</p>
            <button
              type='button'
              onClick={() => setOpen(false)}
              disabled={Boolean(busy)}
              className='text-gray-500 hover:text-neutral-800 disabled:cursor-not-allowed disabled:opacity-60'
            >
              Close
            </button>
          </div>

          {isDraft && (
            <p className='mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 font-medium text-amber-800'>
              {BANNER}
            </p>
          )}
          {isApproved && (
            <p className='mt-2 rounded-lg border border-green-200 bg-green-50 px-3 py-2 font-medium text-green-700'>
              Approved and visible to the patient. This summary is final.
            </p>
          )}

          {error && (
            <p className='mt-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-red-700' role='alert'>
              {error}
            </p>
          )}
          {notice && (
            <p className='mt-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-blue-700' role='status'>
              {notice}
            </p>
          )}

          {!summary && loadingExisting && (
            <p className='mt-3 text-gray-500'>Checking for a saved summary...</p>
          )}

          {!summary && !loadingExisting && (
            <div className='mt-3'>
              <label className='block font-medium text-neutral-700' htmlFor={`summary-notes-${appointmentId}`}>
                Consultation notes
              </label>
              <textarea
                id={`summary-notes-${appointmentId}`}
                rows={5}
                maxLength={MAX_SUMMARY_NOTES_LENGTH}
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                disabled={Boolean(busy)}
                placeholder='Paste the clinical notes from this consultation. Names, contact details and addresses are redacted before AI processing.'
                className='mt-1 w-full rounded border border-gray-300 bg-white px-2 py-2 text-xs outline-none focus:border-[#5f6FFF] disabled:bg-gray-100'
              />
              <p className='mt-1 text-[11px] text-gray-500'>
                {notes.length}/{MAX_SUMMARY_NOTES_LENGTH} characters
              </p>
              <button
                type='button'
                onClick={handleGenerate}
                disabled={Boolean(busy) || !notes.trim()}
                className='mt-2 rounded-full bg-[#5f6FFF] px-4 py-2 text-xs text-white transition-colors hover:bg-[#4f5fe0] disabled:cursor-not-allowed disabled:opacity-60'
              >
                {busy === 'generate' ? 'Generating...' : 'Generate summary'}
              </button>
            </div>
          )}

          {isDraft && draft && (
            <div className='mt-3 space-y-3'>
              <p className='text-[11px] text-gray-500'>
                Edit any field below, then save, approve or discard. Nothing is shared with the patient until you approve.
              </p>

              <div className='grid gap-2'>
                {SOAP_FIELDS.map(([key, label]) => (
                  <label key={key} className='block'>
                    <span className='font-medium text-neutral-700'>{label}</span>
                    <textarea
                      rows={2}
                      maxLength={MAX_SOAP_FIELD_LENGTH}
                      value={draft.soapNote[key] || ''}
                      onChange={(event) => setDraft((previous) => ({
                        ...previous,
                        soapNote: { ...previous.soapNote, [key]: event.target.value }
                      }))}
                      disabled={fieldsDisabled}
                      className='mt-1 w-full rounded border border-gray-300 bg-white px-2 py-1.5 text-xs outline-none focus:border-[#5f6FFF] disabled:bg-gray-100'
                    />
                  </label>
                ))}
              </div>

              <label className='block'>
                <span className='font-medium text-neutral-700'>Patient-friendly summary</span>
                <textarea
                  rows={3}
                  maxLength={MAX_PATIENT_SUMMARY_LENGTH}
                  value={draft.patientSummary || ''}
                  onChange={(event) => setDraft((previous) => ({
                    ...previous,
                    patientSummary: event.target.value
                  }))}
                  disabled={fieldsDisabled}
                  className='mt-1 w-full rounded border border-gray-300 bg-white px-2 py-1.5 text-xs outline-none focus:border-[#5f6FFF] disabled:bg-gray-100'
                />
              </label>

              <label className='block'>
                <span className='font-medium text-neutral-700'>Follow-up instructions</span>
                <textarea
                  rows={2}
                  value={draft.followUpText || ''}
                  onChange={(event) => setDraft((previous) => ({
                    ...previous,
                    followUpText: event.target.value
                  }))}
                  disabled={fieldsDisabled}
                  placeholder='One instruction per line'
                  className='mt-1 w-full rounded border border-gray-300 bg-white px-2 py-1.5 text-xs outline-none focus:border-[#5f6FFF] disabled:bg-gray-100'
                />
                <span className='text-[11px] text-gray-500'>
                  One per line, up to {MAX_FOLLOW_UP_ITEMS} items of {MAX_FOLLOW_UP_LENGTH} characters.
                </span>
              </label>

              <label className='block'>
                <span className='font-medium text-neutral-700'>Medications mentioned</span>
                <textarea
                  rows={2}
                  value={draft.medicationText || ''}
                  onChange={(event) => setDraft((previous) => ({
                    ...previous,
                    medicationText: event.target.value
                  }))}
                  disabled={fieldsDisabled}
                  placeholder='One medication per line'
                  className='mt-1 w-full rounded border border-gray-300 bg-white px-2 py-1.5 text-xs outline-none focus:border-[#5f6FFF] disabled:bg-gray-100'
                />
                <span className='text-[11px] text-gray-500'>
                  One per line, up to {MAX_MEDICATION_ITEMS} items of {MAX_MEDICATION_LENGTH} characters.
                </span>
              </label>

              <div className='flex flex-wrap gap-2 pt-1'>
                <button
                  type='button'
                  onClick={handleSave}
                  disabled={Boolean(busy)}
                  className='rounded-full border border-[#5f6FFF] px-4 py-1.5 text-xs font-medium text-[#5f6FFF] transition-colors hover:bg-[#5f6FFF] hover:text-white disabled:cursor-not-allowed disabled:opacity-60'
                >
                  {busy === 'save' ? 'Saving...' : 'Save changes'}
                </button>
                <button
                  type='button'
                  onClick={handleApprove}
                  disabled={Boolean(busy)}
                  className='rounded-full bg-[#5f6FFF] px-4 py-1.5 text-xs text-white transition-colors hover:bg-[#4f5fe0] disabled:cursor-not-allowed disabled:opacity-60'
                >
                  {busy === 'approve' ? 'Approving...' : 'Approve'}
                </button>
                <button
                  type='button'
                  onClick={handleDiscard}
                  disabled={Boolean(busy)}
                  className='rounded-full border border-red-300 px-4 py-1.5 text-xs text-red-600 transition-colors hover:bg-red-600 hover:text-white disabled:cursor-not-allowed disabled:opacity-60'
                >
                  {busy === 'discard' ? 'Discarding...' : 'Discard'}
                </button>
              </div>
            </div>
          )}

          {isApproved && (
            <div className='mt-3 space-y-2'>
              <p className='whitespace-pre-wrap'>{draft?.patientSummary}</p>
              {Array.isArray(summary.followUpInstructions) && summary.followUpInstructions.length > 0 && (
                <div>
                  <p className='font-medium text-neutral-700'>Follow-up instructions</p>
                  <ul className='list-disc pl-4'>
                    {summary.followUpInstructions.map((item, index) => (
                      <li key={index}>{item}</li>
                    ))}
                  </ul>
                </div>
              )}
              {Array.isArray(summary.medicationsMentioned) && summary.medicationsMentioned.length > 0 && (
                <div>
                  <p className='font-medium text-neutral-700'>Medications mentioned</p>
                  <ul className='list-disc pl-4'>
                    {summary.medicationsMentioned.map((item, index) => (
                      <li key={index}>{item}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

export const ApprovedConsultationSummary = ({ appointmentId, status }) => {
  const { token, user, authLoading } = useContext(AppContext)
  const userId = String(user?._id || user?.id || '')
  const isPatient = Boolean(token) && !authLoading &&
    String(user?.role || '').toLowerCase() === 'patient'
  const isCompleted = status === 'completed'

  const [open, setOpen] = useState(false)
  const [summary, setSummary] = useState(null)
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    setOpen(false)
    setSummary(null)
    setLoading(false)
  }, [appointmentId, token, userId, isPatient, isCompleted])

  if (!isPatient || !isCompleted || !appointmentId) return null

  const handleToggle = async () => {
    if (open) {
      setOpen(false)
      return
    }
    setOpen(true)
    if (summary || loading) return

    setLoading(true)
    try {
      const data = await getApprovedConsultationSummary(appointmentId, token)
      setSummary(data?.summary || null)
    } catch {
      // 404 (no approved summary yet), 503 (AI disabled) and network errors show nothing.
      setSummary(null)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className='mt-2'>
      <button
        type='button'
        aria-label={`View consultation summary for appointment ${appointmentId}`}
        aria-expanded={open}
        onClick={handleToggle}
        disabled={loading}
        className='rounded-full border border-[#5f6FFF] px-3 py-1.5 text-xs font-medium text-[#5f6FFF] transition-colors hover:bg-[#5f6FFF] hover:text-white disabled:cursor-not-allowed disabled:opacity-60'
      >
        {loading ? 'Loading summary...' : open ? 'Hide summary' : 'View summary'}
      </button>

      {open && summary && (
        <div className='mt-2 rounded-lg border border-blue-100 bg-blue-50/60 p-3 text-left text-xs text-gray-700'>
          <p className='font-semibold text-neutral-800'>Approved consultation summary</p>
          {summary.patientSummary && <p className='mt-1 whitespace-pre-wrap'>{summary.patientSummary}</p>}
          {Array.isArray(summary.followUpInstructions) && summary.followUpInstructions.length > 0 && (
            <div className='mt-2'>
              <p className='font-medium text-neutral-700'>Follow-up instructions</p>
              <ul className='list-disc pl-4'>
                {summary.followUpInstructions.map((item, index) => (
                  <li key={index}>{item}</li>
                ))}
              </ul>
            </div>
          )}
          {Array.isArray(summary.medicationsMentioned) && summary.medicationsMentioned.length > 0 && (
            <div className='mt-2'>
              <p className='font-medium text-neutral-700'>Medications mentioned</p>
              <ul className='list-disc pl-4'>
                {summary.medicationsMentioned.map((item, index) => (
                  <li key={index}>{item}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

export default ConsultationSummaryPanel
