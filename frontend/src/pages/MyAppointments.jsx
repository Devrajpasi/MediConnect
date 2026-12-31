import React, { useCallback, useContext, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AppContext } from '../context/AppContext'
import { assets } from '../assets/assets'
import { EmptyState, ErrorState, LoadingState } from '../components/AsyncStates'
import { ApprovedConsultationSummary } from '../ai/ConsultationSummaryPanel'

const statusStyles = {
  booked: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  cancelled: 'border-rose-200 bg-rose-50 text-rose-700',
  completed: 'border-slate-200 bg-slate-100 text-slate-600'
}

const statusClass = (status) => statusStyles[status] || 'border-slate-200 bg-slate-100 text-slate-600'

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
    <div className='py-6 sm:py-8'>
      <div className='flex flex-wrap items-end justify-between gap-3 border-b border-slate-200/80 pb-5'>
        <div>
          <p className='text-xs font-semibold uppercase tracking-wider text-brand'>Schedule</p>
          <h1 className='mt-1 font-display text-2xl font-semibold tracking-tight text-slate-900'>
            My appointments
          </h1>
        </div>
        {!loading && !error && (
          <span className='rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-600'>
            {appointments.length} {appointments.length === 1 ? 'appointment' : 'appointments'}
          </span>
        )}
      </div>

      {actionError && (
        <p className='mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700' role='alert'>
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
                  className='surface-card grid gap-5 p-5 sm:grid-cols-[120px_1fr_auto]'
                >
                  <img
                    className='h-32 w-full rounded-xl bg-indigo-50/70 object-cover object-top'
                    src={appointment.doctorImage || assets.profile_pic}
                    alt={appointment.doctorName}
                  />

                  <div className='text-sm text-slate-600'>
                    <div className='flex flex-wrap items-center gap-2.5'>
                      <h2 className='font-display text-base font-semibold text-slate-900'>{appointment.doctorName}</h2>
                      <span className={`rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize ${statusClass(appointment.status)}`}>
                        {appointment.status}
                      </span>
                    </div>
                    <p className='mt-0.5 text-slate-500'>{appointment.degree} · {appointment.speciality}</p>
                    {appointment.address && (
                      <p className='mt-1 text-xs text-slate-500'>
                        {[appointment.address.line1, appointment.address.line2, appointment.address.city]
                          .filter(Boolean)
                          .join(', ') || 'Address not provided'}
                      </p>
                    )}
                    <div className='mt-3 flex flex-wrap gap-x-6 gap-y-1 text-xs'>
                      <p>
                        <span className='font-medium text-slate-700'>Date &amp; time: </span>
                        {appointment.slotDate} at {appointment.slotTime}
                      </p>
                      <p>
                        <span className='font-medium text-slate-700'>Fee: </span>
                        {currencySymbol}{appointment.fee}
                      </p>
                    </div>
                    {appointment.notes && (
                      <p className='mt-2 rounded-lg bg-slate-50 px-3 py-1.5 text-xs text-slate-600'>
                        <span className='font-medium text-slate-700'>Notes: </span>
                        {appointment.notes}
                      </p>
                    )}
                  </div>

                  <div className='flex flex-col justify-end gap-2'>
                    {canCancel ? (
                      <button
                        type='button'
                        onClick={() => handleCancel(appointment.id)}
                        disabled={cancellingId === appointment.id}
                        className='rounded-xl border border-rose-200 bg-white px-4 py-2 text-xs font-medium text-rose-600 transition-colors hover:border-rose-300 hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-60'
                      >
                        {cancellingId === appointment.id ? 'Cancelling...' : 'Cancel appointment'}
                      </button>
                    ) : (
                      <p className='text-center text-xs text-slate-400'>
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
          className='btn-primary rounded-full px-8 py-2.5'
        >
          {user ? 'Browse more doctors' : 'Log in to book'}
        </button>
      </div>
    </div>
  )
}

export default MyAppointments
