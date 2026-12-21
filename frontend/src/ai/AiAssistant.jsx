import { useContext, useEffect, useRef, useState } from 'react'
import { AppContext } from '../context/AppContext'
import { assets } from '../assets/assets'
import {
  getAiStatus,
  MAX_CHAT_HISTORY,
  MAX_CHAT_MESSAGE_LENGTH,
  MAX_HISTORY_TEXT_LENGTH,
  sendAiChat
} from './aiApi'
import BookingConfirmationCard from './BookingConfirmationCard'

const MEDICAL_DISCLAIMER =
  'I am a scheduling and navigation assistant, not a doctor. I cannot provide medical diagnoses or prescriptions. If you have severe or worsening symptoms, seek urgent medical care or contact emergency services.'
const EMERGENCY_FALLBACK =
  'Your description may indicate a medical emergency. Please call your local emergency number or go to the nearest emergency room right away.'

const buildHistory = (messages = []) =>
  messages
    .filter((item) =>
      (item.kind === 'user' || item.kind === 'assistant') &&
      typeof item.text === 'string' &&
      item.text.trim()
    )
    .map((item) => ({
      role: item.kind,
      text: item.text.trim().slice(0, MAX_HISTORY_TEXT_LENGTH)
    }))
    .slice(-MAX_CHAT_HISTORY)

const describeChatError = (error) => {
  if (error?.status === 429) {
    return {
      rateLimit: true,
      message: 'Too many requests. Please wait a moment before sending another message.'
    }
  }
  if (error?.status === 503) {
    return {
      rateLimit: false,
      message: 'The assistant is temporarily unavailable. Please try again later.'
    }
  }
  if (error?.status === 401 || error?.status === 403) {
    return {
      rateLimit: false,
      message: 'Your session has changed. Please log in again to use the assistant.'
    }
  }
  return {
    rateLimit: false,
    message: error?.message || 'The assistant could not respond. Please try again.'
  }
}

