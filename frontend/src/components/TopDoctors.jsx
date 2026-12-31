import React, { useCallback, useContext, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AppContext } from '../context/AppContext'
import DoctorGrid from './DoctorGrid'

const TopDoctors = () => {
  const navigate = useNavigate()
  const { getDoctors } = useContext(AppContext)
  const [doctors, setDoctors] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const loadDoctors = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const data = await getDoctors({ available: 'true', limit: 8 })
      setDoctors(data.doctors || [])
    } catch (fetchError) {
      setError(fetchError.message || 'Could not load doctors')
    } finally {
      setLoading(false)
    }
  }, [getDoctors])

  useEffect(() => {
    loadDoctors()
  }, [loadDoctors])

  return (
    <section className='py-12 sm:py-16'>
      <div className='mx-auto flex max-w-xl flex-col items-center text-center'>
        <p className='text-xs font-semibold uppercase tracking-wider text-brand'>Featured specialists</p>
        <h2 className='mt-2 font-display text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl'>
          Top doctors to book
        </h2>
        <p className='mt-2.5 text-sm leading-relaxed text-slate-500'>
          Browse our verified doctors who are currently accepting appointments.
        </p>
      </div>

      <div className='mt-8'>
        <DoctorGrid
          doctors={doctors}
          loading={loading}
          error={error}
          onRetry={loadDoctors}
          limit={8}
          emptyMessage='No doctors are available right now. Please check back soon.'
        />
      </div>

      <div className='mt-10 flex justify-center'>
        <button
          type='button'
          onClick={() => {
            navigate('/doctors')
            window.scrollTo(0, 0)
          }}
          className='btn-secondary rounded-full px-8 py-2.5'
        >
          View all doctors
        </button>
      </div>
    </section>
  )
}

export default TopDoctors
