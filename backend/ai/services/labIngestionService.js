import { AppError } from '../../utils/AppError.js'
import {
  LAB_EMBEDDING_BATCH_SIZE,
  MAX_LAB_CHUNKS_PER_PATIENT,
  MAX_LAB_DOCS_PER_PATIENT,
  MAX_LAB_PAGES
} from '../middlewares/labValidation.js'
import aiLabDocumentModel from '../models/aiLabDocumentModel.js'
import aiLabChunkModel from '../models/aiLabChunkModel.js'
import { chunkLabPages } from './labChunker.js'
import { extractPdfPages } from './pdfText.js'
import { recordAuditEvent } from './auditService.js'

const audit = (params, deps) =>
  (deps.recordAudit || recordAuditEvent)(params)

const cleanupDocument = async (documentId, patientId, deps) => {
  await (deps.chunkModel || aiLabChunkModel).deleteMany({
    patient: patientId,
    documentId
  })
  await (deps.documentModel || aiLabDocumentModel).deleteOne({
    _id: documentId,
    patient: patientId
  })
}

// All-or-nothing ingestion: PDFs are read in memory, never written to disk,
// and any embedding/DB failure removes the document and its chunks.
export const ingestLabDocument = async ({
  buffer,
  filename,
  user,
  session = {},
  provider,
  deps = {}
} = {}) => {
  const documentModel = deps.documentModel || aiLabDocumentModel
  const chunkModel = deps.chunkModel || aiLabChunkModel
  const patientId = user?._id
  const toolName = 'lab_document_upload'
  const baseAudit = {
    requestId: session.requestId,
    userId: patientId,
    role: 'patient',
    toolName,
    // Filename is stored only as a length + SHA-256 fingerprint.
    args: { notes: filename },
    resultSummary: {}
  }

  try {
    const existingDocs = await documentModel.countDocuments({ patient: patientId })
    if (existingDocs >= MAX_LAB_DOCS_PER_PATIENT) {
      throw new AppError(400, `You can store at most ${MAX_LAB_DOCS_PER_PATIENT} lab reports`)
    }

    const { pageCount, pages } = await (deps.extractPdf || extractPdfPages)(buffer)
    if (pageCount > MAX_LAB_PAGES) {
      throw new AppError(400, `PDFs with more than ${MAX_LAB_PAGES} pages are not supported`)
    }
    const chunks = (deps.chunkPages || chunkLabPages)(pages)
    if (!chunks.length) {
      throw new AppError(400, 'Scanned PDFs are not supported yet')
    }

    const existingChunks = await chunkModel.countDocuments({ patient: patientId })
    if (existingChunks + chunks.length > MAX_LAB_CHUNKS_PER_PATIENT) {
      throw new AppError(400, `This patient has reached the ${MAX_LAB_CHUNKS_PER_PATIENT}-chunk lab report limit`)
    }

    const document = await documentModel.create({
      patient: patientId,
      filename,
      pageCount,
      chunkCount: chunks.length
    })

    try {
      for (let index = 0; index < chunks.length; index += LAB_EMBEDDING_BATCH_SIZE) {
        const batch = chunks.slice(index, index + LAB_EMBEDDING_BATCH_SIZE)
        const embeddings = await provider.embedTexts(
          batch.map((chunk) => chunk.text),
          { taskType: 'RETRIEVAL_DOCUMENT', title: filename }
        )
        if (!Array.isArray(embeddings) || embeddings.length !== batch.length) {
          throw new AppError(502, 'Embedding provider returned an invalid response')
        }
        await chunkModel.insertMany(batch.map((chunk, offset) => ({
          patient: patientId,
          documentId: document._id,
          filename,
          page: chunk.page,
          chunkIndex: chunk.chunkIndex,
          text: chunk.text,
          embedding: embeddings[offset]
        })))
      }
    } catch (error) {
      await cleanupDocument(document._id, patientId, deps)
      throw error
    }

    await audit({
      ...baseAudit,
      phase: 'confirmed',
      status: 'ok',
      resultSummary: { documentId: document._id, pageCount, chunkCount: chunks.length }
    }, deps)

    return {
      id: document._id,
      filename: document.filename,
      pageCount: document.pageCount,
      chunkCount: document.chunkCount,
      createdAt: document.createdAt
    }
  } catch (error) {
    if (!(error instanceof AppError) || error.statusCode !== 400) {
      await audit({
        ...baseAudit,
        phase: 'tool_call',
        status: error instanceof AppError && error.statusCode === 429 ? 'blocked' : 'error',
        // Never persist raw upstream/provider text in audit logs.
        errorMessage: error instanceof AppError ? error.message : 'Lab report ingestion failed'
      }, deps)
    }
    throw error
  }
}

export const listLabDocuments = async ({ user }) => {
  return aiLabDocumentModel
    .find({ patient: user._id })
    .select('_id filename pageCount chunkCount createdAt')
    .sort({ createdAt: -1 })
    .lean()
}

export const deleteLabDocument = async ({ id, user, session = {}, deps = {} }) => {
  const documentModel = deps.documentModel || aiLabDocumentModel
  const chunkModel = deps.chunkModel || aiLabChunkModel
  const document = await documentModel.findOneAndDelete({
    _id: id,
    patient: user._id
  })
  if (!document) {
    throw new AppError(404, 'Lab report not found')
  }

  const deletedChunks = await chunkModel.deleteMany({
    patient: user._id,
    documentId: document._id
  })

  await audit({
    requestId: session.requestId,
    userId: user._id,
    role: 'patient',
    toolName: 'lab_document_delete',
    phase: 'confirmed',
    status: 'ok',
    args: { notes: document.filename },
    resultSummary: { documentId: document._id, deletedChunks: deletedChunks.deletedCount }
  }, deps)

  return { id: document._id, deletedChunks: deletedChunks.deletedCount }
}
