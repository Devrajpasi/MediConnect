import userModel from '../models/userModel.js'
import doctorModel from '../models/doctorModel.js'
import { AppError, asyncHandler } from '../utils/AppError.js'
import { verifyToken } from '../utils/jwt.js'

export const protect = asyncHandler(async (req, res, next) => {
  const header = req.headers.authorization || ''
  const [scheme, token] = header.split(' ')

  if (scheme !== 'Bearer' || !token) {
    throw new AppError(401, 'Please log in to access this resource')
  }

  const decoded = verifyToken(token)
  const user = await userModel.findById(decoded.id).select('-password')

  if (!user || !user.isActive) {
    throw new AppError(401, 'This account is no longer active')
  }

  req.user = user
  next()
})

export const allowRoles = (...roles) => (req, res, next) => {
  if (!req.user || !roles.includes(req.user.role)) {
    return next(new AppError(403, 'You do not have permission to perform this action'))
  }
  next()
}

export const requireApprovedDoctor = asyncHandler(async (req, res, next) => {
  if (req.user?.role !== 'doctor') {
    throw new AppError(403, 'Only doctors can perform this action')
  }

  const profile = await doctorModel.findOne({ user: req.user._id })
  if (!profile || profile.verification?.status !== 'approved') {
    throw new AppError(403, 'Your doctor profile has not been verified yet')
  }

  req.doctorProfile = profile
  next()
})
