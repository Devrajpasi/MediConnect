import React, { useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { AppContext } from '../context/AppContext'
import { assets } from '../assets/assets'
import RelatedDoctors from '../components/RelatedDoctors'
import { ErrorState, LoadingState } from '../components/AsyncStates'

const DAYS_OF_WEEK = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT']
const SLOT_MINUTES = 30
const OPEN_HOUR = 10
const CLOSE_HOUR = 21
const MAX_NOTES_LENGTH = 500

const roundUpToSlot = (date) => {
  const result = new Date(date)
  result.setSeconds(0, 0)
  const minutes = result.getMinutes()

  if (minutes === 0) return result
  if (minutes < SLOT_MINUTES) {
    result.setMinutes(SLOT_MINUTES)
  } else {
    result.setMinutes(0)
    // Clamping keeps late-evening times from rolling into the next day (24:00).
    result.setHours(Math.min(result.getHours() + 1, CLOSE_HOUR))
  }
  return result
}

const buildSlots = () => {
  const slots = []
  const now = new Date()
  const earliest = roundUpToSlot(new Date(now.getTime() + 1000))

  for (let day = 0; day < 7; day += 1) {
    const start = new Date(now)
    start.setDate(now.getDate() + day)
    start.setHours(OPEN_HOUR, 0, 0, 0)

    const end = new Date(start)
    end.setHours(CLOSE_HOUR, 0, 0, 0)

    // Date arithmetic avoids mutating a shared Date into hour 24.
    let current = day === 0
      ? new Date(Math.max(start.getTime(), earliest.getTime()))
      : new Date(start)

    const daySlots = []
    while (current < end) {
      daySlots.push({
        datetime: new Date(current),
        time: current.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      })
      current = new Date(current.getTime() + SLOT_MINUTES * 60 * 1000)
    }
    slots.push(daySlots)
  }

  return slots
}

const toLocalDateString = (date) => {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

const Appointment = () => {
  const { docId } = useParams()
  const navigate = useNavigate()
  const {
    getDoctor,
    getBookedSlots,
    bookAppointment,
    currencySymbol
  } = useContext(AppContext)

  const [docInfo, setDocInfo] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [slotIndex, setSlotIndex] = useState(0)
  const [selectedSlot, setSelectedSlot] = useState(null)
  const [bookedSlots, setBookedSlots] = useState([])
  const [slotsError, setSlotsError] = useState('')
  const [booking, setBooking] = useState(false)
  const [bookError, setBookError] = useState('')
  const [notes, setNotes] = useState('')
  const [todayKey, setTodayKey] = useState(() => new Date().toDateString())

  const loadDoctor = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const data = await getDoctor(docId)
      setDocInfo(data.doctor)
    } catch (fetchError) {
      setError(fetchError.message || 'Could not load this doctor')
    } finally {
      setLoading(false)
    }
  }, [getDoctor, docId])

  useEffect(() => {
    loadDoctor()
  }, [loadDoctor])

  const loadBookedSlots = useCallback(async () => {
    setSlotsError('')
    try {
      const data = await getBookedSlots(docId)
      setBookedSlots(data.slots || [])
    } catch (fetchError) {
      setSlotsError(fetchError.message || 'Could not check booked slots')
    }
  }, [getBookedSlots, docId])

  useEffect(() => {
    if (docInfo?.available) loadBookedSlots()
  }, [docInfo, loadBookedSlots])

  useEffect(() => {
    let midnightTimer
    const scheduleMidnight = () => {
      const now = new Date()
      const nextMidnight = new Date(now)
      nextMidnight.setHours(24, 0, 0, 0)
      midnightTimer = window.setTimeout(() => {
        setTodayKey(new Date().toDateString())
        scheduleMidnight()
      }, nextMidnight.getTime() - now.getTime() + 1000)
    }

    scheduleMidnight()
    const onFocus = () => setTodayKey(new Date().toDateString())
    window.addEventListener('focus', onFocus)

    return () => {
      window.clearTimeout(midnightTimer)
      window.removeEventListener('focus', onFocus)
    }
  }, [])

  const docSlots = useMemo(() => {
    // Recompute the slot grid after midnight even when doctor data is unchanged.
    void todayKey
    return docInfo ? buildSlots() : []
  }, [docInfo, todayKey])
  const bookedSet = useMemo(() => new Set(bookedSlots), [bookedSlots])

  useEffect(() => {
    setSlotIndex(0)
    setSelectedSlot(null)
    setBookError('')
  }, [docId, docInfo, todayKey])

  useEffect(() => {
    setNotes('')
  }, [docId])

  useEffect(() => {
    if (selectedSlot && bookedSet.has(selectedSlot.datetime.toISOString())) {
      setSelectedSlot(null)
    }
  }, [bookedSet, selectedSlot])

  const handleBooking = async () => {
    if (!selectedSlot || booking) return

    setBooking(true)
    setBookError('')
    try {
      await bookAppointment({
        doctorId: docInfo._id,
        slotStart: selectedSlot.datetime.toISOString(),
        slotTime: selectedSlot.time,
        slotDate: toLocalDateString(selectedSlot.datetime),
        notes: notes.trim()
      })
      navigate('/my-appointments')
    } catch (submitError) {
      const details = submitError.details?.map((item) => item.message).join(' ')
      setBookError([submitError.message, details].filter(Boolean).join(' '))
      await loadBookedSlots()
    } finally {
      setBooking(false)
    }
  }

  if (loading) return <LoadingState label='Loading doctor profile...' />
  if (error) return <ErrorState message={error} onRetry={loadDoctor} />
  if (!docInfo) return null

  return (
    <div className='py-6 sm:py-8'>
      <div className='grid gap-6 lg:grid-cols-[288px_1fr]'>
        <div className='overflow-hidden rounded-2xl border border-slate-200/80 bg-indigo-50/70 shadow-xs'>
          <img
            className='h-full max-h-80 w-full object-cover object-top lg:max-h-none'
            src={docInfo.image || assets.profile_pic}
            alt={docInfo.name}
          />
        </div>

        <div className='surface-card flex flex-col justify-between p-6 sm:p-8'>
          <div>
            <div className='flex flex-wrap items-center gap-2.5'>
              <h1 className='font-display text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl'>
                {docInfo.name}
              </h1>
              <img className='h-5 w-5' src={assets.verified_icon} alt='Verified doctor' />
            </div>

            <div className='mt-2 flex flex-wrap items-center gap-2.5 text-sm text-slate-600'>
              <span>{docInfo.degree} · {docInfo.speciality}</span>
              <span className='rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs font-medium text-slate-700'>
                {docInfo.experience}
              </span>
            </div>

            <div className='mt-5 border-t border-slate-100 pt-5'>
              <p className='flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500'>
                About <img className='h-3.5 w-3.5' src={assets.info_icon} alt='' />
              </p>
              <p className='mt-2 max-w-3xl text-sm leading-relaxed text-slate-600'>{docInfo.about}</p>
            </div>
          </div>

          <div className='mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-5'>
            <div>
              <p className='text-xs font-medium text-slate-500'>Consultation fee</p>
              <p className='mt-0.5 font-display text-xl font-semibold text-slate-900'>
                {currencySymbol}{docInfo.fee}
              </p>
            </div>

            {docInfo.address && (
              <div className='text-sm text-slate-500 sm:text-right'>
                <p className='text-xs font-medium text-slate-400'>Clinic address</p>
                <p className='mt-0.5 text-slate-700'>
                  {[docInfo.address.line1, docInfo.address.line2, docInfo.address.city]
                    .filter(Boolean)
                    .join(', ') || 'Address not provided'}
                </p>
              </div>
            )}
          </div>
        </div>
      </div>

      <section className='surface-card mt-8 p-6 sm:p-8'>
        <h2 className='font-display text-lg font-semibold text-slate-900'>Select a booking slot</h2>
        <p className='mt-1 text-sm text-slate-500'>Choose a day and available 30-minute window.</p>

        {!docInfo.available ? (
          <p className='mt-5 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600'>
            This doctor is not currently accepting appointments.
          </p>
        ) : (
          <>
            {slotsError && (
              <p className='mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800' role='status'>
                {slotsError} You can still try booking; the server will confirm availability.
              </p>
            )}

            <div className='no-scrollbar mt-5 flex gap-3 overflow-x-auto pb-2'>
              {docSlots.map((daySlots, index) => (
                <button
                  type='button'
                  key={daySlots[0]?.datetime.toISOString() || index}
                  onClick={() => {
                    setSlotIndex(index)
                    setSelectedSlot(null)
                    setBookError('')
                  }}
                  className={`flex min-w-[72px] shrink-0 flex-col items-center rounded-2xl border py-3.5 text-center transition-all duration-150 ${
                    slotIndex === index
                      ? 'border-brand bg-brand text-white shadow-[0_4px_12px_rgba(79,70,229,0.25)]'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  <span className={`text-[11px] font-semibold uppercase tracking-wider ${slotIndex === index ? 'text-indigo-100' : 'text-slate-400'}`}>
                    {daySlots[0] ? DAYS_OF_WEEK[daySlots[0].datetime.getDay()] : '—'}
                  </span>
                  <span className='mt-1 font-display text-lg font-semibold'>
                    {daySlots[0]?.datetime.getDate()}
                  </span>
                </button>
              ))}
            </div>

            <div className='mt-5 flex flex-wrap gap-2.5'>
              {docSlots[slotIndex]?.length ? (
                docSlots[slotIndex].map((slot) => {
                  const start = slot.datetime.toISOString()
                  const isBooked = bookedSet.has(start)
                  const isSelected = selectedSlot?.datetime.toISOString() === start

                  return (
                    <button
                      type='button'
                      key={start}
                      disabled={isBooked}
                      onClick={() => {
                        setSelectedSlot(slot)
                        setBookError('')
                      }}
                      className={`rounded-xl border px-4 py-2 text-sm font-medium transition-all duration-150 ${
                        isBooked
                          ? 'cursor-not-allowed border-slate-100 bg-slate-50 text-slate-300 line-through'
                          : isSelected
                            ? 'border-brand bg-brand text-white shadow-xs'
                            : 'border-slate-200 bg-white text-slate-700 hover:border-indigo-300 hover:bg-indigo-50/40'
                      }`}
                    >
                      {slot.time}
                    </button>
                  )
                })
              ) : (
                <p className='text-sm text-slate-500'>No slots left for this day.</p>
              )}
            </div>

            <label className='mt-6 block text-sm font-medium text-slate-700'>
              Notes for the doctor <span className='font-normal text-slate-400'>(optional)</span>
              <textarea
                rows={3}
                value={notes}
                maxLength={MAX_NOTES_LENGTH}
                onChange={(event) => setNotes(event.target.value)}
                placeholder='Share any symptoms or details the doctor should know'
                className='input-field mt-2'
              />
              <span className='mt-1 block text-right text-xs font-normal text-slate-400'>
                {notes.length}/{MAX_NOTES_LENGTH}
              </span>
            </label>

            {bookError && (
              <p className='mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700' role='alert'>
                {bookError}
              </p>
            )}

            <div className='mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-5'>
              <p className='text-sm text-slate-600' aria-live='polite'>
                {selectedSlot
                  ? `Selected: ${selectedSlot.time} on ${toLocalDateString(selectedSlot.datetime)}`
                  : 'Select a time slot above to continue.'}
              </p>
              <button
                type='button'
                onClick={handleBooking}
                disabled={!selectedSlot || booking}
                className='btn-primary rounded-full px-8 py-2.5'
              >
                {booking ? 'Booking...' : 'Confirm appointment'}
              </button>
            </div>
          </>
        )}
      </section>

      <RelatedDoctors docId={docId} speciality={docInfo.speciality} />
    </div>
  )
}

export default Appointment
