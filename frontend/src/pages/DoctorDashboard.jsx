import React, { useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AppContext } from '../context/AppContext'
import { assets } from '../assets/assets'
import { SPECIALITIES } from '../utils/constants'
import { EmptyState, ErrorState, LoadingState } from '../components/AsyncStates'
import { ConsultationSummaryPanel } from '../ai/ConsultationSummaryPanel'
import { AskLabReportsPanel } from '../ai/AskLabReportsPanel'

const EMPTY_ADDRESS = { line1: '', line2: '', city: '', state: '', pincode: '' }

const toForm = (doctor) => ({
  name: doctor?.name || '',
  speciality: doctor?.speciality || SPECIALITIES[0],
  degree: doctor?.degree || '',
  experience: doctor?.experience || '',
  fee: doctor?.fee ?? '',
  about: doctor?.about || '',
  address: { ...EMPTY_ADDRESS, ...(doctor?.address || {}) }
})

const validateForm = (form) => {
  const errors = []

  if (form.name.trim().length < 2 || form.name.trim().length > 100) {
    errors.push('Name must be between 2 and 100 characters.')
  }
  if (!SPECIALITIES.includes(form.speciality)) {
    errors.push('Choose a valid speciality.')
  }
  if (form.degree.trim().length < 2 || form.degree.trim().length > 100) {
    errors.push('Qualification must be between 2 and 100 characters.')
  }
  if (form.experience.trim().length < 1 || form.experience.trim().length > 50) {
    errors.push('Experience must be between 1 and 50 characters.')
  }
  if (form.about.trim().length < 10 || form.about.trim().length > 1000) {
    errors.push('Bio must be between 10 and 1000 characters.')
  }
  if (!Number.isFinite(Number(form.fee)) || Number(form.fee) <= 0) {
    errors.push('Consultation fee must be greater than zero.')
  }
  if (form.address.line1.trim().length < 3 || form.address.line1.trim().length > 200) {
    errors.push('Practice address must be between 3 and 200 characters.')
  }
  Object.entries(form.address).forEach(([field, value]) => {
    if (String(value ?? '').length > 200) errors.push(`${field} must be under 200 characters.`)
  })

  return errors
}

const statusStyles = {
  booked: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  cancelled: 'border-rose-200 bg-rose-50 text-rose-700',
  completed: 'border-slate-200 bg-slate-100 text-slate-600'
}

const statusClass = (status) => statusStyles[status] || 'border-slate-200 bg-slate-100 text-slate-600'

const filters = [
  { key: 'all', label: 'All' },
  { key: 'booked', label: 'Active' },
  { key: 'completed', label: 'Completed' },
  { key: 'cancelled', label: 'Cancelled' }
]

const formatDateTime = (value) => new Date(value).toLocaleString([], {
  dateStyle: 'medium',
  timeStyle: 'short'
})

