import React, { useCallback, useContext, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AppContext } from '../context/AppContext'
import { assets } from '../assets/assets'
import { EmptyState, ErrorState, LoadingState } from '../components/AsyncStates'
import { ApprovedConsultationSummary } from '../ai/ConsultationSummaryPanel'

const statusStyles = {
  booked: 'bg-green-50 text-green-700',
  cancelled: 'bg-red-50 text-red-700',
  completed: 'bg-gray-100 text-gray-600'
}

const MyAppointments = () => {
  const navigate = useNavigate()
  const {
    user,
    currencySymbol,
    getMyAppointments,
    cancelAppointment
  } = useContext(AppContext)

  const [appointments, setAppointments] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [cancellingId, setCancellingId] = useState('')
  const [actionError, setActionError] = useState('')

  const loadAppointments = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const data = await getMyAppointments()
      setAppointments(data.appointments || [])
    } catch (fetchError) {
      setError(fetchError.message || 'Could not load appointments')
    } finally {
      setLoading(false)
    }
  }, [getMyAppointments])

  useEffect(() => {
    loadAppointments()
  }, [loadAppointments])

  const handleCancel = async (id) => {
    setCancellingId(id)
    setActionError('')
    try {
      await cancelAppointment(id)
      await loadAppointments()
    } catch (cancelError) {
      setActionError(cancelError.message || 'Could not cancel this appointment')
    } finally {
      setCancellingId('')
    }
  }

  return (
    <div>
      <div className='mt-12 flex flex-wrap items-center justify-between gap-3 border-b pb-3'>
        <p className='font-medium text-zinc-700'>My appointments</p>
        {!loading && !error && (
          <p className='text-sm text-gray-500'>
            {appointments.length} {appointments.length === 1 ? 'appointment' : 'appointments'}
          </p>
        )}
      </div>

      {actionError && (
        <p className='mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700' role='alert'>
          {actionError}
        </p>
      )}

      <div className='mt-6'>
        {loading ? (
          <LoadingState label='Loading appointments...' />
        ) : error ? (
          <ErrorState message={error} onRetry={loadAppointments} />
        ) : appointments.length === 0 ? (
          <EmptyState message='You have no appointments yet. Browse doctors to book your first consultation.' />
        ) : (
          <div className='flex flex-col gap-4'>
            {appointments.map((appointment) => {
              const canCancel = appointment.status === 'booked' && new Date(appointment.slotStart) > new Date()

              return (
                <article
                  key={appointment.id}
                  className='grid gap-4 rounded-xl border border-gray-200 bg-white p-4 sm:grid-cols-[120px_1fr_auto]'
                >
                  <img
                    className='h-32 w-full rounded-lg bg-blue-50 object-cover'
                    src={appointment.doctorImage || assets.profile_pic}
                    alt={appointment.doctorName}
                  />

                  <div className='text-sm text-zinc-600'>
                    <div className='flex flex-wrap items-center gap-2'>
                      <p className='font-semibold text-neutral-800'>{appointment.doctorName}</p>
                      <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${statusStyles[appointment.status] || statusStyles.completed}`}>
                        {appointment.status}
                      </span>
                    </div>
                    <p>{appointment.degree} - {appointment.speciality}</p>
                    {appointment.address && (
                      <p className='mt-1 text-xs text-gray-500'>
                        {[appointment.address.line1, appointment.address.line2, appointment.address.city]
                          .filter(Boolean)
                          .join(', ') || 'Address not provided'}
                      </p>
                    )}
                    <p className='mt-2'>
                      <span className='font-medium text-neutral-700'>Date &amp; time: </span>
                      {appointment.slotDate} at {appointment.slotTime}
                    </p>
                    <p>
                      <span className='font-medium text-neutral-700'>Fee: </span>
                      {currencySymbol} {appointment.fee}
                    </p>
                  </div>

                  <div className='flex flex-col justify-end gap-2'>
                    {canCancel ? (
                      <button
                        type='button'
                        onClick={() => handleCancel(appointment.id)}
                        disabled={cancellingId === appointment.id}
                        className='rounded border border-red-300 px-5 py-2 text-sm text-red-600 transition-colors hover:bg-red-600 hover:text-white disabled:cursor-not-allowed disabled:opacity-60'
                      >
                        {cancellingId === appointment.id ? 'Cancelling...' : 'Cancel appointment'}
                      </button>
                    ) : (
                      <p className='text-center text-sm text-gray-400'>
                        {appointment.status === 'cancelled' ? 'Cancelled' : 'Appointment closed'}
                      </p>
                    )}
                    <ApprovedConsultationSummary appointmentId={appointment.id} status={appointment.status} />
                  </div>
                </article>
              )
            })}
          </div>
        )}
      </div>

      <div className='mt-8 flex justify-center'>
        <button
          type='button'
          onClick={() => {
            navigate(user ? '/doctors' : '/login')
            window.scrollTo(0, 0)
          }}
          className='rounded-full bg-[#5f6FFF] px-10 py-3 text-sm text-white transition-colors hover:bg-[#4f5fe0]'
        >
          {user ? 'Browse more doctors' : 'Log in to book'}
        </button>
      </div>
    </div>
  )
}

export default MyAppointments
