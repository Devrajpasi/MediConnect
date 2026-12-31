import React from 'react'
import { assets } from '../assets/assets'

const pillars = [
  {
    title: 'Efficiency',
    description: 'Streamlined appointment scheduling that fits seamlessly into your daily routine.'
  },
  {
    title: 'Convenience',
    description: 'Direct access to a curated network of verified healthcare professionals.'
  },
  {
    title: 'Personalization',
    description: 'Tailored reminders, lab document organization, and clear consultation summaries.'
  }
]

const About = () => {
  return (
    <div className='py-8 sm:py-12'>
      <div className='mx-auto max-w-2xl text-center'>
        <p className='text-xs font-semibold uppercase tracking-wider text-brand'>About MediConnect</p>
        <h1 className='mt-2 font-display text-3xl font-semibold tracking-tight text-slate-900 sm:text-4xl'>
          Healthcare scheduling built around trust
        </h1>
      </div>

      <div className='surface-card mt-10 grid overflow-hidden md:grid-cols-[380px_1fr]'>
        <img
          className='h-72 w-full object-cover md:h-full'
          src={assets.about_image}
          alt='Doctor consulting a patient'
        />
        <div className='flex flex-col justify-center gap-5 p-6 text-sm leading-relaxed text-slate-600 sm:p-10'>
          <p>
            MediConnect brings patients and verified healthcare professionals together in one calm, reliable workspace. Search by speciality, review a doctor&apos;s credentials, and book a consultation at a time that works for you.
          </p>
          <p>
            Every doctor application is reviewed by our admin team before appearing in search. Once you book, your appointments, reminders, and consultation summaries stay organized in your account.
          </p>
          <div className='border-t border-slate-100 pt-4'>
            <h2 className='font-display text-base font-semibold text-slate-900'>Our vision</h2>
            <p className='mt-1.5'>
              To make trusted medical guidance easier to reach, with transparent profiles and a booking experience that respects your time.
            </p>
          </div>
        </div>
      </div>

      <section className='mt-14'>
        <h2 className='font-display text-xl font-semibold tracking-tight text-slate-900'>
          Why choose MediConnect
        </h2>
        <div className='mt-6 grid gap-5 md:grid-cols-3'>
          {pillars.map((item) => (
            <article key={item.title} className='surface-card-hover p-6 sm:p-7'>
              <span className='inline-flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-brand'>
                <svg className='h-4 w-4' viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth='2.2' strokeLinecap='round' strokeLinejoin='round' aria-hidden='true'>
                  <path d='M20 6 9 17l-5-5' />
                </svg>
              </span>
              <h3 className='mt-4 font-display text-base font-semibold text-slate-900'>{item.title}</h3>
              <p className='mt-2 text-sm leading-relaxed text-slate-600'>{item.description}</p>
            </article>
          ))}
        </div>
      </section>
    </div>
  )
}

export default About
