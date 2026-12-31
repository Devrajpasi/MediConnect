import { after, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { AppError } from '../utils/AppError.js'
import { getJwtSecret, signToken, verifyToken } from '../utils/jwt.js'

const captureError = (fn) => {
  try {
    fn()
  } catch (error) {
    return error
  }
  assert.fail('Expected function to throw')
}

describe('JWT configuration', () => {
  const originalSecret = process.env.JWT_SECRET
  const originalExpiry = process.env.JWT_EXPIRES_IN

  after(() => {
    if (originalSecret === undefined) delete process.env.JWT_SECRET
    else process.env.JWT_SECRET = originalSecret
    if (originalExpiry === undefined) delete process.env.JWT_EXPIRES_IN
    else process.env.JWT_EXPIRES_IN = originalExpiry
  })

  const withoutSecret = (fn) => {
    const previous = process.env.JWT_SECRET
    delete process.env.JWT_SECRET
    try {
      return fn()
    } finally {
      if (previous === undefined) delete process.env.JWT_SECRET
      else process.env.JWT_SECRET = previous
    }
  }

  const assertConfigError = (error) => {
    assert.ok(error instanceof AppError)
    assert.equal(error.statusCode, 500)
    assert.equal(error.message, 'Authentication is not configured on the server')
  }

  it('throws a 500 config error when JWT_SECRET is missing', () => {
    assertConfigError(withoutSecret(() => captureError(() => getJwtSecret())))
  })

  it('surfaces the config error when signing a token', () => {
    assertConfigError(withoutSecret(() =>
      captureError(() => signToken({ _id: '507f1f77bcf86cd799439011', role: 'patient' }))))
  })

  it('surfaces the config error when verifying a token instead of masking it', () => {
    assertConfigError(withoutSecret(() => captureError(() => verifyToken('not-a-token'))))
  })

  it('still reports expired tokens as 401 when a secret is configured', () => {
    process.env.JWT_SECRET = 'test-secret'
    process.env.JWT_EXPIRES_IN = '-1s'
    const token = signToken({ _id: '507f1f77bcf86cd799439011', role: 'patient' })
    const error = captureError(() => verifyToken(token))

    assert.ok(error instanceof AppError)
    assert.equal(error.statusCode, 401)
    assert.equal(error.message, 'Your session has expired. Please log in again.')
  })
})