const DoctorDashboard = () => {
  const navigate = useNavigate()
  const {
    user,
    doctorProfile,
    currencySymbol,
    refreshSession,
    getDoctorDashboard,
    updateDoctorProfile,
    uploadImage,
    updateDoctorAvailability,
    getDoctorAppointments,
    getDoctorStats,
    updateDoctorAppointmentStatus
  } = useContext(AppContext)

  const verificationStatus = doctorProfile?.verification?.status || 'pending'
  const isApproved = verificationStatus === 'approved'

  const [profile, setProfile] = useState(null)
  const [appointments, setAppointments] = useState([])
  const [stats, setStats] = useState(null)
  const [loading, setLoading] = useState(isApproved)
  const [error, setError] = useState('')
  const [filter, setFilter] = useState('all')
  const [availabilitySaving, setAvailabilitySaving] = useState(false)
  const [availabilityError, setAvailabilityError] = useState('')
  const [actionId, setActionId] = useState('')
  const [actionError, setActionError] = useState('')
  const [form, setForm] = useState(() => toForm(doctorProfile))
  const [isEditing, setIsEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [imageSaving, setImageSaving] = useState(false)
  const [profileMessage, setProfileMessage] = useState('')
  const [profileError, setProfileError] = useState('')

  const loadDashboard = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const [profileData, appointmentsData, statsData] = await Promise.all([
        getDoctorDashboard(),
        getDoctorAppointments(),
        getDoctorStats()
      ])

      setProfile(profileData.doctor)
      setAppointments(appointmentsData.appointments || [])
      setStats(statsData.stats)
      setForm(toForm(profileData.doctor))
    } catch (fetchError) {
      setError(fetchError.message || 'Could not load your dashboard')
    } finally {
      setLoading(false)
    }
  }, [getDoctorDashboard, getDoctorAppointments, getDoctorStats])

  useEffect(() => {
    if (isApproved) loadDashboard()
  }, [isApproved, loadDashboard])

  // Admin approvals/rejections should appear without a full page reload.
  useEffect(() => {
    const syncSession = () => {
      refreshSession().catch(() => {
        // Keep the cached verification state if the server is unreachable.
      })
    }

    syncSession()
    window.addEventListener('focus', syncSession)
    return () => window.removeEventListener('focus', syncSession)
  }, [refreshSession])

  const visibleAppointments = useMemo(() => (
    filter === 'all' ? appointments : appointments.filter((item) => item.status === filter)
  ), [appointments, filter])

  const handleAvailability = async (event) => {
    const available = event.target.checked
    setAvailabilitySaving(true)
    setAvailabilityError('')
    try {
      await updateDoctorAvailability(available)
      setProfile((previous) => previous ? { ...previous, available } : previous)
    } catch (toggleError) {
      setAvailabilityError(toggleError.message || 'Could not update availability')
    } finally {
      setAvailabilitySaving(false)
    }
  }

  const handleAppointmentStatus = async (id, status) => {
    setActionId(id)
    setActionError('')
    try {
      await updateDoctorAppointmentStatus(id, status)
      setAppointments((previous) => previous.map((item) => (
        item.id === id ? { ...item, status } : item
      )))
      const statsData = await getDoctorStats()
      setStats(statsData.stats)
    } catch (statusError) {
      setActionError(statusError.message || 'Could not update this appointment')
    } finally {
      setActionId('')
    }
  }

  const setField = (field, value) => {
    setForm((previous) => ({ ...previous, [field]: value }))
  }

  const setAddressField = (field, value) => {
    setForm((previous) => ({
      ...previous,
      address: { ...previous.address, [field]: value }
    }))
  }

  const handleSaveProfile = async (event) => {
    event.preventDefault()
    const validationErrors = validateForm(form)
    if (validationErrors.length) {
      setProfileError(validationErrors.join(' '))
      setProfileMessage('')
      return
    }

    setSaving(true)
    setProfileError('')
    setProfileMessage('')
    try {
      const data = await updateDoctorProfile({
        name: form.name.trim(),
        speciality: form.speciality,
        degree: form.degree.trim(),
        experience: form.experience.trim(),
        fee: Number(form.fee),
        about: form.about.trim(),
        address: form.address
      })
      setProfile(data.doctor)
      setForm(toForm(data.doctor))
      setIsEditing(false)
      setProfileMessage(data.message || 'Profile updated successfully.')
    } catch (saveError) {
      const details = saveError.details?.map((item) => item.message).join(' ')
      setProfileError([saveError.message, details].filter(Boolean).join(' '))
    } finally {
      setSaving(false)
    }
  }

  const handleCancelEdit = () => {
    setForm(toForm(profile || doctorProfile))
    setIsEditing(false)
    setProfileError('')
    setProfileMessage('')
  }

  const handleImageChange = async (event) => {
    const file = event.target.files?.[0]
    if (!file) return

    setImageSaving(true)
    setProfileError('')
    setProfileMessage('')

    try {
      if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(file.type)) {
        throw new Error('Choose a JPEG, PNG, WebP or GIF image.')
      }
      if (file.size > 5 * 1024 * 1024) {
        throw new Error('Choose an image smaller than 5 MB.')
      }

      const image = await uploadImage(file)
      const data = await updateDoctorProfile({ image })
      setProfile(data.doctor)
      setProfileMessage('Profile photo updated.')
    } catch (uploadError) {
      setProfileError(uploadError.message || 'Could not upload this photo.')
    } finally {
      event.target.value = ''
      setImageSaving(false)
    }
  }

  if (!isApproved) {
    const isRejected = verificationStatus === 'rejected'
    return (
      <div className='mx-auto max-w-2xl py-12'>
        <div className='rounded-2xl border border-amber-200/80 bg-amber-50/80 p-8 text-center shadow-xs'>
          <p className='text-xs font-semibold uppercase tracking-wider text-amber-700'>Doctor dashboard</p>
          <h1 className='mt-2 font-display text-2xl font-semibold text-amber-900'>
            {isRejected ? 'Application not approved' : 'Verification pending'}
          </h1>
          <p className='mx-auto mt-3 max-w-lg text-sm leading-relaxed text-amber-800'>
            {isRejected
              ? 'Your doctor application was not approved. Please contact support if you believe this is a mistake.'
              : 'An admin needs to review your credentials before you can manage appointments. Your profile stays hidden from patients until then.'}
          </p>
          <button
            type='button'
            onClick={() => navigate('/')}
            className='btn-primary mt-6 rounded-full px-8 py-2.5'
          >
            Back to home
          </button>
        </div>
      </div>
    )
  }

  const statCards = [
    { label: 'Total appointments', value: stats?.total ?? '—' },
    { label: 'Upcoming', value: stats?.upcoming ?? '—' },
    { label: 'Completed', value: stats?.completed ?? '—' },
    { label: 'Completed earnings', value: stats ? `${currencySymbol} ${stats.earnings}` : '—' }
  ]

  return (
    <div className='mx-auto max-w-6xl py-6 sm:py-8'>
      <header className='flex flex-wrap items-end justify-between gap-5 border-b border-slate-200/80 pb-6'>
        <div>
          <p className='text-xs font-semibold uppercase tracking-wider text-brand'>Doctor workspace</p>
          <h1 className='mt-1 font-display text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl'>
            Doctor dashboard
          </h1>
          <p className='mt-1 text-sm text-slate-500'>
            {profile?.speciality || doctorProfile?.speciality} · {user?.email}
          </p>
        </div>

        <div className='flex flex-wrap items-center gap-3'>
          <span className='rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700'>
            Verified
          </span>
          <label className='flex cursor-pointer items-center gap-2.5 rounded-full border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 shadow-xs transition-colors hover:border-slate-300'>
            <input
              type='checkbox'
              checked={profile?.available ?? false}
              onChange={handleAvailability}
              disabled={availabilitySaving || loading}
              className='h-4 w-4 accent-brand disabled:cursor-not-allowed'
            />
            {availabilitySaving ? 'Saving...' : 'Accepting appointments'}
          </label>
        </div>
      </header>

      {availabilityError && (
        <p className='mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700' role='alert'>
          {availabilityError}
        </p>
      )}
      {actionError && (
        <p className='mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700' role='alert'>
          {actionError}
        </p>
      )}

      <div className='mt-8'>
        {loading ? (
          <LoadingState label='Loading your dashboard...' />
        ) : error ? (
          <ErrorState message={error} onRetry={loadDashboard} />
        ) : (
          <>
            <section className='grid gap-4 sm:grid-cols-2 lg:grid-cols-4' aria-label='Dashboard statistics'>
              {statCards.map((item) => (
                <div key={item.label} className='surface-card p-5'>
                  <p className='text-xs font-medium uppercase tracking-wider text-slate-500'>{item.label}</p>
                  <p className='mt-2 font-display text-2xl font-semibold text-slate-900'>{item.value}</p>
                </div>
              ))}
            </section>

            <section className='mt-10'>
              <div className='flex flex-wrap items-center justify-between gap-3'>
                <h2 className='font-display text-lg font-semibold text-slate-900'>Appointments</h2>
                <div className='flex flex-wrap gap-1 rounded-xl bg-slate-100 p-1' role='group' aria-label='Filter appointments'>
                  {filters.map((item) => (
                    <button
                      key={item.key}
                      type='button'
                      onClick={() => setFilter(item.key)}
                      className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition-all ${
                        filter === item.key
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className='mt-4'>
                {visibleAppointments.length === 0 ? (
                  <EmptyState message='No appointments match this filter yet.' />
                ) : (
                  <div className='flex flex-col gap-4'>
                    {visibleAppointments.map((appointment) => (
                      <article
                        key={appointment.id}
                        className='surface-card grid gap-4 p-5 sm:grid-cols-[72px_1fr_auto]'
                      >
                        <img
                          className='h-18 w-18 rounded-2xl bg-indigo-50/70 object-cover'
                          src={appointment.patientImage || assets.profile_pic}
                          alt={appointment.patientName}
                        />

                        <div className='text-sm text-slate-600'>
                          <div className='flex flex-wrap items-center gap-2.5'>
                            <p className='font-display font-semibold text-slate-900'>{appointment.patientName}</p>
                            <span className={`rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize ${statusClass(appointment.status)}`}>
                              {appointment.status}
                            </span>
                          </div>
                          <p className='mt-1 text-slate-600'>{formatDateTime(appointment.slotStart)} ({appointment.slotTime})</p>
                          <div className='mt-1 flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate-500'>
                            <p>Phone: {appointment.patientPhone || 'Not provided'}</p>
                            <p>Fee: {currencySymbol}{appointment.fee}</p>
                          </div>
                          {appointment.notes && (
                            <p className='mt-2 rounded-lg bg-slate-50 px-3 py-1.5 text-xs text-slate-600'>
                              Notes: {appointment.notes}
                            </p>
                          )}
                        </div>

                        <div className='flex flex-col justify-end gap-2'>
                          {appointment.status === 'booked' ? (
                            <>
                              <button
                                type='button'
                                onClick={() => handleAppointmentStatus(appointment.id, 'completed')}
                                disabled={actionId === appointment.id}
                                className='btn-primary rounded-xl px-4 py-2 text-xs'
                              >
                                {actionId === appointment.id ? 'Updating...' : 'Mark completed'}
                              </button>
                              <button
                                type='button'
                                onClick={() => handleAppointmentStatus(appointment.id, 'cancelled')}
                                disabled={actionId === appointment.id}
                                className='rounded-xl border border-rose-200 bg-white px-4 py-2 text-xs font-medium text-rose-600 transition-colors hover:border-rose-300 hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-60'
                              >
                                Cancel
                              </button>
                            </>
                          ) : (
                            <p className='text-center text-xs text-slate-400'>No actions available</p>
                          )}
                          <ConsultationSummaryPanel appointmentId={appointment.id} status={appointment.status} />
                          <AskLabReportsPanel appointmentId={appointment.id} status={appointment.status} />
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </div>
            </section>

            <section className='surface-card mt-10 p-6 sm:p-8'>
              <div className='flex flex-wrap items-center justify-between gap-3'>
                <div>
                  <h2 className='font-display text-lg font-semibold text-slate-900'>Practice profile</h2>
                  <p className='mt-1 text-xs text-slate-500'>This information appears on your public doctor page.</p>
                </div>
                {!isEditing && (
                  <button
                    type='button'
                    onClick={() => setIsEditing(true)}
                    className='btn-secondary rounded-full border-indigo-200 px-5 py-2 text-xs text-brand hover:border-brand hover:bg-indigo-50/50 hover:text-brand'
                  >
                    Edit profile
                  </button>
                )}
              </div>

              {profileMessage && (
                <p className='mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700' role='status'>
                  {profileMessage}
                </p>
              )}
              {profileError && (
                <p className='mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700' role='alert'>
                  {profileError}
                </p>
              )}

              <div className='mt-6 flex items-center gap-4'>
                <img
                  className='h-20 w-20 rounded-2xl bg-indigo-50/70 object-cover'
                  src={profile?.image || doctorProfile?.image || assets.profile_pic}
                  alt={profile?.name || doctorProfile?.name || 'Doctor profile'}
                />
                <div>
                  <p className='text-sm font-medium text-slate-800'>Profile photo</p>
                  <p className='mt-0.5 text-xs text-slate-500'>JPEG, PNG, WebP or GIF up to 5 MB.</p>
                  <label
                    htmlFor='doctor-image'
                    className='btn-secondary mt-2 inline-flex cursor-pointer rounded-full border-indigo-200 px-4 py-1.5 text-xs text-brand hover:border-brand hover:bg-indigo-50/50 hover:text-brand'
                  >
                    {imageSaving ? 'Uploading...' : 'Change photo'}
                  </label>
                  <input
                    id='doctor-image'
                    className='sr-only'
                    type='file'
                    accept='image/jpeg,image/png,image/webp,image/gif'
                    onChange={handleImageChange}
                    disabled={imageSaving}
                  />
                </div>
              </div>

              <form className='mt-6' onSubmit={handleSaveProfile} noValidate>
                <div className='grid gap-4 sm:grid-cols-2'>
                  <label className='text-xs font-medium text-slate-600'>
                    Full name
                    <input
                      className='input-field mt-1.5'
                      value={form.name}
                      onChange={(event) => setField('name', event.target.value)}
                      disabled={!isEditing}
                    />
                  </label>
                  <label className='text-xs font-medium text-slate-600'>
                    Speciality
                    <select
                      className='input-field mt-1.5'
                      value={form.speciality}
                      onChange={(event) => setField('speciality', event.target.value)}
                      disabled={!isEditing}
                    >
                      {SPECIALITIES.map((item) => <option key={item} value={item}>{item}</option>)}
                    </select>
                  </label>
                  <label className='text-xs font-medium text-slate-600'>
                    Qualification
                    <input
                      className='input-field mt-1.5'
                      value={form.degree}
                      onChange={(event) => setField('degree', event.target.value)}
                      disabled={!isEditing}
                    />
                  </label>
                  <label className='text-xs font-medium text-slate-600'>
                    Experience
                    <input
                      className='input-field mt-1.5'
                      value={form.experience}
                      onChange={(event) => setField('experience', event.target.value)}
                      disabled={!isEditing}
                    />
                  </label>
                  <label className='text-xs font-medium text-slate-600'>
                    Consultation fee
                    <input
                      type='number'
                      min='1'
                      className='input-field mt-1.5'
                      value={form.fee}
                      onChange={(event) => setField('fee', event.target.value)}
                      disabled={!isEditing}
                    />
                  </label>
                  <label className='text-xs font-medium text-slate-600'>
                    Email (read only)
                    <input
                      className='input-field mt-1.5 bg-slate-50 text-slate-500'
                      value={profile?.email || user?.email || ''}
                      readOnly
                    />
                  </label>
                </div>

                <label className='mt-4 block text-xs font-medium text-slate-600'>
                  About your practice
                  <textarea
                    rows={3}
                    className='input-field mt-1.5'
                    value={form.about}
                    onChange={(event) => setField('about', event.target.value)}
                    disabled={!isEditing}
                  />
                </label>

                <div className='mt-4 grid gap-4 sm:grid-cols-2'>
                  {['line1', 'line2', 'city', 'state', 'pincode'].map((field) => (
                    <label key={field} className='text-xs font-medium capitalize text-slate-600'>
                      {field === 'line1' ? 'Address line 1' : field === 'line2' ? 'Address line 2' : field}
                      <input
                        className='input-field mt-1.5'
                        value={form.address[field] || ''}
                        onChange={(event) => setAddressField(field, event.target.value)}
                        disabled={!isEditing}
                      />
                    </label>
                  ))}
                </div>

                {isEditing && (
                  <div className='mt-6 flex flex-wrap gap-3'>
                    <button
                      type='submit'
                      disabled={saving}
                      className='btn-primary rounded-full px-8 py-2.5'
                    >
                      {saving ? 'Saving...' : 'Save changes'}
                    </button>
                    <button
                      type='button'
                      onClick={handleCancelEdit}
                      disabled={saving}
                      className='btn-secondary rounded-full px-8 py-2.5'
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </form>
            </section>
          </>
        )}
      </div>
    </div>
  )
}

export default DoctorDashboard
