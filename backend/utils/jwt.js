import jwt from 'jsonwebtoken'
import { AppError } from './AppError.js'

export const getJwtSecret = () => {
  const secret = process.env.JWT_SECRET
  if (!secret) {
    throw new AppError(500, 'Authentication is not configured on the server')
  }
  return secret
}

export const signToken = (user) =>
  jwt.sign({ id: user._id, role: user.role }, getJwtSecret(), {
    expiresIn: process.env.JWT_EXPIRES_IN || '7d'
  })

export const verifyToken = (token) => {
  const secret = getJwtSecret()
  try {
    return jwt.verify(token, secret)
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      throw new AppError(401, 'Your session has expired. Please log in again.')
    }
    throw new AppError(401, 'Invalid authentication token')
  }
}
