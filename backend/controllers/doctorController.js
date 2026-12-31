import mongoose from 'mongoose'
import doctorModel from '../models/doctorModel.js'
import userModel from '../models/userModel.js'
import { AppError, asyncHandler } from '../utils/AppError.js'
import { SPECIALITIES } from '../utils/validation.js'

const SAFE_FIELDS = '_id name image speciality degree experience about fee available address'

const escapeRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const buildFilter = async ({ speciality, search, available, exclude }) => {
  const filter = { 'verification.status': 'approved' }

  if (speciality) {
    if (!SPECIALITIES.includes(speciality)) {
      throw new AppError(400, 'Unsupported speciality')
    }
    filter.speciality = speciality
  }

  if (available === 'true') filter.available = true
  if (available === 'false') filter.available = false

  if (search) {
    const pattern = new RegExp(escapeRegex(search), 'i')
    filter.$or = [
      { name: pattern },
      { speciality: pattern },
      { degree: pattern },
      { about: pattern }
    ]
  }

  if (exclude && mongoose.Types.ObjectId.isValid(exclude)) {
    filter._id = { $ne: new mongoose.Types.ObjectId(exclude) }
  }

  const inactiveUsers = await userModel.find({ isActive: false, role: 'doctor' }).select('_id').lean()
  if (inactiveUsers.length) {
    filter.user = { $nin: inactiveUsers.map((user) => user._id) }
  }

  return filter
}

export const listDoctors = asyncHandler(async (req, res) => {
  const { speciality, search, available, exclude } = req.query
  const page = Math.max(Number(req.query.page) || 1, 1)
  const limit = Math.min(Math.max(Number(req.query.limit) || 20, 1), 50)

  const filter = await buildFilter({ speciality, search, available, exclude })
  const skip = (page - 1) * limit

  const [doctors, total] = await Promise.all([
    doctorModel
      .find(filter)
      .select(SAFE_FIELDS)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    doctorModel.countDocuments(filter)
  ])

  res.json({
    success: true,
    count: doctors.length,
    total,
    page,
    pages: Math.ceil(total / limit),
    doctors
  })
})

export const getDoctorById = asyncHandler(async (req, res) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
    throw new AppError(400, 'Invalid doctor identifier')
  }

  const doctor = await doctorModel
    .findOne({ _id: req.params.id, 'verification.status': 'approved' })
    .select(`${SAFE_FIELDS} user`)
    .lean()

  if (!doctor) {
    throw new AppError(404, 'Doctor not found')
  }

  if (doctor.user) {
    const active = await userModel.exists({ _id: doctor.user, isActive: true, role: 'doctor' })
    if (!active) throw new AppError(404, 'Doctor not found')
  }

  delete doctor.user
  res.json({ success: true, doctor })
})

export const getSpecialities = asyncHandler(async (req, res) => {
  res.json({ success: true, specialities: SPECIALITIES })
})
