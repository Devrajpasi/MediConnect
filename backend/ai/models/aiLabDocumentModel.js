import mongoose from 'mongoose'
import {
  MAX_LAB_FILENAME_LENGTH,
  MAX_LAB_PAGES
} from '../middlewares/labValidation.js'

const { Schema } = mongoose

const aiLabDocumentSchema = new Schema({
  patient: {
    type: Schema.Types.ObjectId,
    ref: 'user',
    required: true,
    index: true
  },
  filename: {
    type: String,
    required: true,
    trim: true,
    maxlength: MAX_LAB_FILENAME_LENGTH
  },
  pageCount: {
    type: Number,
    required: true,
    min: 1,
    max: MAX_LAB_PAGES
  },
  chunkCount: {
    type: Number,
    required: true,
    min: 1
  }
}, {
  collection: 'ai_lab_documents',
  timestamps: true,
  minimize: false
})

aiLabDocumentSchema.index({ patient: 1, createdAt: -1 })

const aiLabDocumentModel =
  mongoose.models.ai_lab_document ||
  mongoose.model('ai_lab_document', aiLabDocumentSchema)

export default aiLabDocumentModel
