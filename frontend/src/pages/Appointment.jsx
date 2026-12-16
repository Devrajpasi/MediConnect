import React, { useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { useParams } from 'react-router-dom'
import { AppContext } from '../context/AppContext'
import { assets } from '../assets/assets'
import RelatedDoctors from '../components/RelatedDoctors'
import { ErrorState, LoadingState } from '../components/AsyncStates'

const DAYS_OF_WEEK = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT']

const buildSlots = () => {
  const slots = []
  const today = new Date()

  for (let day = 0; day < 7; day += 1) {
    const current = new Date(today)
    current.setDate(today.getDate() + day)

    const end = new Date(today)
    end.setDate(today.getDate() + day)
    end.setHours(21, 0, 0, 0)

    if (day === 0) {
      current.setHours(current.getHours() > 10 ? current.getHours() + 1 : 10)
      current.setMinutes(current.getMinutes() > 30 ? 30 : 0)
    } else {
      current.setHours(10, 0, 0, 0)
    }

    const daySlots = []
    while (current < end) {
      daySlots.push({
        datetime: new Date(current),
        time: current.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      })
      current.setMinutes(current.getMinutes() + 30)
    }
    slots.push(daySlots)
  }

  return slots
}

const Appointment = () => {
  const { docId } = useParams()
  const { getDoctor, currencySymbol } = useContext(AppContext)
  const [docInfo, setDocInfo] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [slotIndex, setSlotIndex] = useState(0)
  const [slotTime, setSlotTime] = useState('')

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

  const docSlots = useMemo(() => docInfo ? buildSlots() : [], [docInfo])

  useEffect(() => {
    setSlotIndex(0)
    setSlotTime('')
  }, [docId, docInfo])

  if (loading) return <LoadingState label='Loading doctor profile...' />
  if (error) return <ErrorState message={error} onRetry={loadDoctor} />
  if (!docInfo) return null

  return (
    <div>
      <div className='flex flex-col gap-4 sm:flex-row'>
        <div>
          <img
            className='w-full rounded-lg bg-[#5f6FFF] sm:max-w-72'
            src={docInfo.image || assets.profile_pic}
            alt={docInfo.name}
          />
        </div>

        <div className='mx-2 mt-2 flex-1 rounded-lg border border-gray-300 bg-white p-8 py-7 sm:mx-0 sm:mt-0'>
          <p className='flex items-center gap-2 text-2xl font-medium text-gray-900'>
            {docInfo.name}
            <img className='w-5' src={assets.verified_icon} alt='Verified' />
          </p>
          <div className='mt-1 flex flex-wrap items-center gap-2 text-sm text-gray-600'>
            <p>{docInfo.degree} - {docInfo.speciality}</p>
            <button type='button' className='rounded-full border px-2 py-0.5 text-xs'>
              {docInfo.experience}
            </button>
          </div>

          <div>
            <p className='mt-3 flex items-center gap-1 text-sm font-medium text-gray-900'>
              About <img src={assets.info_icon} alt='' />
            </p>
            <p className='mt-1 max-w-3xl text-sm text-gray-500'>{docInfo.about}</p>
          </div>

          <p className='mt-4 text-sm font-medium text-gray-500'>
            Appointment fee:{' '}
            <span className='text-gray-700'>
              {currencySymbol} {docInfo.fee}
            </span>
          </p>

          {docInfo.address && (
            <p className='mt-1 text-sm text-gray-500'>
              {[docInfo.address.line1, docInfo.address.line2, docInfo.address.city]
                .filter(Boolean)
                .join(', ') || 'Address not provided'}
            </p>
          )}
        </div>
      </div>

      <div className='mt-8 font-medium text-gray-700 sm:ml-72 sm:pl-4'>
        <p>Booking slots</p>

        {!docInfo.available ? (
          <p className='mt-4 text-sm font-normal text-gray-500'>
            This doctor is not currently accepting appointments.
          </p>
        ) : (
          <>
            <div className='mt-4 flex gap-3 overflow-x-auto pb-2'>
              {docSlots.map((daySlots, index) => (
                <button
                  type='button'
                  key={daySlots[0]?.datetime.toISOString() || index}
                  onClick={() => {
                    setSlotIndex(index)
                    setSlotTime('')
                  }}
                  className={`min-w-16 shrink-0 rounded-full py-4 text-center transition-colors ${slotIndex === index ? 'bg-[#5f6FFF] text-white' : 'border border-gray-200'}`}
                >
                  <p className='text-xs'>
                    {daySlots[0] ? DAYS_OF_WEEK[daySlots[0].datetime.getDay()] : '—'}
                  </p>
                  <p className='text-lg'>{daySlots[0]?.datetime.getDate()}</p>
                </button>
              ))}
            </div>

            <div className='mt-4 flex flex-wrap gap-3'>
              {docSlots[slotIndex]?.length ? (
                docSlots[slotIndex].map((slot) => (
                  <button
                    type='button'
                    key={slot.datetime.toISOString()}
                    onClick={() => setSlotTime(slot.time)}
                    className={`rounded-full border px-5 py-2 text-sm font-normal transition-colors ${slotTime === slot.time ? 'border-[#5f6FFF] bg-[#5f6FFF] text-white' : 'border-gray-200 hover:border-[#5f6FFF]'}`}
                  >
                    {slot.time}
                  </button>
                ))
              ) : (
                <p className='text-sm font-normal text-gray-500'>No slots left for this day.</p>
              )}
            </div>

            <p className='mt-6 text-sm font-normal text-gray-600' aria-live='polite'>
              {slotTime
                ? `${slotTime} selected. Appointment confirmation will be enabled with the booking API.`
                : 'Select a time slot to continue.'}
            </p>
          </>
        )}
      </div>

      <RelatedDoctors docId={docId} speciality={docInfo.speciality} />
    </div>
  )
}

export default Appointment
