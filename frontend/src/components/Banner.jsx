import React from 'react'
import { useNavigate } from 'react-router-dom'
import { assets } from '../assets/assets'

const Banner = () => {
  const navigate = useNavigate()

  return (
    <section className='relative my-12 overflow-hidden rounded-3xl bg-slate-900 px-6 pt-10 text-white shadow-[0_20px_50px_-12px_rgba(15,23,42,0.3)] sm:px-10 md:px-14'>
      <div
        className='pointer-events-none absolute -left-20 -bottom-20 h-72 w-72 rounded-full bg-indigo-500/25 blur-3xl'
        aria-hidden='true'
      />
      <div className='relative flex flex-col items-center gap-8 md:flex-row md:items-end'>
        <div className='flex-1 pb-10 md:py-14'>
          <p className='text-xs font-semibold uppercase tracking-wider text-indigo-300'>
            Start in minutes
          </p>
          <h2 className='mt-2 font-display text-2xl font-bold leading-tight tracking-tight text-white sm:text-3xl lg:text-4xl'>
            Book your consultation with 100+ trusted doctors
          </h2>
          <p className='mt-3 max-w-md text-sm leading-relaxed text-slate-300'>
            Create your free patient account to manage appointments, receive reminders, and access consultation summaries.
          </p>
          <button
            type='button'
            onClick={() => {
              navigate('/login')
              window.scrollTo(0, 0)
            }}
            className='mt-6 inline-flex items-center gap-2 rounded-full bg-white px-7 py-3 text-sm font-semibold text-slate-900 shadow-sm transition-all duration-150 hover:-translate-y-0.5 hover:bg-indigo-50'
          >
            Create account
          </button>
        </div>

        <div className='hidden w-full justify-end md:flex md:w-[340px] lg:w-[380px]'>
          <img
            className='h-auto max-h-[320px] w-auto object-contain'
            src={assets.appointment_img}
            alt='Doctor ready for consultation'
          />
        </div>
      </div>
    </section>
  )
}

export default Banner
