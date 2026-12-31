import mongoose from 'mongoose'
import {
  MAX_LAB_FILENAME_LENGTH,
  MAX_LAB_PAGES
} from '../middlewares/labValidation.js'

const { Schema } = mongoose

const aiLabChunkSchema = new Schema({
  patient: {
    type: Schema.Types.ObjectId,
    ref: 'user',
    required: true,
    index: true
  },
  documentId: {
    type: Schema.Types.ObjectId,
    ref: 'ai_lab_document',
    required: true,
    index: true
  },
  filename: {
    type: String,
    required: true,
    trim: true,
    maxlength: MAX_LAB_FILENAME_LENGTH
  },
  page: {
    type: Number,
    required: true,
    min: 1,
    max: MAX_LAB_PAGES
  },
  chunkIndex: {
    type: Number,
    required: true,
    min: 0
  },
  text: {
    type: String,
    required: true
  },
  // select:false so ordinary listings never load embedding vectors.
  // Retrieval explicitly opts in with .select('+embedding') after patient filtering.
  embedding: {
    type: [Number],
    required: true,
    select: false
  }
}, {
  collection: 'ai_lab_chunks',
  timestamps: { createdAt: true, updatedAt: false },
  minimize: false
})

aiLabChunkSchema.index({ patient: 1, documentId: 1, chunkIndex: 1 }, { unique: true })
aiLabChunkSchema.index({ patient: 1, createdAt: -1 })

const aiLabChunkModel =
  mongoose.models.ai_lab_chunk ||
  mongoose.model('ai_lab_chunk', aiLabChunkSchema)

export default aiLabChunkModel
