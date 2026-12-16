import mongoose from 'mongoose'

const { Schema } = mongoose

const appointmentSchema = new Schema({
  patient: {
    type: Schema.Types.ObjectId,
    ref: 'user',
    required: true,
    index: true
  },
  doctor: {
    type: Schema.Types.ObjectId,
    ref: 'doctor',
    required: true,
    index: true
  },
  slotDate: {
    type: String,
    required: true
  },
  slotTime: {
    type: String,
    required: true,
    trim: true
  },
  // Canonical instant used for conflict checks; slotTime is only a display label.
  slotStart: {
    type: Date,
    required: true
  },
  fee: {
    type: Number,
    required: true,
    min: 0
  },
  status: {
    type: String,
    enum: ['booked', 'cancelled', 'completed'],
    default: 'booked'
  },
  notes: {
    type: String,
    default: '',
    maxlength: 500
  },
  cancelledAt: {
    type: Date
  }
}, { minimize: false, timestamps: true })

// One active booking per doctor and time. Cancelled/completed slots are reusable.
appointmentSchema.index(
  { doctor: 1, slotStart: 1 },
  { unique: true, partialFilterExpression: { status: 'booked' } }
)

appointmentSchema.index({ patient: 1, slotStart: 1 })

const appointmentModel = mongoose.models.appointment || mongoose.model('appointment', appointmentSchema)

export default appointmentModel
