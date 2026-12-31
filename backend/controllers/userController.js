import userModel from '../models/userModel.js'
import { AppError, asyncHandler } from '../utils/AppError.js'
import { publicUser } from '../utils/publicUser.js'
import { assertValid, validateProfileUpdate } from '../utils/validation.js'

export const updateProfile = asyncHandler(async (req, res) => {
  assertValid(validateProfileUpdate(req.body))

  const updates = {}
  if (req.body.name !== undefined) updates.name = String(req.body.name).trim()
  if (req.body.phone !== undefined) updates.phone = String(req.body.phone).trim()
  if (req.body.gender !== undefined) updates.gender = req.body.gender
  if (req.body.dob !== undefined) updates.dob = req.body.dob || 'Not Selected'
  if (req.body.address !== undefined) updates.address = req.body.address
  if (req.body.image !== undefined) updates.image = String(req.body.image).trim()

  // Email and role are deliberately not editable through this endpoint.
  const user = await userModel
    .findByIdAndUpdate(req.user._id, { $set: updates }, { returnDocument: 'after', runValidators: true })
    .select('-password')

  if (!user) throw new AppError(404, 'Account not found')

  res.json({ success: true, message: 'Profile updated successfully', user: publicUser(user) })
})

export const getProfile = asyncHandler(async (req, res) => {
  res.json({ success: true, user: publicUser(req.user) })
})
