import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { AppContext } from '../context/AppContext'
import { assets } from '../assets/assets'
import { EmptyState, ErrorState, LoadingState } from '../components/AsyncStates'

const statusStyles = {
  pending: 'border-amber-200 bg-amber-50 text-amber-700',
  approved: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  rejected: 'border-rose-200 bg-rose-50 text-rose-700',
  booked: 'border-indigo-200 bg-indigo-50 text-brand',
  completed: 'border-slate-200 bg-slate-100 text-slate-600',
  cancelled: 'border-rose-200 bg-rose-50 text-rose-700'
}

const neutralStyle = 'border-slate-200 bg-slate-100 text-slate-600'
const statusClass = (status) => statusStyles[status] || neutralStyle

const DOCTOR_STATUSES = ['pending', 'approved', 'rejected']
const APPOINTMENT_STATUSES = ['booked', 'completed', 'cancelled']
const USER_ROLES = ['patient', 'doctor', 'admin']
const PAGE_SIZE = 10
const SERVER_LIMIT = 100
const MAX_SERVER_PAGES = 20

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

const userFilters = [
  { key: 'all', label: 'All roles' },
  { key: 'patient', label: 'Patients' },
  { key: 'doctor', label: 'Doctors' },
  { key: 'admin', label: 'Admins' }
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

const byNewest = (a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0)
const bySlotDesc = (a, b) => new Date(b.slotStart || 0) - new Date(a.slotStart || 0)

const dedupeById = (rows) => {
  const seen = new Set()
  return rows.filter((row) => {
    if (!row?.id || seen.has(row.id)) return false
    seen.add(row.id)
    return true
  })
}

// Requests carry the API's page/limit params. Follow server pages until a short
// page arrives so nothing is silently cut off at the API's 100-item cap.
const fetchPartitioned = async ({ fetcher, filterKey, values, rowsKey, extra = {} }) => {
  const results = await Promise.all(values.map(async (value) => {
    const seen = new Set()
    const rows = []
    let lastResponse = null

    for (let serverPage = 1; serverPage <= MAX_SERVER_PAGES; serverPage += 1) {
      const response = await fetcher({
        ...extra,
        [filterKey]: value,
        page: serverPage,
        limit: SERVER_LIMIT
      })
      lastResponse = response

      const batch = Array.isArray(response?.[rowsKey]) ? response[rowsKey] : []
      const fresh = batch.filter((row) => {
        if (!row?.id || seen.has(row.id)) return false
        seen.add(row.id)
        return true
      })
      rows.push(...fresh)

      if (batch.length < SERVER_LIMIT || fresh.length === 0) break
    }

    return { rows, response: lastResponse }
  }))

  return {
    rows: dedupeById(results.flatMap((item) => item.rows)),
    responses: results.map((item) => item.response).filter(Boolean)
  }
}

const Pagination = ({ page, totalPages, label, onChange }) => (
  <div className='mt-5 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500'>
    <p aria-live='polite'>{label} · page {page} of {totalPages}</p>
    <div className='flex gap-2'>
      <button
        type='button'
        onClick={() => onChange(page - 1)}
        disabled={page <= 1}
        className='btn-secondary rounded-full px-4 py-1.5 text-xs'
      >
        Previous
      </button>
      <button
        type='button'
        onClick={() => onChange(page + 1)}
        disabled={page >= totalPages}
        className='btn-secondary rounded-full px-4 py-1.5 text-xs'
      >
        Next
      </button>
    </div>
  </div>
)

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
  const [doctorQuery, setDoctorQuery] = useState('')
  const [doctorPage, setDoctorPage] = useState(1)
  const [users, setUsers] = useState([])
  const [userFilter, setUserFilter] = useState('all')
  const [userSearch, setUserSearch] = useState('')
  const [userQuery, setUserQuery] = useState('')
  const [userPage, setUserPage] = useState(1)
  const [appointments, setAppointments] = useState([])
  const [appointmentFilter, setAppointmentFilter] = useState('all')
  const [appointmentSearch, setAppointmentSearch] = useState('')
  const [appointmentQuery, setAppointmentQuery] = useState('')
  const [appointmentPage, setAppointmentPage] = useState(1)
  const [reviewNotes, setReviewNotes] = useState({})
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')
  const [actionId, setActionId] = useState('')
  const [actionError, setActionError] = useState('')
  const [actionMessage, setActionMessage] = useState('')
  const requestIdRef = useRef(0)

  useEffect(() => {
    const timer = window.setTimeout(() => setDoctorQuery(doctorSearch.trim()), 250)
    return () => window.clearTimeout(timer)
  }, [doctorSearch])

  useEffect(() => {
    const timer = window.setTimeout(() => setUserQuery(userSearch.trim()), 250)
    return () => window.clearTimeout(timer)
  }, [userSearch])

  useEffect(() => {
    const timer = window.setTimeout(() => setAppointmentQuery(appointmentSearch.trim()), 250)
    return () => window.clearTimeout(timer)
  }, [appointmentSearch])

  useEffect(() => { setDoctorPage(1) }, [doctorFilter, doctorQuery])
  useEffect(() => { setUserPage(1) }, [userFilter, userQuery])
  useEffect(() => { setAppointmentPage(1) }, [appointmentFilter, appointmentQuery])

  const loadData = useCallback(async ({ initial = false } = {}) => {
    if (initial) setLoading(true)
    else setRefreshing(true)
    setError('')

    const requestId = requestIdRef.current + 1
    requestIdRef.current = requestId

    try {
      const [overviewData, doctorsResult, usersResult, appointmentsResult] = await Promise.all([
        getAdminOverview(),
        fetchPartitioned({
          fetcher: getAdminDoctors,
          filterKey: 'status',
          values: doctorFilter === 'all' ? DOCTOR_STATUSES : [doctorFilter],
          rowsKey: 'doctors',
          extra: { search: doctorQuery }
        }),
        fetchPartitioned({
          fetcher: getAdminUsers,
          filterKey: 'role',
          values: userFilter === 'all' ? USER_ROLES : [userFilter],
          rowsKey: 'users',
          extra: { search: userQuery }
        }),
        fetchPartitioned({
          fetcher: getAdminAppointments,
          filterKey: 'status',
          values: appointmentFilter === 'all' ? APPOINTMENT_STATUSES : [appointmentFilter],
          rowsKey: 'appointments',
          extra: { search: appointmentQuery }
        })
      ])

      if (requestId !== requestIdRef.current) return

      setOverview(overviewData.stats)
      setDoctors([...doctorsResult.rows].sort(byNewest))
      setDoctorCounts({
        all: overviewData.stats?.doctors?.total ?? 0,
        pending: overviewData.stats?.doctors?.pending ?? 0,
        approved: overviewData.stats?.doctors?.approved ?? 0,
        rejected: overviewData.stats?.doctors?.rejected ?? 0
      })
      setUsers([...usersResult.rows].sort(byNewest))
      setAppointments([...appointmentsResult.rows].sort(bySlotDesc))
    } catch (fetchError) {
      if (requestId === requestIdRef.current) {
        setError(fetchError.message || 'Could not load admin data')
      }
    } finally {
      if (requestId === requestIdRef.current) {
        setLoading(false)
        setRefreshing(false)
      }
    }
  }, [
    getAdminOverview,
    getAdminDoctors,
    getAdminUsers,
    getAdminAppointments,
    doctorFilter,
    doctorQuery,
    userFilter,
    userQuery,
    appointmentFilter,
    appointmentQuery
  ])

  useEffect(() => {
    loadData({ initial: true })
  }, [loadData])

  const doctorPageCount = Math.max(1, Math.ceil(doctors.length / PAGE_SIZE))
  const currentDoctorPage = Math.min(doctorPage, doctorPageCount)
  const visibleDoctors = doctors.slice(
    (currentDoctorPage - 1) * PAGE_SIZE,
    currentDoctorPage * PAGE_SIZE
  )

  const userPageCount = Math.max(1, Math.ceil(users.length / PAGE_SIZE))
  const currentUserPage = Math.min(userPage, userPageCount)
  const visibleUsers = users.slice(
    (currentUserPage - 1) * PAGE_SIZE,
    currentUserPage * PAGE_SIZE
  )

  const visibleAppointments = useMemo(() => {
    const query = appointmentQuery.trim().toLowerCase()
    const filtered = appointmentFilter === 'all'
      ? appointments
      : appointments.filter((item) => item.status === appointmentFilter)

    if (!query) return filtered
    return filtered.filter((item) => [
      item.patientName,
      item.patientEmail,
      item.doctorName,
      item.doctorEmail
    ].some((value) => String(value || '').toLowerCase().includes(query)))
  }, [appointments, appointmentFilter, appointmentQuery])

  const appointmentPageCount = Math.max(1, Math.ceil(visibleAppointments.length / PAGE_SIZE))
  const currentAppointmentPage = Math.min(appointmentPage, appointmentPageCount)
  const pagedAppointments = visibleAppointments.slice(
    (currentAppointmentPage - 1) * PAGE_SIZE,
    currentAppointmentPage * PAGE_SIZE
  )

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
          <article key={card.label} className='surface-card p-5'>
            <p className='text-xs font-medium uppercase tracking-wider text-slate-500'>{card.label}</p>
            <p className='mt-2 font-display text-2xl font-semibold text-slate-900'>{card.value}</p>
            <p className='mt-1 text-xs text-slate-500'>{card.hint}</p>
          </article>
        ))}
      </div>
    )
  }

  const renderDoctors = () => (
    <div>
      <div className='flex flex-wrap items-center justify-between gap-3'>
        <div className='flex flex-wrap gap-1 rounded-xl bg-slate-100 p-1' role='group' aria-label='Filter doctor applications'>
          {doctorFilters.map((item) => {
            const count = item.key === 'all' ? doctorCounts.all : doctorCounts[item.key]
            return (
              <button
                key={item.key}
                type='button'
                onClick={() => setDoctorFilter(item.key)}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition-all ${
                  doctorFilter === item.key
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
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
          className='input-field w-full sm:w-72'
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
                <article key={doctor.id} className='surface-card grid gap-4 p-5 sm:grid-cols-[72px_1fr]'>
                  <img
                    className='h-18 w-18 rounded-2xl bg-indigo-50/70 object-cover'
                    src={doctor.image || assets.profile_pic}
                    alt={doctor.name}
                  />

                  <div>
                    <div className='flex flex-wrap items-center gap-2.5'>
                      <h3 className='font-display font-semibold text-slate-900'>{doctor.name}</h3>
                      <span className={`rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize ${statusClass(status)}`}>
                        {status}
                      </span>
                    </div>
                    <p className='mt-1 text-sm text-slate-600'>{doctor.email}</p>
                    <p className='text-sm text-slate-600'>{doctor.degree} · {doctor.speciality} · {doctor.experience}</p>
                    <p className='mt-1 text-sm font-medium text-slate-800'>Fee: {currencySymbol}{doctor.fee}</p>
                    <p className='mt-1 text-xs text-slate-500'>Submitted {formatDate(doctor.createdAt)}</p>
                    {doctor.verification?.notes && (
                      <p className='mt-2 rounded-lg bg-slate-50 px-3 py-1.5 text-xs text-slate-600'>
                        Review note: {doctor.verification.notes}
                      </p>
                    )}

                    <div className='mt-4 flex flex-col gap-3 sm:flex-row sm:items-end'>
                      <label className='flex-1 text-xs font-medium text-slate-600'>
                        Review note
                        <textarea
                          rows={2}
                          value={reviewNotes[doctor.id] || ''}
                          onChange={(event) => setReviewNotes((previous) => ({ ...previous, [doctor.id]: event.target.value }))}
                          placeholder='Optional note for your decision'
                          className='input-field mt-1.5'
                        />
                      </label>
                      <div className='flex gap-2'>
                        <button
                          type='button'
                          onClick={() => handleReview(doctor, 'approved')}
                          disabled={Boolean(actionId)}
                          className='btn-primary rounded-xl px-4 py-2 text-xs'
                        >
                          {actionId === `${doctor.id}:approved` ? 'Saving...' : 'Approve'}
                        </button>
                        <button
                          type='button'
                          onClick={() => handleReview(doctor, 'rejected')}
                          disabled={Boolean(actionId)}
                          className='rounded-xl border border-rose-200 bg-white px-4 py-2 text-xs font-medium text-rose-600 transition-colors hover:border-rose-300 hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-60'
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

      <Pagination
        page={currentDoctorPage}
        totalPages={doctorPageCount}
        label={`Showing ${doctors.length} applications`}
        onChange={setDoctorPage}
      />
    </div>
  )

  const renderUsers = () => (
    <div>
      <div className='flex flex-wrap items-center justify-between gap-3'>
        <div className='flex flex-wrap gap-1 rounded-xl bg-slate-100 p-1' role='group' aria-label='Filter users by role'>
          {userFilters.map((item) => (
            <button
              key={item.key}
              type='button'
              onClick={() => setUserFilter(item.key)}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition-all ${
                userFilter === item.key
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
        <input
          type='search'
          value={userSearch}
          onChange={(event) => setUserSearch(event.target.value)}
          placeholder='Search name or email'
          aria-label='Search users'
          className='input-field w-full sm:w-72'
        />
      </div>

      <div className='mt-5'>
        {visibleUsers.length === 0 ? (
          <EmptyState message='No users match this search.' />
        ) : (
          <div className='surface-card overflow-x-auto'>
            <table className='w-full text-left text-sm'>
              <thead className='border-b border-slate-200 bg-slate-50/80 text-xs uppercase tracking-wider text-slate-500'>
                <tr>
                  <th className='px-4 py-3 font-semibold'>User</th>
                  <th className='px-4 py-3 font-semibold'>Role</th>
                  <th className='px-4 py-3 font-semibold'>Status</th>
                  <th className='px-4 py-3 font-semibold'>Joined</th>
                  <th className='px-4 py-3 font-semibold'>Action</th>
                </tr>
              </thead>
              <tbody className='divide-y divide-slate-100'>
                {visibleUsers.map((account) => {
                  const isSelf = account.email === user?.email
                  return (
                    <tr key={account.id} className='transition-colors hover:bg-slate-50/60'>
                      <td className='px-4 py-3.5'>
                        <p className='font-medium text-slate-900'>{account.name}</p>
                        <p className='text-xs text-slate-500'>{account.email}</p>
                      </td>
                      <td className='px-4 py-3.5 capitalize text-slate-600'>{account.role}</td>
                      <td className='px-4 py-3.5'>
                        <span className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${account.isActive ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-rose-200 bg-rose-50 text-rose-700'}`}>
                          {account.isActive ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td className='px-4 py-3.5 text-xs text-slate-500'>{formatDate(account.createdAt)}</td>
                      <td className='px-4 py-3.5'>
                        <button
                          type='button'
                          onClick={() => handleUserStatus(account, !account.isActive)}
                          disabled={isSelf || Boolean(actionId)}
                          title={isSelf ? 'You cannot change your own account' : undefined}
                          className='btn-secondary rounded-lg px-3 py-1.5 text-xs'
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

      <Pagination
        page={currentUserPage}
        totalPages={userPageCount}
        label={`Showing ${users.length} users`}
        onChange={setUserPage}
      />
    </div>
  )

  const renderAppointments = () => (
    <div>
      <div className='flex flex-wrap items-center justify-between gap-3'>
        <div className='flex flex-wrap gap-1 rounded-xl bg-slate-100 p-1' role='group' aria-label='Filter appointments'>
          {appointmentFilters.map((item) => (
            <button
              key={item.key}
              type='button'
              onClick={() => setAppointmentFilter(item.key)}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition-all ${
                appointmentFilter === item.key
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
        <input
          type='search'
          value={appointmentSearch}
          onChange={(event) => setAppointmentSearch(event.target.value)}
          placeholder='Search patient or doctor'
          aria-label='Search appointments'
          className='input-field w-full sm:w-72'
        />
      </div>

      <div className='mt-5'>
        {pagedAppointments.length === 0 ? (
          <EmptyState message='No appointments match this search.' />
        ) : (
          <div className='flex flex-col gap-3'>
            {pagedAppointments.map((appointment) => (
              <article key={appointment.id} className='surface-card flex flex-wrap items-center justify-between gap-3 p-4 text-sm text-slate-600'>
                <div>
                  <p className='font-medium text-slate-900'>{appointment.patientName} → {appointment.doctorName}</p>
                  <p className='text-xs text-slate-500'>{appointment.patientEmail} · {appointment.doctorEmail}</p>
                </div>
                <p className='text-xs text-slate-600'>{formatDateTime(appointment.slotStart)}</p>
                <p className='font-semibold text-slate-900'>{currencySymbol}{appointment.fee}</p>
                <span className={`rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize ${statusClass(appointment.status)}`}>
                  {appointment.status}
                </span>
              </article>
            ))}
          </div>
        )}
      </div>

      <Pagination
        page={currentAppointmentPage}
        totalPages={appointmentPageCount}
        label={`Showing ${visibleAppointments.length} appointments`}
        onChange={setAppointmentPage}
      />
    </div>
  )

  if (loading) {
    return (
      <div className='mx-auto max-w-6xl py-6 sm:py-8'>
        <h1 className='font-display text-2xl font-semibold text-slate-900'>Admin dashboard</h1>
        <div className='mt-8'><LoadingState label='Loading platform data...' /></div>
      </div>
    )
  }

  if (error) {
    return (
      <div className='mx-auto max-w-6xl py-6 sm:py-8'>
        <h1 className='font-display text-2xl font-semibold text-slate-900'>Admin dashboard</h1>
        <div className='mt-8'><ErrorState message={error} onRetry={() => loadData({ initial: true })} /></div>
      </div>
    )
  }

  return (
    <div className='mx-auto max-w-6xl py-6 sm:py-8'>
      <header className='flex flex-wrap items-end justify-between gap-4'>
        <div>
          <p className='text-xs font-semibold uppercase tracking-wider text-brand'>Platform control center</p>
          <h1 className='mt-1 font-display text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl'>
            Admin dashboard
          </h1>
          <p className='mt-1 text-sm text-slate-500'>Signed in as {user?.email}</p>
        </div>
        {refreshing && <p className='text-xs font-medium text-slate-500' role='status'>Refreshing data...</p>}
      </header>

      {actionError && (
        <p className='mt-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700' role='alert'>{actionError}</p>
      )}
      {actionMessage && (
        <p className='mt-5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700' role='status'>{actionMessage}</p>
      )}

      <div className='mt-6 flex flex-wrap gap-1 border-b border-slate-200/80' role='tablist' aria-label='Admin sections'>
        {tabs.map((tab) => (
          <button
            key={tab.key}
            type='button'
            role='tab'
            aria-selected={activeTab === tab.key}
            onClick={() => setActiveTab(tab.key)}
            className={`border-b-2 px-4 py-2.5 text-sm font-medium transition-colors ${
              activeTab === tab.key
                ? 'border-brand text-brand'
                : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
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
