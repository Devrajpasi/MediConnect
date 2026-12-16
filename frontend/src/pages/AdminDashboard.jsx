import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { useContext } from 'react'
import { AppContext } from '../context/AppContext'
import { assets } from '../assets/assets'
import { EmptyState, ErrorState, LoadingState } from '../components/AsyncStates'

const statusStyles = {
  pending: 'bg-amber-50 text-amber-700',
  approved: 'bg-green-50 text-green-700',
  rejected: 'bg-red-50 text-red-700',
  booked: 'bg-blue-50 text-blue-700',
  completed: 'bg-gray-100 text-gray-600',
  cancelled: 'bg-red-50 text-red-700'
}

const doctorFilters = [
  { key: 'pending', label: 'Pending' },
  { key: 'approved', label: 'Approved' },
  { key: 'rejected', label: 'Rejected' },
  { key: 'all', label: 'All' }
]

const appointmentFilters = [
  { key: 'all', label: 'All' },
  { key: 'booked', label: 'Active' },
  { key: 'completed', label: 'Completed' },
  { key: 'cancelled', label: 'Cancelled' }
]

const tabs = [
  { key: 'overview', label: 'Overview' },
  { key: 'doctors', label: 'Doctor verification' },
  { key: 'users', label: 'Users' },
  { key: 'appointments', label: 'Appointments' }
]

const formatDate = (value) => value ? new Date(value).toLocaleDateString() : '—'
const formatDateTime = (value) => value ? new Date(value).toLocaleString([], {
  dateStyle: 'medium',
  timeStyle: 'short'
}) : '—'

