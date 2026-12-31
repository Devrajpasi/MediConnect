import { assets } from '../assets/assets'

const Contact = () => {
  return (
    <div className='py-8 sm:py-12'>
      <div className='mx-auto max-w-2xl text-center'>
        <p className='text-xs font-semibold uppercase tracking-wider text-brand'>Support</p>
        <h1 className='mt-2 font-display text-3xl font-semibold tracking-tight text-slate-900 sm:text-4xl'>
          Contact us
        </h1>
        <p className='mt-2 text-sm text-slate-500'>
          Have questions about booking, doctor verification, or your account? Reach out to our team.
        </p>
      </div>

      <div className='surface-card mx-auto mt-10 grid max-w-4xl overflow-hidden md:grid-cols-[360px_1fr]'>
        <img
          className='h-72 w-full object-cover md:h-full'
          src={assets.contact_image}
          alt='MediConnect support team'
        />

        <div className='flex flex-col justify-center gap-6 p-6 text-sm sm:p-10'>
          <div>
            <h2 className='font-display text-base font-semibold text-slate-900'>Our office</h2>
            <p className='mt-1.5 leading-relaxed text-slate-600'>
              Barister Mullah colony, Teliarganj<br />Prayagraj - 211006
            </p>
            <div className='mt-3 flex flex-col gap-1 text-slate-600'>
              <p>
                Tel:{' '}
                <a href='tel:+919338828383' className='font-medium text-brand hover:underline'>
                  +91-9338828383
                </a>
              </p>
              <p>
                Email:{' '}
                <a href='mailto:support@mediconnect.com' className='font-medium text-brand hover:underline'>
                  support@mediconnect.com
                </a>
              </p>
            </div>
          </div>

          <div className='border-t border-slate-100 pt-5'>
            <h2 className='font-display text-base font-semibold text-slate-900'>Careers at MediConnect</h2>
            <p className='mt-1.5 text-slate-600'>
              Learn more about our engineering and clinical operations teams.
            </p>
            <a
              href='mailto:careers@mediconnect.com?subject=Careers%20at%20MediConnect'
              className='btn-secondary mt-4 rounded-full px-6 py-2.5'
            >
              Explore jobs
            </a>
          </div>
        </div>
      </div>
    </div>
  )
}

export default Contact
