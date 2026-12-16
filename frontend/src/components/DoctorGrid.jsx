import React from 'react'
import DoctorCard from './DoctorCard'
import { EmptyState, ErrorState, LoadingState } from './AsyncStates'

const DoctorGrid = ({
  doctors = [],
  loading = false,
  error = '',
  onRetry,
  emptyMessage = 'No doctors found. Try a different search or filter.',
  limit
}) => {
  if (loading) return <LoadingState label='Loading doctors...' />
  if (error) return <ErrorState message={error} onRetry={onRetry} />

  const visibleDoctors = typeof limit === 'number' ? doctors.slice(0, limit) : doctors
  if (!visibleDoctors.length) return <EmptyState message={emptyMessage} />

  return (
    <div className='grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-4 gap-y-6'>
      {visibleDoctors.map((doctor) => (
        <DoctorCard key={doctor._id} doctor={doctor} />
      ))}
    </div>
  )
}

export default DoctorGrid
