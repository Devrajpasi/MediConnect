import mongoose from 'mongoose'
import { AppError } from '../../utils/AppError.js'
import { SPECIALITIES } from '../../utils/validation.js'
import { getAiConfig } from '../config.js'
import {
  assertNoPatientConflict,
  computeAvailableSlots,
  validateAiBookingSlot
} from '../services/slotValidator.js'
import { createPendingAction } from '../services/confirmationService.js'

const MAX_NOTES_LENGTH = 500
const DEFAULT_DOCTOR_LIMIT = 10

const assertObjectId = (value, label) => {
  const id = String(value || '').trim()
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new AppError(400, `Invalid ${label}`)
  }
  return id
}

const sanitizeDoctorSummary = (doctor) => ({
  id: String(doctor._id || doctor.id),
  name: doctor.name,
  speciality: doctor.speciality,
  degree: doctor.degree,
  experience: doctor.experience,
  fee: doctor.fee,
  available: doctor.available,
  about: doctor.about,
  city: doctor.address?.city || '',
  line1: doctor.address?.line1 || ''
})

export const buildPatientTools = ({ apiClient, getConfig = getAiConfig }) => [
  {
    name: 'list_specialities',
    description: 'List the exact medical specialities supported by MediConnect.',
    mode: 'read',
    parameters: {
      type: 'object',
      properties: {}
    },
    execute: async () => {
      const data = await apiClient.request('/api/doctors/specialities')
      return { specialities: data.specialities || SPECIALITIES }
    }
  },
  {
    name: 'search_doctors',
    description:
      'Search approved, currently available doctors. Always use exact speciality enum values (note: Pediatricians is plural).',
    mode: 'read',
    parameters: {
      type: 'object',
      properties: {
        speciality: {
          type: 'string',
          enum: SPECIALITIES,
          description: 'Optional exact speciality filter.'
        },
        search: {
          type: 'string',
          description: 'Optional name, degree, or bio keyword.'
        },
        page: {
          type: 'integer',
          description: 'Optional page number starting at 1.'
        },
        limit: {
          type: 'integer',
          description: 'Optional page size (1-10).'
        }
      }
    },
    execute: async (args) => {
      if (args.speciality && !SPECIALITIES.includes(args.speciality)) {
        throw new AppError(400, `Unsupported speciality. Choose one of: ${SPECIALITIES.join(', ')}`)
      }
      const page = Math.max(Number.isInteger(args.page) ? args.page : 1, 1)
      const limit = Math.min(Math.max(Number.isInteger(args.limit) ? args.limit : DEFAULT_DOCTOR_LIMIT, 1), 10)

      // Always force available=true because the underlying endpoint makes it optional.
      const data = await apiClient.request('/api/doctors', {
        query: {
          available: 'true',
          speciality: args.speciality || undefined,
          search: args.search ? String(args.search).trim().slice(0, 100) : undefined,
          page,
          limit
        }
      })

      return {
        total: data.total ?? 0,
        page: data.page ?? page,
        pages: data.pages ?? 0,
        doctors: (data.doctors || []).map(sanitizeDoctorSummary)
      }
    }
  },
  {
    name: 'get_doctor_details',
    description: 'Fetch public profile details for a single approved doctor by doctorId.',
    mode: 'read',
    parameters: {
      type: 'object',
      properties: {
        doctorId: {
          type: 'string',
          description: '24-character hex MongoDB ObjectId of the doctor.'
        }
      },
      required: ['doctorId']
    },
    execute: async (args) => {
      const doctorId = assertObjectId(args.doctorId, 'doctorId')
      const data = await apiClient.request(`/api/doctors/${encodeURIComponent(doctorId)}`)
      return { doctor: sanitizeDoctorSummary(data.doctor) }
    }
  },
  {
    name: 'get_available_slots',
    description:
      'Get open 30-minute appointment slots for an available doctor on a specific date (YYYY-MM-DD in clinic timezone).',
    mode: 'read',
    parameters: {
      type: 'object',
      properties: {
        doctorId: {
          type: 'string',
          description: '24-character hex MongoDB ObjectId of the doctor.'
        },
        date: {
          type: 'string',
          description: 'Date in YYYY-MM-DD format in the clinic timezone.'
        }
      },
      required: ['doctorId', 'date']
    },
    execute: async (args) => {
      const doctorId = assertObjectId(args.doctorId, 'doctorId')
      const config = getConfig()

      const doctorData = await apiClient.request(`/api/doctors/${encodeURIComponent(doctorId)}`)
      const doctor = doctorData.doctor
      if (!doctor || !doctor.available) {
        throw new AppError(400, 'This doctor is not currently accepting appointments')
      }

      const slotsData = await apiClient.request('/api/appointments/slots', {
        query: { doctorId }
      })

      const computed = computeAvailableSlots({
        date: args.date,
        bookedSlotStarts: slotsData.slots || [],
        clinic: config.clinic
      })

      return {
        doctorId,
        doctorName: doctor.name,
        speciality: doctor.speciality,
        fee: doctor.fee,
        ...computed
      }
    }
  },
  {
    name: 'get_my_appointments',
    description: 'List appointments belonging to the currently logged-in patient.',
    mode: 'read',
    parameters: {
      type: 'object',
      properties: {
        status: {
          type: 'string',
          enum: ['booked', 'cancelled', 'completed'],
          description: 'Optional appointment status filter.'
        }
      }
    },
    execute: async (args, session) => {
      if (args.status && !['booked', 'cancelled', 'completed'].includes(args.status)) {
        throw new AppError(400, 'Unsupported appointment status')
      }
      const data = await apiClient.request('/api/appointments/me', {
        query: { status: args.status || undefined },
        token: session.token
      })

      return {
        count: data.count ?? 0,
        appointments: (data.appointments || []).map((appt) => ({
          id: String(appt.id),
          doctorId: String(appt.doctorId),
          doctorName: appt.doctorName,
          speciality: appt.speciality,
          slotDate: appt.slotDate,
          slotTime: appt.slotTime,
          slotStart: appt.slotStart,
          fee: appt.fee,
          status: appt.status,
          hasNotes: Boolean(appt.notes)
        }))
      }
    }
  },
  {
    name: 'request_book_appointment',
    description:
      'Validate and prepare an appointment booking for explicit patient confirmation. Does NOT book immediately.',
    mode: 'write_confirm',
    parameters: {
      type: 'object',
      properties: {
        doctorId: {
          type: 'string',
          description: '24-character hex MongoDB ObjectId of the doctor.'
        },
        slotStart: {
          type: 'string',
          description: 'Canonical UTC ISO 8601 timestamp returned by get_available_slots.'
        },
        slotDate: {
          type: 'string',
          description: 'Date in YYYY-MM-DD format matching slotStart in clinic timezone.'
        },
        slotTime: {
          type: 'string',
          description: '12-hour time label matching slotStart, e.g. 10:30 AM.'
        },
        notes: {
          type: 'string',
          description: 'Optional reason for visit or short note (max 500 characters).'
        }
      },
      required: ['doctorId', 'slotStart', 'slotDate', 'slotTime']
    },
    execute: async (args, session) => {
      const config = getConfig()
      const doctorId = assertObjectId(args.doctorId, 'doctorId')
      const notes = String(args.notes || '').trim()

      if (notes.length > MAX_NOTES_LENGTH) {
        throw new AppError(400, `Notes must be under ${MAX_NOTES_LENGTH} characters`)
      }

      const doctorData = await apiClient.request(`/api/doctors/${encodeURIComponent(doctorId)}`)
      const doctor = doctorData.doctor
      if (!doctor || !doctor.available) {
        throw new AppError(400, 'This doctor is not currently accepting appointments')
      }

      const validatedSlot = validateAiBookingSlot({
        slotStart: args.slotStart,
        slotDate: args.slotDate,
        slotTime: args.slotTime,
        clinic: config.clinic
      })

      const slotsData = await apiClient.request('/api/appointments/slots', {
        query: { doctorId }
      })
      const bookedSet = new Set((slotsData.slots || []).map((item) => new Date(item).toISOString()))
      if (bookedSet.has(validatedSlot.slotStart)) {
        throw new AppError(409, 'This time slot has already been booked')
      }

      // Session userId is ALWAYS used here; never from LLM arguments.
      await assertNoPatientConflict({
        patientId: session.userId,
        slotStart: validatedSlot.slotStart
      })

      const payload = {
        doctorId,
        slotStart: validatedSlot.slotStart,
        slotDate: validatedSlot.slotDate,
        slotTime: validatedSlot.slotTime,
        notes
      }

      const summary = {
        doctorId,
        doctorName: doctor.name,
        speciality: doctor.speciality,
        degree: doctor.degree,
        fee: doctor.fee,
        slotDate: validatedSlot.slotDate,
        slotTime: validatedSlot.slotTime,
        slotStart: validatedSlot.slotStart,
        timeZone: config.clinic.timeZone,
        notes
      }

      const confirmation = await createPendingAction({
        userId: session.userId,
        requestId: session.requestId,
        action: 'book_appointment',
        payload,
        summary,
        ttlMs: config.confirmationTtlMs
      })

      return {
        confirmationRequired: true,
        confirmation
      }
    }
  },
  {
    name: 'request_cancel_appointment',
    description:
      'Validate and prepare an appointment cancellation for explicit patient confirmation. Does NOT cancel immediately.',
    mode: 'write_confirm',
    parameters: {
      type: 'object',
      properties: {
        appointmentId: {
          type: 'string',
          description: '24-character hex MongoDB ObjectId of the appointment to cancel.'
        }
      },
      required: ['appointmentId']
    },
    execute: async (args, session) => {
      const config = getConfig()
      const appointmentId = assertObjectId(args.appointmentId, 'appointmentId')

      const data = await apiClient.request('/api/appointments/me', {
        query: { status: 'booked' },
        token: session.token
      })

      const target = (data.appointments || []).find((item) => String(item.id) === appointmentId)
      if (!target) {
        throw new AppError(404, 'Active appointment not found for your account')
      }
      if (new Date(target.slotStart) <= new Date()) {
        throw new AppError(400, 'Past appointments cannot be cancelled')
      }

      const payload = { appointmentId }
      const summary = {
        appointmentId,
        doctorName: target.doctorName,
        speciality: target.speciality,
        slotDate: target.slotDate,
        slotTime: target.slotTime,
        slotStart: target.slotStart,
        timeZone: config.clinic.timeZone,
        fee: target.fee
      }

      const confirmation = await createPendingAction({
        userId: session.userId,
        requestId: session.requestId,
        action: 'cancel_appointment',
        payload,
        summary,
        ttlMs: config.confirmationTtlMs
      })

      return {
        confirmationRequired: true,
        confirmation
      }
    }
  }
]
