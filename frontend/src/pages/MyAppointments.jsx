import React, { useContext } from 'react'
import { useNavigate } from 'react-router-dom'
import { AppContext } from '../context/AppContext'
import { EmptyState } from '../components/AsyncStates'

const MyAppointments = () => {
  const navigate = useNavigate()
  const { user } = useContext(AppContext)

  return (
    <div>
      <p className='mt-12 border-b pb-3 font-medium text-zinc-700'>My appointments</p>

      <div className='mt-6'>
        <EmptyState message='You have no appointments yet. Browse doctors to book your first consultation.' />
      </div>

      <div className='mt-6 flex justify-center'>
        <button
          type='button'
          onClick={() => {
            navigate(user ? '/doctors' : '/login')
            window.scrollTo(0, 0)
          }}
          className='rounded-full bg-[#5f6FFF] px-10 py-3 text-sm text-white transition-colors hover:bg-[#4f5fe0]'
        >
          {user ? 'Browse doctors' : 'Log in to book'}
        </button>
      </div>
    </div>
  )
}

export default MyAppointments