const AdminDashboard = () => {
  const {
    user,
    currencySymbol,
    getAdminOverview,
    getAdminDoctors,
    reviewAdminDoctor,
    getAdminUsers,
    setAdminUserActive,
    getAdminAppointments
  } = useContext(AppContext)

  const [activeTab, setActiveTab] = useState('overview')
  const [overview, setOverview] = useState(null)
  const [doctors, setDoctors] = useState([])
  const [doctorCounts, setDoctorCounts] = useState({})
  const [doctorFilter, setDoctorFilter] = useState('pending')
  const [doctorSearch, setDoctorSearch] = useState('')
  const [users, setUsers] = useState([])
  const [userSearch, setUserSearch] = useState('')
  const [appointments, setAppointments] = useState([])
  const [appointmentFilter, setAppointmentFilter] = useState('all')
  const [reviewNotes, setReviewNotes] = useState({})
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')
  const [actionId, setActionId] = useState('')
  const [actionError, setActionError] = useState('')
  const [actionMessage, setActionMessage] = useState('')

  const loadData = useCallback(async ({ initial = false } = {}) => {
    if (initial) setLoading(true)
    else setRefreshing(true)
    setError('')

    try {
      const [overviewData, doctorsData, usersData, appointmentsData] = await Promise.all([
        getAdminOverview(),
        getAdminDoctors({ limit: 100 }),
        getAdminUsers({ limit: 100 }),
        getAdminAppointments({ limit: 100 })
      ])

      setOverview(overviewData.stats)
      setDoctors(doctorsData.doctors || [])
      setDoctorCounts(doctorsData.counts || {})
      setUsers(usersData.users || [])
      setAppointments(appointmentsData.appointments || [])
    } catch (fetchError) {
      setError(fetchError.message || 'Could not load admin data')
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [getAdminOverview, getAdminDoctors, getAdminUsers, getAdminAppointments])

  useEffect(() => {
    loadData({ initial: true })
  }, [loadData])

  const visibleDoctors = useMemo(() => {
    const search = doctorSearch.trim().toLowerCase()
    return doctors.filter((doctor) => {
      const matchesStatus = doctorFilter === 'all' || doctor.verification?.status === doctorFilter
      const matchesSearch = !search || [doctor.name, doctor.email, doctor.speciality]
        .some((value) => String(value || '').toLowerCase().includes(search))
      return matchesStatus && matchesSearch
    })
  }, [doctors, doctorFilter, doctorSearch])

  const visibleUsers = useMemo(() => {
    const search = userSearch.trim().toLowerCase()
    if (!search) return users
    return users.filter((item) => [item.name, item.email]
      .some((value) => String(value || '').toLowerCase().includes(search)))
  }, [users, userSearch])

  const visibleAppointments = useMemo(() => (
    appointmentFilter === 'all'
      ? appointments
      : appointments.filter((item) => item.status === appointmentFilter)
  ), [appointments, appointmentFilter])

  const handleReview = async (doctor, status) => {
    const key = `${doctor.id}:${status}`
    setActionId(key)
    setActionError('')
    setActionMessage('')
    try {
      const data = await reviewAdminDoctor(doctor.id, {
        status,
        notes: reviewNotes[doctor.id] || ''
      })
      setActionMessage(data.message)
      setReviewNotes((previous) => ({ ...previous, [doctor.id]: '' }))
      await loadData()
    } catch (reviewError) {
      setActionError(reviewError.message || 'Could not update this application')
    } finally {
      setActionId('')
    }
  }

  const handleUserStatus = async (account, isActive) => {
    setActionId(account.id)
    setActionError('')
    setActionMessage('')
    try {
      const data = await setAdminUserActive(account.id, isActive)
      setActionMessage(data.message)
      await loadData()
    } catch (statusError) {
      setActionError(statusError.message || 'Could not update this account')
    } finally {
      setActionId('')
    }
  }

  const renderOverview = () => {
    const cards = [
      { label: 'Registered users', value: overview.users.total, hint: `${overview.users.patients} patients · ${overview.users.doctors} doctors` },
      { label: 'Pending reviews', value: overview.doctors.pending, hint: `${overview.doctors.approved} approved · ${overview.doctors.rejected} rejected` },
      { label: 'Active doctors', value: overview.doctors.available, hint: 'Accepting appointments' },
      { label: 'Appointments', value: overview.appointments.total, hint: `${overview.appointments.booked} active · ${overview.appointments.completed} completed` },
      { label: 'Completed revenue', value: `${currencySymbol} ${overview.revenue}`, hint: 'From completed consultations' },
      { label: 'Active accounts', value: overview.users.active, hint: `${overview.users.admins} administrators` }
    ]

    return (
      <div className='grid gap-4 sm:grid-cols-2 lg:grid-cols-3'>
        {cards.map((card) => (
          <article key={card.label} className='rounded-xl border border-gray-100 bg-white p-5 shadow-sm'>
            <p className='text-xs font-medium uppercase tracking-wide text-gray-500'>{card.label}</p>
            <p className='mt-2 text-2xl font-semibold text-neutral-800'>{card.value}</p>
            <p className='mt-1 text-xs text-gray-500'>{card.hint}</p>
          </article>
        ))}
      </div>
    )
  }

  const renderDoctors = () => (
    <div>
      <div className='flex flex-wrap items-center justify-between gap-3'>
        <div className='flex flex-wrap gap-2' role='group' aria-label='Filter doctor applications'>
          {doctorFilters.map((item) => {
            const count = item.key === 'all' ? doctorCounts.all : doctorCounts[item.key]
            return (
              <button
                key={item.key}
                type='button'
                onClick={() => setDoctorFilter(item.key)}
                className={`rounded-full border px-4 py-1.5 text-xs font-medium transition-colors ${doctorFilter === item.key ? 'border-[#5f6FFF] bg-[#5f6FFF] text-white' : 'border-gray-200 text-gray-600 hover:border-[#5f6FFF]'}`}
              >
                {item.label} {count === undefined ? '' : `(${count})`}
              </button>
            )
          })}
        </div>
        <input
          type='search'
          value={doctorSearch}
          onChange={(event) => setDoctorSearch(event.target.value)}
          placeholder='Search name, email or speciality'
          aria-label='Search doctor applications'
          className='w-full rounded border border-gray-300 px-3 py-2 text-sm outline-none focus:border-[#5f6FFF] sm:w-72'
        />
      </div>

      <div className='mt-5'>
        {visibleDoctors.length === 0 ? (
          <EmptyState message='No doctor applications match this view.' />
        ) : (
          <div className='flex flex-col gap-4'>
            {visibleDoctors.map((doctor) => {
              const status = doctor.verification?.status || 'pending'
              return (
                <article key={doctor.id} className='grid gap-4 rounded-xl border border-gray-200 bg-white p-5 sm:grid-cols-[80px_1fr]'>
                  <img
                    className='h-20 w-20 rounded-full bg-blue-50 object-cover'
                    src={doctor.image || assets.profile_pic}
                    alt={doctor.name}
                  />

                  <div>
                    <div className='flex flex-wrap items-center gap-2'>
                      <h3 className='font-semibold text-neutral-800'>{doctor.name}</h3>
                      <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${statusStyles[status] || statusStyles.pending}`}>
                        {status}
                      </span>
                    </div>
                    <p className='mt-1 text-sm text-gray-600'>{doctor.email}</p>
                    <p className='text-sm text-gray-600'>{doctor.degree} · {doctor.speciality} · {doctor.experience}</p>
                    <p className='mt-1 text-sm text-gray-600'>Fee: {currencySymbol} {doctor.fee}</p>
                    <p className='mt-1 text-xs text-gray-500'>Submitted {formatDate(doctor.createdAt)}</p>
                    {doctor.verification?.notes && (
                      <p className='mt-2 text-xs text-gray-500'>Review note: {doctor.verification.notes}</p>
                    )}

                    <div className='mt-4 flex flex-col gap-3 sm:flex-row sm:items-end'>
                      <label className='flex-1 text-xs font-medium text-gray-600'>
                        Review note
                        <textarea
                          rows={2}
                          value={reviewNotes[doctor.id] || ''}
                          onChange={(event) => setReviewNotes((previous) => ({ ...previous, [doctor.id]: event.target.value }))}
                          placeholder='Optional note for your decision'
                          className='mt-1 w-full rounded border border-gray-300 px-3 py-2 text-sm outline-none focus:border-[#5f6FFF]'
                        />
                      </label>
                      <div className='flex gap-2'>
                        <button
                          type='button'
                          onClick={() => handleReview(doctor, 'approved')}
                          disabled={Boolean(actionId)}
                          className='rounded-full bg-[#5f6FFF] px-5 py-2 text-xs text-white transition-colors hover:bg-[#4f5fe0] disabled:cursor-not-allowed disabled:opacity-60'
                        >
                          {actionId === `${doctor.id}:approved` ? 'Saving...' : 'Approve'}
                        </button>
                        <button
                          type='button'
                          onClick={() => handleReview(doctor, 'rejected')}
                          disabled={Boolean(actionId)}
                          className='rounded-full border border-red-300 px-5 py-2 text-xs text-red-600 transition-colors hover:bg-red-600 hover:text-white disabled:cursor-not-allowed disabled:opacity-60'
                        >
                          {actionId === `${doctor.id}:rejected` ? 'Saving...' : 'Reject'}
                        </button>
                      </div>
                    </div>
                  </div>
                </article>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )

  const renderUsers = () => (
    <div>
      <input
        type='search'
        value={userSearch}
        onChange={(event) => setUserSearch(event.target.value)}
        placeholder='Search users'
        aria-label='Search users'
        className='w-full rounded border border-gray-300 px-3 py-2 text-sm outline-none focus:border-[#5f6FFF] sm:w-72'
      />

      <div className='mt-5'>
        {visibleUsers.length === 0 ? (
          <EmptyState message='No users match this search.' />
        ) : (
          <div className='overflow-x-auto rounded-xl border border-gray-200 bg-white'>
            <table className='w-full text-left text-sm'>
              <thead className='border-b border-gray-200 text-xs uppercase tracking-wide text-gray-500'>
                <tr>
                  <th className='px-4 py-3'>User</th>
                  <th className='px-4 py-3'>Role</th>
                  <th className='px-4 py-3'>Status</th>
                  <th className='px-4 py-3'>Joined</th>
                  <th className='px-4 py-3'>Action</th>
                </tr>
              </thead>
              <tbody className='divide-y divide-gray-100'>
                {visibleUsers.map((account) => {
                  const isSelf = account.email === user?.email
                  return (
                    <tr key={account.id}>
                      <td className='px-4 py-3'>
                        <p className='font-medium text-neutral-800'>{account.name}</p>
                        <p className='text-xs text-gray-500'>{account.email}</p>
                      </td>
                      <td className='px-4 py-3 capitalize text-gray-600'>{account.role}</td>
                      <td className='px-4 py-3'>
                        <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${account.isActive ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'}`}>
                          {account.isActive ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td className='px-4 py-3 text-xs text-gray-500'>{formatDate(account.createdAt)}</td>
                      <td className='px-4 py-3'>
                        <button
                          type='button'
                          onClick={() => handleUserStatus(account, !account.isActive)}
                          disabled={isSelf || Boolean(actionId)}
                          title={isSelf ? 'You cannot change your own account' : undefined}
                          className='rounded border border-gray-300 px-3 py-1.5 text-xs text-gray-700 transition-colors hover:border-[#5f6FFF] disabled:cursor-not-allowed disabled:opacity-50'
                        >
                          {actionId === account.id ? 'Saving...' : account.isActive ? 'Deactivate' : 'Reactivate'}
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )

  const renderAppointments = () => (
    <div>
      <div className='flex flex-wrap gap-2' role='group' aria-label='Filter appointments'>
        {appointmentFilters.map((item) => (
          <button
            key={item.key}
            type='button'
            onClick={() => setAppointmentFilter(item.key)}
            className={`rounded-full border px-4 py-1.5 text-xs font-medium transition-colors ${appointmentFilter === item.key ? 'border-[#5f6FFF] bg-[#5f6FFF] text-white' : 'border-gray-200 text-gray-600 hover:border-[#5f6FFF]'}`}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className='mt-5'>
        {visibleAppointments.length === 0 ? (
          <EmptyState message='No appointments match this filter.' />
        ) : (
          <div className='flex flex-col gap-3'>
            {visibleAppointments.map((appointment) => (
              <article key={appointment.id} className='flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gray-200 bg-white p-4 text-sm text-gray-600'>
                <div>
                  <p className='font-medium text-neutral-800'>{appointment.patientName} → {appointment.doctorName}</p>
                  <p className='text-xs text-gray-500'>{appointment.patientEmail} · {appointment.doctorEmail}</p>
                </div>
                <p>{formatDateTime(appointment.slotStart)}</p>
                <p>{currencySymbol} {appointment.fee}</p>
                <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${statusStyles[appointment.status] || statusStyles.completed}`}>
                  {appointment.status}
                </span>
              </article>
            ))}
          </div>
        )}
      </div>
    </div>
  )

  if (loading) {
    return (
      <div className='mx-auto max-w-6xl pb-12'>
        <h1 className='mt-10 text-2xl font-semibold text-neutral-800'>Admin dashboard</h1>
        <div className='mt-8'><LoadingState label='Loading platform data...' /></div>
      </div>
    )
  }

  if (error) {
    return (
      <div className='mx-auto max-w-6xl pb-12'>
        <h1 className='mt-10 text-2xl font-semibold text-neutral-800'>Admin dashboard</h1>
        <div className='mt-8'><ErrorState message={error} onRetry={() => loadData({ initial: true })} /></div>
      </div>
    )
  }

  return (
    <div className='mx-auto max-w-6xl pb-12'>
      <header className='mt-10 flex flex-wrap items-end justify-between gap-4'>
        <div>
          <p className='text-xs font-semibold uppercase tracking-wide text-[#5f6FFF]'>Platform control center</p>
          <h1 className='mt-1 text-2xl font-semibold text-neutral-800'>Admin dashboard</h1>
          <p className='mt-1 text-sm text-gray-500'>Signed in as {user?.email}</p>
        </div>
        {refreshing && <p className='text-xs text-gray-500' role='status'>Refreshing data...</p>}
      </header>

      {actionError && (
        <p className='mt-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700' role='alert'>{actionError}</p>
      )}
      {actionMessage && (
        <p className='mt-5 rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700' role='status'>{actionMessage}</p>
      )}

      <div className='mt-6 flex flex-wrap gap-2 border-b border-gray-200' role='tablist' aria-label='Admin sections'>
        {tabs.map((tab) => (
          <button
            key={tab.key}
            type='button'
            role='tab'
            aria-selected={activeTab === tab.key}
            onClick={() => setActiveTab(tab.key)}
            className={`border-b-2 px-4 py-2 text-sm font-medium transition-colors ${activeTab === tab.key ? 'border-[#5f6FFF] text-[#5f6FFF]' : 'border-transparent text-gray-500 hover:text-gray-800'}`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <main className='mt-6' role='tabpanel'>
        {activeTab === 'overview' && renderOverview()}
        {activeTab === 'doctors' && renderDoctors()}
        {activeTab === 'users' && renderUsers()}
        {activeTab === 'appointments' && renderAppointments()}
      </main>
    </div>
  )
}

export default AdminDashboard
