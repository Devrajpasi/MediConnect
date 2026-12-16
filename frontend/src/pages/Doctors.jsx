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
    <div>
      <p className='text-gray-600'>Browse through our specialist doctors</p>

      <div className='mt-5 flex flex-col items-start gap-5 sm:flex-row'>
        <button
          type='button'
          className={`rounded border px-3 py-1 text-sm transition-all sm:hidden ${showFilter ? 'bg-[#5f6FFF] text-white' : ''}`}
          onClick={() => setShowFilter((previous) => !previous)}
          aria-expanded={showFilter}
        >
          Filters
        </button>

        <div className={`flex flex-col gap-3 text-sm text-gray-600 ${showFilter ? 'flex' : 'hidden sm:flex'}`}>
          {specialities.map((item) => (
            <button
              type='button'
              key={item}
              onClick={() => selectSpeciality(item)}
              className={`w-[94vw] rounded border border-gray-300 py-1.5 pl-3 pr-16 text-left transition-all sm:w-auto ${speciality === item ? 'bg-indigo-100 text-black' : ''}`}
            >
              {item}
            </button>
          ))}
        </div>

        <div className='w-full'>
          <div className='mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between'>
            <label className='flex w-full max-w-sm items-center gap-2 rounded-full border border-gray-300 px-4 py-2'>
              <span className='sr-only'>Search doctors</span>
              <svg className='h-4 w-4 text-gray-400' viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth='2' aria-hidden='true'>
                <circle cx='11' cy='11' r='7' />
                <path d='m20 20-3.5-3.5' />
              </svg>
              <input
                type='search'
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder='Search by name, speciality or expertise'
                className='w-full bg-transparent text-sm outline-none'
              />
            </label>
            {!loading && !error && (
              <p className='text-sm text-gray-500' aria-live='polite'>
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
                className='rounded-full bg-blue-50 px-10 py-3 text-sm text-gray-700 transition-colors hover:bg-blue-100 disabled:cursor-not-allowed disabled:opacity-60'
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
