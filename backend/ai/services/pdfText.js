import { createRequire } from 'module'
import { pathToFileURL } from 'url'
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs'

import { AppError } from '../../utils/AppError.js'
import { LAB_PDF_MAGIC, MAX_LAB_PAGES } from '../middlewares/labValidation.js'

const require = createRequire(import.meta.url)
pdfjsLib.GlobalWorkerOptions.workerSrc = pathToFileURL(
  require.resolve('pdfjs-dist/legacy/build/pdf.worker.mjs')
).href
const standardFontDataUrl = new URL(
  './standard_fonts/',
  pathToFileURL(require.resolve('pdfjs-dist/package.json'))
).href

const DEFAULT_EXTRACTION_TIMEOUT_MS = 20000
const MIN_EXTRACTED_CHARS = 20

// Never evaluate PDF-embedded JavaScript; use PDF.js's legacy Node build.
const baseLoadOptions = {
  isEvalSupported: false,
  useSystemFonts: true,
  standardFontDataUrl,
  disableFontFace: true,
  verbosity: 0,
  useWorkerFetch: false,
  password: ''
}

const pageTextFromContent = (content) => {
  let text = ''
  for (const item of content.items || []) {
    if (typeof item.str !== 'string') continue
    text += item.str + (item.hasEOL ? '\n' : ' ')
  }
  return text.replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').trim()
}

const mapPdfError = (error) => {
  if (error instanceof AppError) return error
  if (error?.name === 'PasswordException') {
    return new AppError(400, 'Password-protected PDFs are not supported')
  }
  if (error?.name === 'InvalidPDFException' || error?.name === 'MissingPDFException') {
    return new AppError(400, 'Could not read this PDF')
  }
  return new AppError(400, 'Could not read this PDF')
}

// Extracts text per 1-based page from an in-memory PDF buffer.
// Page count is checked before page-level text extraction; extraction is bounded by a timeout.
export const extractPdfPages = async (buffer, {
  maxPages = MAX_LAB_PAGES,
  timeoutMs = DEFAULT_EXTRACTION_TIMEOUT_MS,
  pdfjs = pdfjsLib
} = {}) => {
  if (!Buffer.isBuffer(buffer) || buffer.subarray(0, 5).toString('latin1') !== LAB_PDF_MAGIC) {
    throw new AppError(400, 'Only PDF files are supported')
  }

  let loadingTask
  let timer
  try {
    // Copy into a fresh Uint8Array: PDF.js may transfer/detach the underlying buffer.
    loadingTask = pdfjs.getDocument({
      ...baseLoadOptions,
      data: new Uint8Array(buffer)
    })
    // Avoid an unhandled rejection if loadingTask settles after the timeout race.
    loadingTask.promise.catch(() => {})

    const timedTask = Promise.race([
      loadingTask.promise,
      new Promise((resolve, reject) => {
        timer = setTimeout(() => {
          loadingTask.destroy().catch(() => {})
          reject(new AppError(400, 'PDF extraction timed out'))
        }, timeoutMs)
      })
    ])

    const doc = await timedTask
    // Check page count before extracting any page text.
    if (doc.numPages > maxPages) {
      throw new AppError(400, `PDFs with more than ${maxPages} pages are not supported`)
    }

    const pages = []
    let totalChars = 0
    for (let pageNumber = 1; pageNumber <= doc.numPages; pageNumber += 1) {
      const page = await doc.getPage(pageNumber)
      const content = await page.getTextContent()
      const text = pageTextFromContent(content)
      totalChars += text.replace(/\s+/g, '').length
      pages.push({ page: pageNumber, text })
      page.cleanup?.()
    }

    if (totalChars < MIN_EXTRACTED_CHARS) {
      throw new AppError(400, 'Scanned PDFs are not supported yet')
    }

    return { pageCount: doc.numPages, pages }
  } catch (error) {
    throw mapPdfError(error)
  } finally {
    clearTimeout(timer)
    if (loadingTask) {
      await loadingTask.destroy().catch(() => {})
    }
  }
}
