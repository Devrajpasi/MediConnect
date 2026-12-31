import React from 'react'
import { Link } from 'react-router-dom'
import { specialityData } from '../assets/assets'

const SpeacialityMenu = () => {
  return (
    <section className='py-14 sm:py-16' id='speciality'>
      <div className='mx-auto flex max-w-xl flex-col items-center text-center'>
        <p className='text-xs font-semibold uppercase tracking-wider text-brand'>Specialities</p>
        <h2 className='mt-2 font-display text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl'>
          Find by speciality
        </h2>
        <p className='mt-2.5 text-sm leading-relaxed text-slate-500'>
          Explore our network of verified specialists and book a consultation that fits your schedule.
        </p>
      </div>

      <div className='no-scrollbar mt-8 flex gap-4 overflow-x-auto pb-2 sm:grid sm:grid-cols-3 md:grid-cols-6'>
        {specialityData.map((item) => (
          <Link
            key={item.speciality}
            to={`/doctors/${encodeURIComponent(item.speciality)}`}
            onClick={() => window.scrollTo(0, 0)}
            className='surface-card-hover group flex w-36 shrink-0 flex-col items-center gap-3 p-4 text-center sm:w-auto'
          >
            <span className='flex h-16 w-16 items-center justify-center rounded-2xl bg-indigo-50/70 p-2.5 transition-colors group-hover:bg-indigo-100/80'>
              <img className='h-full w-full object-contain' src={item.image} alt={item.speciality} />
            </span>
            <p className='text-xs font-medium text-slate-700 transition-colors group-hover:text-brand'>
              {item.speciality}
            </p>
          </Link>
        ))}
      </div>
    </section>
  )
}

export default SpeacialityMenu
