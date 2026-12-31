import React from 'react'

export const LoadingState = ({ label = 'Loading...' }) => (
  <div
    className='surface-card flex min-h-52 items-center justify-center p-8'
    role='status'
    aria-live='polite'
  >
    <div className='flex flex-col items-center gap-3 text-sm text-slate-500'>
      <span className='h-8 w-8 animate-spin rounded-full border-2 border-slate-200 border-t-brand' />
      <p className='font-medium text-slate-600'>{label}</p>
    </div>
  </div>
)

export const ErrorState = ({ message, onRetry }) => (
  <div
    className='flex min-h-52 flex-col items-center justify-center gap-3 rounded-2xl border border-rose-200/80 bg-rose-50/70 p-8 text-center'
    role='alert'
  >
    <span className='flex h-10 w-10 items-center justify-center rounded-full bg-rose-100 text-rose-600'>
      <svg className='h-5 w-5' viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth='2' strokeLinecap='round' strokeLinejoin='round' aria-hidden='true'>
        <circle cx='12' cy='12' r='9' />
        <path d='M12 8v4M12 16h.01' />
      </svg>
    </span>
    <div>
      <p className='text-sm font-semibold text-rose-900'>Unable to load this content</p>
      {message && <p className='mt-1 max-w-md text-sm text-rose-700'>{message}</p>}
    </div>
    {onRetry && (
      <button
        type='button'
        onClick={onRetry}
        className='btn-secondary mt-1 rounded-full border-rose-200 px-5 py-2 text-xs text-rose-700 hover:border-rose-300 hover:bg-rose-100/70 hover:text-rose-800'
      >
        Try again
      </button>
    )}
  </div>
)

export const EmptyState = ({ message }) => (
  <div className='flex min-h-52 flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-slate-300/90 bg-white/70 p-8 text-center'>
    <span className='flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 text-slate-400'>
      <svg className='h-5 w-5' viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth='1.8' strokeLinecap='round' strokeLinejoin='round' aria-hidden='true'>
        <circle cx='11' cy='11' r='7' />
        <path d='m20 20-3.5-3.5' />
      </svg>
    </span>
    <p className='max-w-sm text-sm text-slate-500'>{message}</p>
  </div>
)
