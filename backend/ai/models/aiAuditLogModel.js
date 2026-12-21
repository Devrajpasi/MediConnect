import mongoose from 'mongoose'

const { Schema } = mongoose

const aiAuditLogSchema = new Schema({
  requestId: {
    type: String,
    required: true,
    trim: true,
    maxlength: 100,
    index: true
  },
  user: {
    type: Schema.Types.ObjectId,
    ref: 'user',
    required: true,
    index: true
  },
  role: {
    type: String,
    enum: ['patient', 'doctor', 'admin'],
    required: true
  },
  toolName: {
    type: String,
    required: true,
    trim: true,
    maxlength: 100
  },
  phase: {
    type: String,
    enum: ['tool_call', 'confirmation_requested', 'confirmed', 'rejected'],
    required: true
  },
  status: {
    type: String,
    enum: ['ok', 'validation_error', 'blocked', 'error'],
    required: true
  },
  step: {
    type: Number,
    min: 0,
    max: 6,
    default: 0
  },
  sanitizedArgs: {
    type: Schema.Types.Mixed,
    default: {}
  },
  resultSummary: {
    type: Schema.Types.Mixed,
    default: {}
  },
  errorMessage: {
    type: String,
    default: '',
    maxlength: 500
  },
  durationMs: {
    type: Number,
    min: 0,
    default: 0
  }
}, {
  collection: 'ai_audit_logs',
  timestamps: true,
  minimize: false
})

aiAuditLogSchema.index({ user: 1, createdAt: -1 })
aiAuditLogSchema.index({ requestId: 1, step: 1 })
aiAuditLogSchema.index({ toolName: 1, createdAt: -1 })

const aiAuditLogModel =
  mongoose.models.ai_audit_log || mongoose.model('ai_audit_log', aiAuditLogSchema)

export default aiAuditLogModel
