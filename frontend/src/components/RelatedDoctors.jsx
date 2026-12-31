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
    if (!speciality) {
      setRelDocs([])
      setError('')
      setLoading(false)
      return
    }

    setLoading(true)
    setError('')
    try {
      const data = await getDoctors({
        speciality,
        exclude: docId,
        available: 'true',
        limit: 4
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
    <section className='py-14'>
      <div className='mx-auto flex max-w-xl flex-col items-center text-center'>
        <h2 className='font-display text-2xl font-semibold tracking-tight text-slate-900'>
          Related doctors
        </h2>
        <p className='mt-2 text-sm text-slate-500'>
          Other {speciality || 'specialist'} doctors you can consider.
        </p>
      </div>

      <div className='mt-8'>
        <DoctorGrid
          doctors={relDocs}
          loading={loading}
          error={error}
          onRetry={loadRelated}
          limit={4}
          emptyMessage='No other doctors are available in this speciality right now.'
        />
      </div>

      <div className='mt-8 flex justify-center'>
        <button
          type='button'
          onClick={() => {
            navigate(speciality ? `/doctors/${encodeURIComponent(speciality)}` : '/doctors')
            window.scrollTo(0, 0)
          }}
          className='btn-secondary rounded-full px-8 py-2.5'
        >
          View more
        </button>
      </div>
    </section>
  )
}

export default RelatedDoctors
