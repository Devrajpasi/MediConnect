import React, { useContext } from 'react'
import { useNavigate } from 'react-router-dom'
import { assets } from '../assets/assets'
import { AppContext } from '../context/AppContext'

const DoctorCard = ({ doctor }) => {
  const navigate = useNavigate()
  const { currencySymbol } = useContext(AppContext)

  const openDoctor = () => {
    navigate(`/appointment/${doctor._id}`)
    window.scrollTo(0, 0)
  }

  return (
    <div
      role='button'
      tabIndex={0}
      onClick={openDoctor}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          openDoctor()
        }
      }}
      className='cursor-pointer overflow-hidden rounded-xl border border-gray-200 bg-white transition-all duration-300 hover:-translate-y-1 hover:shadow-md focus:outline-none focus:ring-2 focus:ring-[#5f6FFF]'
    >
      <img
        className='h-48 w-full bg-blue-50 object-cover'
        src={doctor.image || assets.profile_pic}
        alt={doctor.name}
      />
      <div className='p-4'>
        <div className={`flex items-center gap-2 text-sm ${doctor.available ? 'text-green-500' : 'text-gray-400'}`}>
          <span className={`h-2 w-2 rounded-full ${doctor.available ? 'bg-green-400' : 'bg-gray-300'}`} />
          <p>{doctor.available ? 'Available' : 'Unavailable'}</p>
        </div>
        <p className='mt-1 text-lg font-medium text-gray-900'>{doctor.name}</p>
        <p className='text-sm text-gray-600'>{doctor.speciality}</p>
        <p className='mt-2 text-sm font-medium text-gray-800'>
          {currencySymbol} {doctor.fee} <span className='font-normal text-gray-500'>/ consultation</span>
        </p>
      </div>
    </div>
  )
}

export default DoctorCard
