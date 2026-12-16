import React, { useCallback, useContext, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AppContext } from '../context/AppContext'
import DoctorGrid from './DoctorGrid'

const RelatedDoctors = ({ docId, speciality }) => {
  const navigate = useNavigate()
  const { getDoctors } = useContext(AppContext)
  const [relDocs, setRelDocs] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const loadRelated = useCallback(async () => {
    if (!speciality) return

    setLoading(true)
    setError('')
    try {
      const data = await getDoctors({
        speciality,
        exclude: docId,
        available: 'true',
        limit: 5
      })
      setRelDocs(data.doctors || [])
    } catch (fetchError) {
      setError(fetchError.message || 'Could not load related doctors')
    } finally {
      setLoading(false)
    }
  }, [getDoctors, docId, speciality])

  useEffect(() => {
    loadRelated()
  }, [loadRelated])

  return (
    <div className='my-16 flex flex-col items-center gap-4 text-gray-900 md:mx-10'>
      <h1 className='text-3xl font-medium'>Related Doctors</h1>
      <p className='text-center text-sm sm:w-1/3'>
        Other {speciality || 'specialist'} doctors you can consider.
      </p>

      <div className='w-full px-3 sm:px-0'>
        <DoctorGrid
          doctors={relDocs}
          loading={loading}
          error={error}
          onRetry={loadRelated}
          limit={5}
          emptyMessage='No other doctors are available in this speciality right now.'
        />
      </div>

      <button
        type='button'
        onClick={() => {
          navigate(speciality ? `/doctors/${encodeURIComponent(speciality)}` : '/doctors')
          window.scrollTo(0, 0)
        }}
        className='mt-6 rounded-full bg-blue-50 px-12 py-3 text-gray-700 transition-colors hover:bg-blue-100'
      >
        More
      </button>
    </div>
  )
}

export default RelatedDoctors
