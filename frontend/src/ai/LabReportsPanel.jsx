import { useContext, useEffect, useState } from 'react'
import { AppContext } from '../context/AppContext'
import { getSharedAiStatus } from './aiApi'
import {
  deleteLabDocument,
  describeLabError,
  getLabDocuments,
  LAB_CONSENT_TEXT,
  MAX_LAB_FILE_BYTES,
  uploadLabDocument
} from './labReportsApi'

const formatDate = (value) => {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString()
}

export const LabReportsPanel = () => {
  const { token, user, authLoading } = useContext(AppContext)
  const userId = String(user?._id || user?.id || '')
  const isPatient = Boolean(token) && !authLoading &&
    String(user?.role || '').toLowerCase() === 'patient'

  const [enabled, setEnabled] = useState(false)
  const [open, setOpen] = useState(false)
  const [documents, setDocuments] = useState(null)
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState('')
  const [pendingDeleteId, setPendingDeleteId] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    setOpen(false)
    setDocuments(null)
    setLoading(false)
    setBusy('')
    setPendingDeleteId('')
    setError('')
    setNotice('')
  }, [token, userId])

  // Public feature probe with no patient data; document listing stays lazy until open.
  useEffect(() => {
    if (!isPatient) {
      setEnabled(false)
      return undefined
    }
    let active = true
    getSharedAiStatus()
      .then((data) => {
        if (active) setEnabled(Boolean(data?.enabled && data?.configured !== false))
      })
      .catch(() => {
        if (active) setEnabled(false)
      })
    return () => { active = false }
  }, [isPatient, token, userId])

  if (!isPatient || !enabled) return null

  const loadDocuments = async () => {
    setLoading(true)
    setError('')
    try {
      const data = await getLabDocuments(token)
      setDocuments(Array.isArray(data?.documents) ? data.documents : [])
    } catch (loadError) {
      setError(describeLabError(loadError))
    } finally {
      setLoading(false)
    }
  }

  const handleToggle = () => {
    if (open) {
      setOpen(false)
      return
    }
    setOpen(true)
    setError('')
    setNotice('')
    // Fetch the document list only on the first open (or to retry a failed load).
    if (documents === null && !loading) loadDocuments()
  }

  const handleUpload = async (event) => {
    const file = event.target.files?.[0]
    if (!file) return

    setError('')
    setNotice('')
    try {
      if (!/\.pdf$/i.test(file.name || '')) {
        throw new Error('Only PDF files are supported.')
      }
      if (file.size > MAX_LAB_FILE_BYTES) {
        throw new Error('Lab report PDF must be 5 MB or smaller.')
      }

      setBusy('upload')
      const data = await uploadLabDocument(file, token)
      setDocuments((previous) => [data?.document, ...(previous || [])].filter(Boolean))
      setNotice('Lab report uploaded.')
    } catch (uploadError) {
      setError(describeLabError(uploadError))
    } finally {
      event.target.value = ''
      setBusy('')
    }
  }

  const handleDelete = async (documentId) => {
    setError('')
    setNotice('')
    setBusy(String(documentId))
    try {
      await deleteLabDocument(documentId, token)
      setDocuments((previous) =>
        (previous || []).filter((doc) => String(doc.id || doc._id) !== String(documentId))
      )
      setPendingDeleteId('')
      setNotice('Lab report deleted.')
    } catch (deleteError) {
      setError(describeLabError(deleteError, {
        notFoundMessage: 'This report was already deleted.'
      }))
      setPendingDeleteId('')
    } finally {
      setBusy('')
    }
  }

  return (
    <section className='mt-6 rounded-xl border border-gray-100 bg-white p-6'>
      <button
        type='button'
        aria-expanded={open}
        onClick={handleToggle}
        disabled={Boolean(busy)}
        className='text-sm font-medium uppercase tracking-wide text-neutral-500 transition-colors hover:text-[#5f6FFF] disabled:cursor-not-allowed disabled:opacity-60'
      >
        {open ? 'Hide my lab reports' : 'My lab reports'}
      </button>

      {open && (
        <div className='mt-4'>
          <p className='rounded-lg border border-blue-100 bg-blue-50/60 px-4 py-3 text-xs text-gray-700'>
            {LAB_CONSENT_TEXT}
          </p>

          <div className='mt-4 flex flex-wrap items-center gap-3'>
            <label
              htmlFor='lab-report-file'
              className='cursor-pointer rounded-full bg-[#5f6FFF] px-5 py-2 text-xs font-medium text-white transition-colors hover:bg-[#4f5fe0]'
            >
              {busy === 'upload' ? 'Uploading...' : 'Upload PDF'}
            </label>
            <input
              id='lab-report-file'
              className='sr-only'
              type='file'
              accept='.pdf,application/pdf'
              onChange={handleUpload}
              disabled={Boolean(busy)}
            />
            <span className='text-xs text-gray-500'>PDF, up to 5 MB and 20 pages.</span>
          </div>

          {busy === 'upload' && (
            <p className='mt-3 text-xs text-gray-500' role='status'>
              Reading and indexing the report. This may take a moment...
            </p>
          )}

          {error && (
            <div className='mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700' role='alert'>
              <p>{error}</p>
              {documents === null && !loading && (
                <button
                  type='button'
                  onClick={loadDocuments}
                  className='mt-2 text-xs font-medium text-red-700 underline'
                >
                  Retry loading reports
                </button>
              )}
            </div>
          )}
          {notice && (
            <p className='mt-4 rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700' role='status'>
              {notice}
            </p>
          )}

          {loading && <p className='mt-4 text-sm text-gray-500'>Loading your reports...</p>}

          {!loading && documents && documents.length === 0 && (
            <p className='mt-4 text-sm text-gray-500'>No lab reports uploaded yet.</p>
          )}

          {!loading && documents && documents.length > 0 && (
            <ul className='mt-4 divide-y divide-gray-100'>
              {documents.map((doc) => {
                const docId = String(doc.id || doc._id)
                const isPending = pendingDeleteId === docId
                return (
                  <li key={docId} className='flex flex-wrap items-center justify-between gap-3 py-3'>
                    <div className='min-w-0'>
                      <p className='truncate text-sm font-medium text-neutral-800'>{doc.filename}</p>
                      <p className='mt-0.5 text-xs text-gray-500'>
                        {[doc.pageCount ? `${doc.pageCount} ${doc.pageCount === 1 ? 'page' : 'pages'}` : '', formatDate(doc.createdAt)]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    </div>

                    {isPending ? (
                      <div className='flex items-center gap-2 text-xs'>
                        <span className='text-gray-600'>Delete this report?</span>
                        <button
                          type='button'
                          onClick={() => setPendingDeleteId('')}
                          disabled={Boolean(busy)}
                          className='rounded-full border border-gray-300 px-3 py-1 text-gray-600 hover:bg-gray-50 disabled:opacity-60'
                        >
                          Cancel
                        </button>
                        <button
                          type='button'
                          onClick={() => handleDelete(docId)}
                          disabled={Boolean(busy)}
                          className='rounded-full bg-red-600 px-3 py-1 text-white hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-60'
                        >
                          {busy === docId ? 'Deleting...' : 'Confirm delete'}
                        </button>
                      </div>
                    ) : (
                      <button
                        type='button'
                        onClick={() => setPendingDeleteId(docId)}
                        disabled={Boolean(busy)}
                        className='rounded-full border border-red-300 px-3 py-1 text-xs text-red-600 transition-colors hover:bg-red-600 hover:text-white disabled:cursor-not-allowed disabled:opacity-60'
                      >
                        Delete
                      </button>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      )}
    </section>
  )
}

export default LabReportsPanel
