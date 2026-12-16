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
      const data = await getDoctors({ available: 'true', limit: 10 })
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
    <div className='my-16 flex flex-col items-center gap-4 text-gray-900 md:mx-10'>
      <h1 className='text-3xl font-medium'>Top Doctors to Book</h1>
      <p className='text-center text-sm sm:w-1/3'>
        Browse our verified doctors who are currently accepting appointments.
      </p>

      <div className='w-full px-3 sm:px-0'>
        <DoctorGrid
          doctors={doctors}
          loading={loading}
          error={error}
          onRetry={loadDoctors}
          limit={10}
          emptyMessage='No doctors are available right now. Please check back soon.'
        />
      </div>

      <button
        type='button'
        onClick={() => {
          navigate('/doctors')
          window.scrollTo(0, 0)
        }}
        className='mt-6 rounded-full bg-blue-50 px-12 py-3 text-gray-700 transition-colors hover:bg-blue-100'
      >
        More
      </button>
    </div>
  )
}

export default TopDoctors
