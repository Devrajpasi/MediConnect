import React, { useCallback, useContext, useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { AppContext } from '../context/AppContext'
import DoctorGrid from '../components/DoctorGrid'
import { SPECIALITIES } from '../utils/constants'

const PAGE_SIZE = 12

const Doctors = () => {
  const { speciality } = useParams()
  const [specialities, setSpecialities] = useState(SPECIALITIES)
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [doctors, setDoctors] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState('')
  const [page, setPage] = useState(1)
  const [pages, setPages] = useState(1)
  const [total, setTotal] = useState(0)
  const [showFilter, setShowFilter] = useState(false)
  const requestId = useRef(0)
  const navigate = useNavigate()
  const { getDoctors, getSpecialities } = useContext(AppContext)

  useEffect(() => {
    getSpecialities()
      .then((data) => {
        if (data?.specialities?.length) setSpecialities(data.specialities)
      })
      .catch(() => {
        // Keep the local list as a fallback when the specialities endpoint is unavailable.
      })
  }, [getSpecialities])

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search.trim()), 250)
    return () => clearTimeout(timer)
  }, [search])

  const fetchDoctors = useCallback(async (requestedPage = 1, append = false) => {
    const currentRequest = ++requestId.current
    if (append) setLoadingMore(true)
    else setLoading(true)
    setError('')

    try {
      const data = await getDoctors({
        speciality,
        search: debouncedSearch,
        page: requestedPage,
        limit: PAGE_SIZE
      })

      if (currentRequest !== requestId.current) return

      setDoctors((previous) => append ? [...previous, ...data.doctors] : data.doctors)
      setPage(data.page)
      setPages(data.pages)
      setTotal(data.total)
    } catch (fetchError) {
      if (currentRequest === requestId.current) setError(fetchError.message || 'Could not load doctors')
    } finally {
      if (currentRequest === requestId.current) {
        setLoading(false)
        setLoadingMore(false)
      }
    }
  }, [getDoctors, speciality, debouncedSearch])

  useEffect(() => {
    fetchDoctors(1, false)
  }, [fetchDoctors])

  const selectSpeciality = (item) => {
    navigate(speciality === item ? '/doctors' : `/doctors/${encodeURIComponent(item)}`)
    setShowFilter(false)
    window.scrollTo(0, 0)
  }

  return (
    <div className='py-6 sm:py-8'>
      <div className='border-b border-slate-200/80 pb-6'>
        <p className='text-xs font-semibold uppercase tracking-wider text-brand'>Directory</p>
        <h1 className='mt-1 font-display text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl'>
          {speciality ? `${speciality}s` : 'Find a specialist'}
        </h1>
        <p className='mt-1.5 text-sm text-slate-500'>
          Browse verified doctors, filter by speciality, and book an available slot.
        </p>
      </div>

      <div className='mt-6 flex flex-col items-start gap-6 lg:flex-row'>
        <div className='w-full lg:w-60 lg:shrink-0'>
          <div className='flex items-center justify-between lg:hidden'>
            <button
              type='button'
              className={`btn-secondary rounded-xl px-4 py-2 text-xs ${showFilter ? 'border-brand bg-indigo-50 text-brand' : ''}`}
              onClick={() => setShowFilter((previous) => !previous)}
              aria-expanded={showFilter}
            >
              <svg className='h-4 w-4' viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth='2' aria-hidden='true'>
                <path d='M4 6h16M7 12h10M10 18h4' />
              </svg>
              {showFilter ? 'Hide specialities' : 'Filter by speciality'}
            </button>
            {speciality && (
              <button
                type='button'
                onClick={() => selectSpeciality(speciality)}
                className='text-xs font-medium text-brand hover:underline'
              >
                Clear filter
              </button>
            )}
          </div>

          <aside className={`mt-3 flex-col gap-1.5 lg:mt-0 lg:flex ${showFilter ? 'flex' : 'hidden'}`}>
            <p className='mb-1 hidden px-2 text-xs font-semibold uppercase tracking-wider text-slate-400 lg:block'>
              Specialities
            </p>
            <button
              type='button'
              onClick={() => {
                navigate('/doctors')
                setShowFilter(false)
                window.scrollTo(0, 0)
              }}
              className={`w-full rounded-xl px-3.5 py-2 text-left text-sm font-medium transition-colors ${
                !speciality
                  ? 'bg-indigo-50 text-brand'
                  : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900'
              }`}
            >
              All specialities
            </button>
            {specialities.map((item) => (
              <button
                type='button'
                key={item}
                onClick={() => selectSpeciality(item)}
                className={`w-full rounded-xl px-3.5 py-2 text-left text-sm font-medium transition-colors ${
                  speciality === item
                    ? 'bg-indigo-50 text-brand'
                    : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900'
                }`}
              >
                {item}
              </button>
            ))}
          </aside>
        </div>

        <div className='w-full flex-1'>
          <div className='mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between'>
            <label className='relative flex w-full max-w-md items-center'>
              <span className='sr-only'>Search doctors</span>
              <svg className='pointer-events-none absolute left-3.5 h-4 w-4 text-slate-400' viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth='2' aria-hidden='true'>
                <circle cx='11' cy='11' r='7' />
                <path d='m20 20-3.5-3.5' />
              </svg>
              <input
                type='search'
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder='Search by name, speciality or expertise...'
                className='input-field pl-10'
              />
            </label>
            {!loading && !error && (
              <p className='text-xs font-medium text-slate-500' aria-live='polite'>
                {total} {total === 1 ? 'doctor' : 'doctors'} found
              </p>
            )}
          </div>

          <DoctorGrid
            doctors={doctors}
            loading={loading}
            error={error}
            onRetry={() => fetchDoctors(1, false)}
            emptyMessage='No doctors match your search. Try another term or clear the filters.'
          />

          {!loading && !error && doctors.length > 0 && page < pages && (
            <div className='mt-8 flex justify-center'>
              <button
                type='button'
                disabled={loadingMore}
                onClick={() => fetchDoctors(page + 1, true)}
                className='btn-secondary rounded-full px-8 py-2.5'
              >
                {loadingMore ? 'Loading more...' : 'Load more doctors'}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

export default Doctors
