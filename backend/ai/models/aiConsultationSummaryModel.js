import mongoose from 'mongoose'
import {
  MAX_FOLLOW_UP_ITEMS,
  MAX_FOLLOW_UP_LENGTH,
  MAX_MEDICATION_ITEMS,
  MAX_MEDICATION_LENGTH,
  MAX_PATIENT_SUMMARY_LENGTH,
  MAX_SOAP_FIELD_LENGTH
} from '../middlewares/aiValidation.js'

const { Schema } = mongoose

const soapNoteSchema = new Schema({
  subjective: { type: String, default: '', maxlength: MAX_SOAP_FIELD_LENGTH },
  objective: { type: String, default: '', maxlength: MAX_SOAP_FIELD_LENGTH },
  assessment: { type: String, default: '', maxlength: MAX_SOAP_FIELD_LENGTH },
  plan: { type: String, default: '', maxlength: MAX_SOAP_FIELD_LENGTH }
}, { _id: false })

const aiConsultationSummarySchema = new Schema({
  appointment: {
    type: Schema.Types.ObjectId,
    ref: 'appointment',
    required: true
  },
  doctor: {
    type: Schema.Types.ObjectId,
    ref: 'doctor',
    required: true,
    index: true
  },
  patient: {
    type: Schema.Types.ObjectId,
    ref: 'user',
    required: true,
    index: true
  },
  status: {
    type: String,
    enum: ['draft', 'approved', 'discarded'],
    default: 'draft',
    index: true
  },
  soapNote: {
    type: soapNoteSchema,
    default: () => ({})
  },
  patientSummary: {
    type: String,
    default: '',
    maxlength: MAX_PATIENT_SUMMARY_LENGTH
  },
  followUpInstructions: {
    type: [String],
    default: []
  },
  medicationsMentioned: {
    type: [String],
    default: []
  },
  aiGenerated: {
    type: Boolean,
    default: true
  },
  doctorEdited: {
    type: Boolean,
    default: false
  },
  approvedAt: {
    type: Date,
    default: null
  }
}, {
  collection: 'ai_consultation_summaries',
  timestamps: true,
  minimize: false
})

aiConsultationSummarySchema.path('followUpInstructions').validate(
  (items) => Array.isArray(items) &&
    items.length <= MAX_FOLLOW_UP_ITEMS &&
    items.every((item) => typeof item === 'string' && item.length <= MAX_FOLLOW_UP_LENGTH),
  'Invalid followUpInstructions'
)

aiConsultationSummarySchema.path('medicationsMentioned').validate(
  (items) => Array.isArray(items) &&
    items.length <= MAX_MEDICATION_ITEMS &&
    items.every((item) => typeof item === 'string' && item.length <= MAX_MEDICATION_LENGTH),
  'Invalid medicationsMentioned'
)

// At most one draft or approved summary per appointment; discarded rows are historical.
aiConsultationSummarySchema.index(
  { appointment: 1 },
  { unique: true, partialFilterExpression: { status: { $in: ['draft', 'approved'] } } }
)

const aiConsultationSummaryModel =
  mongoose.models.ai_consultation_summary ||
  mongoose.model('ai_consultation_summary', aiConsultationSummarySchema)

export default aiConsultationSummaryModel
