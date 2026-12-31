import { Link } from 'react-router-dom'

const NotFound = () => (
  <div className='flex min-h-[65vh] flex-col items-center justify-center py-16 text-center'>
    <span className='rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold uppercase tracking-widest text-brand'>
      404
    </span>
    <h1 className='mt-4 font-display text-3xl font-semibold tracking-tight text-slate-900'>
      Page not found
    </h1>
    <p className='mt-2.5 max-w-md text-sm leading-relaxed text-slate-500'>
      The page you are looking for does not exist or has moved. Try browsing our doctors or head back home.
    </p>
    <div className='mt-7 flex flex-wrap justify-center gap-3'>
      <Link to='/' className='btn-primary rounded-full px-7 py-2.5'>
        Back to home
      </Link>
      <Link to='/doctors' className='btn-secondary rounded-full px-7 py-2.5'>
        Find a doctor
      </Link>
    </div>
  </div>
)

export default NotFound
