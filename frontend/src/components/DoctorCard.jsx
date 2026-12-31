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
    <article
      role='button'
      tabIndex={0}
      onClick={openDoctor}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          openDoctor()
        }
      }}
      className='surface-card-hover group flex cursor-pointer flex-col overflow-hidden focus-visible:outline-2 focus-visible:outline-brand'
    >
      <div className='relative aspect-[4/3] w-full overflow-hidden bg-indigo-50/60'>
        <img
          className='h-full w-full object-cover object-top transition-transform duration-300 group-hover:scale-[1.03]'
          src={doctor.image || assets.profile_pic}
          alt={doctor.name}
        />
        <span
          className={`absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium backdrop-blur-xs ${
            doctor.available
              ? 'border-emerald-200/80 bg-emerald-50/90 text-emerald-700'
              : 'border-slate-200/80 bg-white/90 text-slate-500'
          }`}
        >
          <span className={`h-1.5 w-1.5 rounded-full ${doctor.available ? 'bg-emerald-500' : 'bg-slate-400'}`} />
          {doctor.available ? 'Available' : 'Unavailable'}
        </span>
      </div>

      <div className='flex flex-1 flex-col p-4'>
        <span className='w-fit rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-medium text-brand'>
          {doctor.speciality}
        </span>
        <h3 className='mt-2 font-display text-base font-semibold text-slate-900 transition-colors group-hover:text-brand'>
          {doctor.name}
        </h3>

        <div className='mt-auto flex items-center justify-between border-t border-slate-100 pt-3 text-sm'>
          <p className='font-semibold text-slate-900'>
            {currencySymbol}{doctor.fee}{' '}
            <span className='text-xs font-normal text-slate-500'>/ visit</span>
          </p>
          <span className='text-xs font-medium text-brand opacity-80 transition-opacity group-hover:opacity-100'>
            Book →
          </span>
        </div>
      </div>
    </article>
  )
}

export default DoctorCard
