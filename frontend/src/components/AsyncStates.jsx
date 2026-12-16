import React from 'react'

export const LoadingState = ({ label = 'Loading...' }) => (
  <div
    className='flex min-h-48 items-center justify-center rounded-xl border border-gray-100 bg-white'
    role='status'
    aria-live='polite'
  >
    <div className='flex flex-col items-center gap-3 text-sm text-gray-500'>
      <span className='h-8 w-8 animate-spin rounded-full border-2 border-gray-300 border-t-[#5f6FFF]' />
      <p>{label}</p>
    </div>
  </div>
)

export const ErrorState = ({ message, onRetry }) => (
  <div className='flex min-h-48 flex-col items-center justify-center gap-3 rounded-xl border border-red-100 bg-red-50 p-6 text-center' role='alert'>
    <p className='text-sm font-medium text-red-700'>Unable to load this content</p>
    {message && <p className='max-w-md text-sm text-red-600'>{message}</p>}
    {onRetry && (
      <button
        type='button'
        onClick={onRetry}
        className='rounded-full border border-red-300 px-5 py-2 text-sm text-red-700 transition-colors hover:bg-red-100'
      >
        Try again
      </button>
    )}
  </div>
)

export const EmptyState = ({ message }) => (
  <div className='flex min-h-48 items-center justify-center rounded-xl border border-dashed border-gray-300 bg-white p-6 text-center'>
    <p className='text-sm text-gray-500'>{message}</p>
  </div>
)