const AiAssistant = () => {
  const { token, user, authLoading, refreshAppointments } = useContext(AppContext)

  const [enabled, setEnabled] = useState(false)
  const [open, setOpen] = useState(false)
  const [messages, setMessages] = useState([])
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState(null)
  const [lastRequest, setLastRequest] = useState(null)

  const nextIdRef = useRef(0)
  const sessionKeyRef = useRef('')
  const scrollRef = useRef(null)

  const userId = String(user?._id || user?.id || '')
  const isPatient = Boolean(token) && !authLoading && String(user?.role || '').toLowerCase() === 'patient'

  const createId = () => {
    nextIdRef.current += 1
    return `ai-message-${nextIdRef.current}`
  }

  const appendMessage = (message) => {
    setMessages((previous) => [...previous, { id: createId(), ...message }])
  }

  useEffect(() => {
    sessionKeyRef.current = `${token}:${userId}`
    setMessages([])
    setDraft('')
    setSending(false)
    setError(null)
    setLastRequest(null)
    setOpen(false)
  }, [token, userId])

  useEffect(() => {
    if (!isPatient) {
      setEnabled(false)
      return undefined
    }

    let active = true
    getAiStatus()
      .then((data) => {
        if (active) setEnabled(Boolean(data?.enabled && data?.configured !== false))
      })
      .catch(() => {
        if (active) setEnabled(false)
      })

    return () => { active = false }
  }, [isPatient, token, userId])

  useEffect(() => {
    if (open && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight
    }
  }, [messages, sending, error, open])

  const submitMessage = async (retryText) => {
    const message = String(retryText ?? draft).trim().slice(0, MAX_CHAT_MESSAGE_LENGTH)
    if (!message || sending) return

    const request = { message, history: buildHistory(messages) }
    const userMessageId = createId()
    const sessionKey = sessionKeyRef.current

    setLastRequest(request)
    setMessages((previous) => [...previous, { id: userMessageId, kind: 'user', text: message }])
    setDraft('')
    setSending(true)
    setError(null)

    try {
      const data = await sendAiChat({ ...request, token })
      if (sessionKeyRef.current !== sessionKey) return

      const reply = String(data?.reply || '').trim()

      if (data?.type === 'emergency' || data?.emergency === true) {
        appendMessage({ kind: 'emergency', text: reply || EMERGENCY_FALLBACK })
      } else if (data?.type === 'confirmation_required' && data?.confirmation?.id) {
        appendMessage({
          kind: 'confirmation',
          text: reply || 'Please review the details below before confirming.',
          confirmation: data.confirmation
        })
      } else {
        appendMessage({
          kind: 'assistant',
          text: reply || 'I can help you find a doctor or review your appointments.'
        })
      }

      setLastRequest(null)
    } catch (chatError) {
      if (sessionKeyRef.current !== sessionKey) return
      setMessages((previous) => previous.filter((item) => item.id !== userMessageId))
      if (chatError?.status !== 429) setDraft(message)
      setError(describeChatError(chatError))
    } finally {
      if (sessionKeyRef.current === sessionKey) setSending(false)
    }
  }

  const handleConfirmationComplete = async ({ type }) => {
    if (type === 'confirmed' && typeof refreshAppointments === 'function') {
      try {
        await refreshAppointments()
      } catch {
        // A refresh failure must not affect the already completed confirmation.
      }
    }
  }

  if (!isPatient || !enabled) return null

  return (
    <>
      {!open && (
        <button
          type='button'
          onClick={() => setOpen(true)}
          aria-label='Open MediConnect assistant'
          className='fixed bottom-6 right-6 z-50 flex h-14 w-14 items-center justify-center rounded-full bg-[#5f6FFF] text-white shadow-lg transition-transform hover:scale-105 hover:bg-[#4f5fe0]'
        >
          <img src={assets.chats_icon} alt='' className='h-6 w-6 invert' />
        </button>
      )}

      <section
        role='dialog'
        aria-label='MediConnect assistant'
        aria-hidden={!open}
        className={`fixed bottom-6 right-6 z-50 h-[min(32rem,calc(100vh-3rem))] w-[calc(100%-2rem)] max-w-sm flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-2xl ${open ? 'flex' : 'hidden'}`}
      >
          <header className='flex items-center justify-between bg-[#5f6FFF] px-4 py-3 text-white'>
            <div>
              <p className='text-sm font-semibold'>MediConnect assistant</p>
              <p className='text-xs text-white/80'>Scheduling help, 24/7</p>
            </div>
            <button
              type='button'
              onClick={() => setOpen(false)}
              aria-label='Close assistant'
              className='flex h-8 w-8 items-center justify-center rounded-full text-xl leading-none transition-colors hover:bg-white/20'
            >
              ×
            </button>
          </header>

          <div className='border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs leading-relaxed text-amber-800' role='note'>
            {MEDICAL_DISCLAIMER}
          </div>

          <div ref={scrollRef} className='flex-1 space-y-3 overflow-y-auto bg-gray-50 px-3 py-4' aria-live='polite'>
            {messages.length === 0 && !sending && (
              <p className='rounded-xl border border-gray-200 bg-white px-3 py-4 text-xs text-gray-500'>
                Ask me to find a doctor, check open slots, or show your appointments.
              </p>
            )}

            {messages.map((item) => {
              if (item.kind === 'confirmation') {
                return (
                  <div key={item.id} className='flex justify-start'>
                    <div className='max-w-[92%] rounded-2xl border border-gray-200 bg-white px-3 py-2 text-sm text-zinc-700'>
                      <p className='whitespace-pre-wrap break-words'>{item.text}</p>
                      <BookingConfirmationCard
                        confirmation={item.confirmation}
                        onComplete={handleConfirmationComplete}
                      />
                    </div>
                  </div>
                )
              }

              if (item.kind === 'emergency') {
                return (
                  <div key={item.id} className='flex justify-start' role='alert'>
                    <p className='max-w-[92%] whitespace-pre-wrap break-words rounded-2xl border border-red-300 bg-red-50 px-3 py-2 text-sm font-medium text-red-800'>
                      {item.text}
                    </p>
                  </div>
                )
              }

              if (item.kind === 'user') {
                return (
                  <div key={item.id} className='flex justify-end'>
                    <p className='max-w-[85%] whitespace-pre-wrap break-words rounded-2xl bg-[#5f6FFF] px-3 py-2 text-sm text-white'>
                      {item.text}
                    </p>
                  </div>
                )
              }

              return (
                <div key={item.id} className='flex justify-start'>
                  <p className='max-w-[92%] whitespace-pre-wrap break-words rounded-2xl border border-gray-200 bg-white px-3 py-2 text-sm text-zinc-700'>
                    {item.text}
                  </p>
                </div>
              )
            })}

            {sending && (
              <div className='flex justify-start' role='status' aria-live='polite'>
                <div className='flex items-center gap-2 rounded-2xl border border-gray-200 bg-white px-3 py-2 text-xs text-gray-500'>
                  <span className='h-4 w-4 animate-spin rounded-full border-2 border-gray-300 border-t-[#5f6FFF]' />
                  Checking...
                </div>
              </div>
            )}
          </div>

          {error && (
            <div
              className={`mx-3 mt-2 rounded-lg border px-3 py-2 text-xs ${
                error.rateLimit
                  ? 'border-amber-200 bg-amber-50 text-amber-800'
                  : 'border-red-200 bg-red-50 text-red-700'
              }`}
              role='alert'
            >
              <p>{error.message}</p>
              {error.rateLimit && lastRequest && (
                <button
                  type='button'
                  onClick={() => submitMessage(lastRequest.message)}
                  disabled={sending}
                  className='mt-1 font-medium underline underline-offset-2 disabled:opacity-60'
                >
                  Try again
                </button>
              )}
            </div>
          )}

          <form
            className='flex items-end gap-2 border-t border-gray-200 bg-white p-3'
            onSubmit={(event) => {
              event.preventDefault()
              submitMessage()
            }}
          >
            <textarea
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              maxLength={MAX_CHAT_MESSAGE_LENGTH}
              rows={2}
              placeholder='Ask about doctors or appointments...'
              aria-label='Message the assistant'
              className='max-h-28 flex-1 resize-none rounded-lg border border-gray-300 px-3 py-2 text-sm text-zinc-700 outline-none focus:border-[#5f6FFF]'
            />
            <button
              type='submit'
              disabled={sending || !draft.trim()}
              className='rounded-full bg-[#5f6FFF] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#4f5fe0] disabled:cursor-not-allowed disabled:opacity-60'
            >
              {sending ? 'Sending...' : 'Send'}
            </button>
          </form>
      </section>
    </>
  )
}

export default AiAssistant
