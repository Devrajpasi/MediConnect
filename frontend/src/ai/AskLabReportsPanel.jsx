import { useContext, useEffect, useState } from 'react'
import { AppContext } from '../context/AppContext'
import { getSharedAiStatus } from './aiApi'
import {
  askLabReports,
  describeLabError,
  GROUNDING_FAILED_ANSWER,
  MAX_LAB_QUESTION_LENGTH,
  NOT_FOUND_ANSWER
} from './labReportsApi'

const DISCLAIMER = 'AI-assisted, verify against the original report'

export const AskLabReportsPanel = ({ appointmentId, status }) => {
  const { token, user, authLoading } = useContext(AppContext)
  const userId = String(user?._id || user?.id || '')
  const isDoctor = Boolean(token) && !authLoading &&
    String(user?.role || '').toLowerCase() === 'doctor'
  // Cancelled appointments must never expose patient lab reports.
  const isAskable = status === 'booked' || status === 'completed'

  const [enabled, setEnabled] = useState(false)
  const [open, setOpen] = useState(false)
  const [question, setQuestion] = useState('')
  const [result, setResult] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    setOpen(false)
    setQuestion('')
    setResult(null)
    setLoading(false)
    setError('')
  }, [token, userId, appointmentId, status])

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

  if (!isDoctor || !isAskable || !appointmentId || !enabled) return null

  const handleSubmit = async (event) => {
    event.preventDefault()
    const clean = question.trim()
    if (!clean || loading) return

    setLoading(true)
    setError('')
    setResult(null)
    try {
      const data = await askLabReports({ appointmentId, question: clean, token })
      setResult({
        found: Boolean(data?.found),
        answer: typeof data?.answer === 'string' ? data.answer : NOT_FOUND_ANSWER,
        citations: Array.isArray(data?.citations) ? data.citations : []
      })
    } catch (askError) {
      setError(describeLabError(askError, {
        notFoundMessage: 'This appointment is not available for lab report questions.'
      }))
    } finally {
      setLoading(false)
    }
  }

  const isGroundingFailure = result && !result.found && result.answer === GROUNDING_FAILED_ANSWER

  return (
    <div>
      <button
        type='button'
        aria-label={`Ask about patient lab reports for appointment ${appointmentId}`}
        aria-expanded={open}
        onClick={() => setOpen((previous) => !previous)}
        disabled={loading}
        className='rounded-full border border-[#5f6FFF] px-4 py-2 text-xs font-medium text-[#5f6FFF] transition-colors hover:bg-[#5f6FFF] hover:text-white disabled:cursor-not-allowed disabled:opacity-60'
      >
        {open ? 'Hide lab report questions' : "Ask about patient's reports"}
      </button>

      {open && (
        <div className='mt-3 w-72 rounded-xl border border-gray-200 bg-gray-50 p-4 text-left text-xs text-gray-700 sm:w-96'>
          <div className='flex items-center justify-between gap-2'>
            <p className='font-semibold text-neutral-800'>Ask about patient&apos;s reports</p>
            <button
              type='button'
              onClick={() => setOpen(false)}
              disabled={loading}
              className='text-gray-500 hover:text-neutral-800 disabled:cursor-not-allowed disabled:opacity-60'
            >
              Close
            </button>
          </div>

          <p className='mt-2 text-[11px] text-gray-500'>{DISCLAIMER}</p>

          <form className='mt-3' onSubmit={handleSubmit}>
            <label className='block font-medium text-neutral-700' htmlFor={`lab-ask-${appointmentId}`}>
              Question
            </label>
            <textarea
              id={`lab-ask-${appointmentId}`}
              rows={3}
              maxLength={MAX_LAB_QUESTION_LENGTH}
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
              disabled={loading}
              placeholder='e.g. What was the hemoglobin value and its reference range?'
              className='mt-1 w-full rounded border border-gray-300 bg-white px-2 py-1.5 text-xs outline-none focus:border-[#5f6FFF] disabled:bg-gray-100'
            />
            <p className='mt-1 text-[11px] text-gray-500'>
              {question.length}/{MAX_LAB_QUESTION_LENGTH} characters
            </p>
            <button
              type='submit'
              disabled={loading || !question.trim()}
              className='mt-2 rounded-full bg-[#5f6FFF] px-4 py-1.5 text-xs text-white transition-colors hover:bg-[#4f5fe0] disabled:cursor-not-allowed disabled:opacity-60'
            >
              {loading ? 'Asking...' : 'Ask'}
            </button>
          </form>

          {error && (
            <p className='mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-red-700' role='alert'>
              {error}
            </p>
          )}

          {result && isGroundingFailure && (
            <div className='mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-amber-800' role='status'>
              <p className='font-semibold'>Could not verify values</p>
              <p className='mt-1 whitespace-pre-wrap'>{result.answer}</p>
            </div>
          )}

          {result && !result.found && !isGroundingFailure && (
            <div className='mt-3 rounded-lg border border-gray-200 bg-white px-3 py-2 text-gray-600' role='status'>
              <p className='font-semibold text-neutral-700'>Not found</p>
              <p className='mt-1 whitespace-pre-wrap'>{result.answer}</p>
            </div>
          )}

          {result && result.found && (
            <div className='mt-3 rounded-lg border border-blue-100 bg-white px-3 py-2'>
              <p className='whitespace-pre-wrap text-gray-700'>{result.answer}</p>
              {result.citations.length > 0 && (
                <div className='mt-2 flex flex-wrap gap-1.5'>
                  {result.citations.map((citation, index) => (
                    <span
                      key={`${citation.documentId || citation.filename}:${citation.page}:${citation.chunkId}:${index}`}
                      className='rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] text-blue-700'
                    >
                      {`${citation.filename || 'Report'} · p.${citation.page}`}
                    </span>
                  ))}
                </div>
              )}
              <p className='mt-2 text-[11px] text-gray-500'>{DISCLAIMER}</p>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

export default AskLabReportsPanel
