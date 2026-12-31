import React from 'react'
import { Link } from 'react-router-dom'
import { assets } from '../assets/assets'

const Header = () => {
  return (
    <section className='relative overflow-hidden rounded-3xl bg-gradient-to-br from-indigo-600 via-indigo-600 to-indigo-800 px-6 pt-10 text-white shadow-[0_20px_50px_-12px_rgba(79,70,229,0.35)] sm:px-10 md:px-14 lg:px-16'>
      <div
        className='pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-white/10 blur-3xl'
        aria-hidden='true'
      />
      <div className='relative flex flex-col items-center gap-8 md:flex-row md:items-end'>
        {/* Left Side */}
        <div className='flex flex-1 flex-col items-start justify-center gap-5 pb-10 md:py-16'>
          <span className='inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3.5 py-1 text-xs font-medium text-indigo-50 backdrop-blur-xs'>
            <span className='h-1.5 w-1.5 rounded-full bg-teal-300' />
            Verified specialists · Instant slot booking
          </span>

          <h1 className='font-display text-3xl font-bold leading-[1.15] tracking-tight text-white sm:text-4xl lg:text-5xl'>
            Book appointments with trusted doctors
          </h1>

          <div className='flex flex-col items-start gap-3 sm:flex-row sm:items-center'>
            <img
              className='w-24 shrink-0'
              src={assets.group_profiles}
              alt='Patients using MediConnect'
            />
            <p className='max-w-md text-sm leading-relaxed text-indigo-100'>
              Browse verified healthcare professionals by speciality, compare fees, and schedule your consultation in seconds.
            </p>
          </div>

          <div className='mt-1 flex flex-wrap items-center gap-3'>
            <a
              href='#speciality'
              className='inline-flex items-center gap-2 rounded-full bg-white px-6 py-3 text-sm font-semibold text-indigo-700 shadow-sm transition-all duration-150 hover:-translate-y-0.5 hover:bg-indigo-50'
            >
              Book appointment
              <svg className='h-4 w-4' viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth='2' strokeLinecap='round' strokeLinejoin='round' aria-hidden='true'>
                <path d='M5 12h14M13 5l7 7-7 7' />
              </svg>
            </a>
            <Link
              to='/doctors'
              className='inline-flex items-center rounded-full border border-white/25 bg-white/10 px-5 py-3 text-sm font-medium text-white transition-colors hover:bg-white/20'
            >
              Browse all doctors
            </Link>
          </div>
        </div>

        {/* Right Side */}
        <div className='flex w-full justify-center md:w-[46%] md:justify-end'>
          <img
            className='h-auto max-h-[380px] w-auto object-contain md:max-h-[430px]'
            src={assets.header_img}
            alt='MediConnect specialist doctors'
          />
        </div>
      </div>
    </section>
  )
}

export default Header
