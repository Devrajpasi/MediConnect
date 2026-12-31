import { AppError } from '../../utils/AppError.js'
import aiLabChunkModel from '../models/aiLabChunkModel.js'
import aiLabDocumentModel from '../models/aiLabDocumentModel.js'
import { MAX_LAB_TOP_K } from '../middlewares/labValidation.js'

const cosineSimilarity = (left, right) => {
  if (
    !Array.isArray(left) ||
    !Array.isArray(right) ||
    left.length !== right.length ||
    !left.length
  ) {
    return -1
  }
  let dot = 0
  let normLeft = 0
  let normRight = 0
  for (let index = 0; index < left.length; index += 1) {
    const a = Number(left[index])
    const b = Number(right[index])
    if (!Number.isFinite(a) || !Number.isFinite(b)) return -1
    dot += a * b
    normLeft += a * a
    normRight += b * b
  }
  if (normLeft === 0 || normRight === 0) return -1
  return dot / (Math.sqrt(normLeft) * Math.sqrt(normRight))
}

// Rank already-fetched chunks in Node by cosine similarity to the query vector.
export const rankChunksByCosine = (chunks, queryVector, topK = MAX_LAB_TOP_K) => {
  return chunks
    .map((chunk) => ({
      ...chunk,
      score: cosineSimilarity(chunk.embedding, queryVector)
    }))
    .filter((chunk) => chunk.score >= 0)
    .sort((a, b) =>
      b.score - a.score ||
      a.page - b.page ||
      a.chunkIndex - b.chunkIndex
    )
    .slice(0, topK)
}

// Patient isolation happens in the MongoDB query itself: only chunks whose
// patient matches the authorized appointment's patient (and whose document still
// exists) are ever loaded into Node for cosine ranking.
// Atlas Vector Search is a future upgrade if per-patient chunk scans grow too large.
export const retrieveTopLabChunks = async ({
  patientId,
  question,
  provider,
  deps = {}
} = {}) => {
  const chunkModel = deps.chunkModel || aiLabChunkModel
  const documentModel = deps.documentModel || aiLabDocumentModel
  const topK = deps.topK || MAX_LAB_TOP_K

  const activeDocs = await documentModel
    .find({ patient: patientId })
    .select('_id')
    .lean()
  const activeDocumentIds = activeDocs.map((doc) => doc._id)
  if (!activeDocumentIds.length) return { chunks: [], scannedCount: 0 }

  const storedChunks = await chunkModel
    .find({
      patient: patientId,
      documentId: { $in: activeDocumentIds }
    })
    .select('+embedding')
    .lean()

  if (!storedChunks.length) return { chunks: [], scannedCount: 0 }

  const [queryVector] = await provider.embedTexts([question], {
    taskType: 'RETRIEVAL_QUERY'
  })
  if (!queryVector) {
    throw new AppError(502, 'Embedding provider returned an invalid query vector')
  }

  const ranked = rankChunksByCosine(
    storedChunks.map((chunk) => ({
      id: chunk._id,
      chunkId: String(chunk._id),
      documentId: String(chunk.documentId),
      filename: chunk.filename,
      page: chunk.page,
      chunkIndex: chunk.chunkIndex,
      text: chunk.text,
      embedding: chunk.embedding
    })),
    queryVector,
    topK
  )

  // Never expose embeddings to the answer generator or caller.
  return {
    chunks: ranked.map(({ embedding: _embedding, ...chunk }) => chunk),
    scannedCount: storedChunks.length
  }
}
