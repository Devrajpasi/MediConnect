import { AppError } from '../utils/AppError.js'

export const notFound = (req, res, next) => {
  next(new AppError(404, `Route ${req.method} ${req.originalUrl} was not found`))
}

export const errorHandler = (error, req, res, _next) => {
  let statusCode = error.statusCode || 500
  let message = error.isOperational ? error.message : 'Something went wrong on our side'
  let details = error.details

  if (error.name === 'ValidationError') {
    statusCode = 400
    message = 'Invalid input'
    details = Object.values(error.errors).map((item) => ({ field: item.path, message: item.message }))
  } else if (error.code === 11000) {
    statusCode = 409
    const fields = Object.keys(error.keyPattern || {})
    const field = fields[0]
    message = field === 'email'
      ? 'An account with that email already exists'
      : field
        ? `${field} is already in use`
        : 'Duplicate value already exists'
    details = fields.map((key) => ({ field: key, message: 'Already in use' }))
  } else if (error.name === 'JsonWebTokenError' || error.name === 'TokenExpiredError') {
    statusCode = 401
    message = 'Invalid or expired authentication token'
  } else if (error.name === 'MulterError') {
    statusCode = 400
    message = error.message
  }

  if (statusCode >= 500 && !error.isOperational) console.error(error)

  res.status(statusCode).json({
    success: false,
    message,
    ...(details ? { details } : {}),
    ...(process.env.NODE_ENV === 'development' && statusCode >= 500 ? { stack: error.stack } : {})
  })
}
