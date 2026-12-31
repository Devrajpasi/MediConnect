import mongoose from 'mongoose'

const { Schema } = mongoose

const notificationSchema = new Schema({
  recipient: {
    type: Schema.Types.ObjectId,
    ref: 'user',
    required: true,
    index: true
  },
  type: {
    type: String,
    required: true,
    enum: [
      'appointment_booked',
      'appointment_cancelled',
      'appointment_completed',
      'doctor_application',
      'doctor_approved',
      'doctor_rejected'
    ]
  },
  title: {
    type: String,
    required: true,
    trim: true,
    maxlength: 120
  },
  message: {
    type: String,
    required: true,
    trim: true,
    maxlength: 500
  },
  data: {
    type: Schema.Types.Mixed,
    default: {}
  },
  href: {
    type: String,
    default: ''
  },
  readAt: {
    type: Date,
    default: null
  }
}, { minimize: false, timestamps: true })

notificationSchema.index({ recipient: 1, createdAt: -1 })
notificationSchema.index({ recipient: 1, readAt: 1 })

const notificationModel = mongoose.models.notification || mongoose.model('notification', notificationSchema)

export default notificationModel
