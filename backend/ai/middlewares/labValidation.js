import path from 'path'
import multer from 'multer'
import { AppError } from '../../utils/AppError.js'
import { validateObjectIdParam } from './aiValidation.js'

export const MAX_LAB_FILE_BYTES = 5 * 1024 * 1024
export const MAX_LAB_PAGES = 20
export const MAX_LAB_DOCS_PER_PATIENT = 10
export const MAX_LAB_CHUNKS_PER_PATIENT = 400
export const MAX_LAB_QUESTION_LENGTH = 500
export const MAX_LAB_FILENAME_LENGTH = 180
export const LAB_CHUNK_SIZE = 800
export const LAB_CHUNK_OVERLAP = 100
export const LAB_EMBEDDING_BATCH_SIZE = 16
export const MAX_LAB_TOP_K = 6
export const MAX_LAB_ANSWER_LENGTH = 2000
export const MAX_LAB_CITATIONS = 10
export const LAB_PDF_MAGIC = '%PDF-'

export const validateLabDocumentIdParam = () =>
  validateObjectIdParam('id', 'lab document identifier')

export const sanitizeLabFilename = (rawName) => {
  const base = path.basename(String(rawName || '')).replace(/[^A-Za-z0-9._ -]/g, '_')
  const trimmed = base.trim().replace(/^\.+/, '').slice(0, MAX_LAB_FILENAME_LENGTH)
  return trimmed || 'lab-report.pdf'
}

// In-memory only: never write uploaded PDFs to disk or to external storage.
export const createLabUploadMiddleware = () =>
  multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_LAB_FILE_BYTES, files: 1, fields: 0, parts: 2 }
  }).single('file')

// Multer errors must surface as 400/413 (never 500).
export const handleLabUploadError = (error, req, res, next) => {
  if (error instanceof multer.MulterError) {
    if (error.code === 'LIMIT_FILE_SIZE') {
      return next(new AppError(413, `Lab report PDF must be ${MAX_LAB_FILE_BYTES / (1024 * 1024)} MB or smaller`))
    }
    return next(new AppError(400, 'Invalid lab report upload'))
  }
  if (error instanceof AppError) return next(error)
  return next(new AppError(400, 'Invalid lab report upload'))
}

export const validateLabUpload = (req, res, next) => {
  const file = req.file
  if (!file || !Buffer.isBuffer(file.buffer) || !file.buffer.length) {
    return next(new AppError(400, 'Choose a PDF lab report to upload'))
  }
  if (file.size > MAX_LAB_FILE_BYTES) {
    return next(new AppError(413, `Lab report PDF must be ${MAX_LAB_FILE_BYTES / (1024 * 1024)} MB or smaller`))
  }
  // Magic bytes, not just the client-supplied MIME type.
  if (file.buffer.subarray(0, 5).toString('latin1') !== LAB_PDF_MAGIC) {
    return next(new AppError(400, 'Only PDF files are supported'))
  }

  req.validatedLabUpload = {
    buffer: file.buffer,
    filename: sanitizeLabFilename(file.originalname)
  }
  next()
}

export const validateLabAskBody = (req, res, next) => {
  const body = req.body
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return next(new AppError(400, 'Request body must be a JSON object'))
  }
  const extraKeys = Object.keys(body).filter((key) => key !== 'question')
  if (extraKeys.length) {
    return next(new AppError(400, 'Invalid question request',
      extraKeys.map((field) => ({ field, message: 'Unsupported field' }))))
  }
  const question = typeof body.question === 'string' ? body.question.trim() : ''
  if (!question) {
    return next(new AppError(400, 'Enter a question about the lab report', [
      { field: 'question', message: 'Question is required' }
    ]))
  }
  if (question.length > MAX_LAB_QUESTION_LENGTH) {
    return next(new AppError(400, `Question must be under ${MAX_LAB_QUESTION_LENGTH} characters`, [
      { field: 'question', message: `Keep question under ${MAX_LAB_QUESTION_LENGTH} characters` }
    ]))
  }
  req.validatedLabBody = { question }
  next()
}
