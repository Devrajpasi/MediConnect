import { Link } from 'react-router-dom'

const Footer = () => {
  return (
    <footer className='mt-20 border-t border-slate-200/80 bg-white'>
      <div className='mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8'>
        <div className='grid grid-cols-1 gap-10 sm:grid-cols-[2fr_1fr_1fr] lg:gap-16'>
          <div className='flex flex-col gap-4'>
            <Link to='/' onClick={() => window.scrollTo(0, 0)} className='inline-flex w-fit items-center gap-2.5'>
              <span className='flex h-8 w-8 items-center justify-center rounded-xl bg-brand text-white'>
                <svg className='h-4 w-4' viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth='2.2' strokeLinecap='round' strokeLinejoin='round' aria-hidden='true'>
                  <path d='M12 5v14M5 12h14' />
                </svg>
              </span>
              <span className='font-display text-lg font-bold tracking-tight text-slate-900'>
                Medi<span className='text-brand'>Connect</span>
              </span>
            </Link>
            <p className='max-w-sm text-sm leading-relaxed text-slate-500'>
              MediConnect helps you find verified doctors, book consultations, and manage your healthcare appointments in one secure place.
            </p>
          </div>

          <div className='flex flex-col gap-3'>
            <p className='text-xs font-semibold uppercase tracking-wider text-slate-900'>Company</p>
            <ul className='flex flex-col gap-2.5 text-sm text-slate-500'>
              <li><Link to='/' className='transition-colors hover:text-brand'>Home</Link></li>
              <li><Link to='/doctors' className='transition-colors hover:text-brand'>Find Doctors</Link></li>
              <li><Link to='/about' className='transition-colors hover:text-brand'>About us</Link></li>
              <li><Link to='/contact' className='transition-colors hover:text-brand'>Contact us</Link></li>
              <li>
                <a href='mailto:support@mediconnect.com?subject=Privacy%20policy%20request' className='transition-colors hover:text-brand'>
                  Privacy Policy
                </a>
              </li>
            </ul>
          </div>

          <div className='flex flex-col gap-3'>
            <p className='text-xs font-semibold uppercase tracking-wider text-slate-900'>Get in touch</p>
            <ul className='flex flex-col gap-2.5 text-sm text-slate-500'>
              <li>
                <a href='tel:+919338828383' className='transition-colors hover:text-brand'>
                  +91-9338828383
                </a>
              </li>
              <li>
                <a href='mailto:support@mediconnect.com' className='transition-colors hover:text-brand'>
                  support@mediconnect.com
                </a>
              </li>
            </ul>
          </div>
        </div>

        <div className='mt-10 flex flex-col items-center justify-between gap-3 border-t border-slate-100 pt-6 text-xs text-slate-400 sm:flex-row'>
          <p>&copy; {new Date().getFullYear()} MediConnect. All rights reserved.</p>
          <p>Trusted digital healthcare scheduling</p>
        </div>
      </div>
    </footer>
  )
}

export default Footer
