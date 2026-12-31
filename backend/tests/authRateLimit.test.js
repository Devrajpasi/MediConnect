import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import express from 'express'
import request from 'supertest'

import { createRateLimiter } from '../middlewares/rateLimiter.js'
import { errorHandler } from '../middlewares/errorMiddleware.js'

const buildApp = (limiter) => {
  const app = express()
  app.use(express.json())
  app.post('/limited', limiter, (req, res) => res.json({ success: true }))
  app.use(errorHandler)
  return app
}

const makeLimiter = (overrides = {}) => createRateLimiter({
  windowMs: 1000,
  maxRequests: 3,
  nowFn: () => currentTime,
  ...overrides
})

let currentTime = 1_000_000

describe('createRateLimiter', () => {
  it('allows requests up to the limit then returns 429 with Retry-After', async () => {
    const app = buildApp(makeLimiter())

    for (let i = 0; i < 3; i += 1) {
      const ok = await request(app).post('/limited')
      assert.equal(ok.status, 200)
    }

    const blocked = await request(app).post('/limited')
    assert.equal(blocked.status, 429)
    assert.equal(blocked.body.success, false)
    assert.ok(blocked.headers['retry-after'])
    assert.match(blocked.body.message, /too many/i)
  })

  it('resets the window after it elapses', async () => {
    const app = buildApp(makeLimiter())

    for (let i = 0; i < 3; i += 1) await request(app).post('/limited')
    assert.equal((await request(app).post('/limited')).status, 429)

    currentTime += 1001
    const afterWindow = await request(app).post('/limited')
    assert.equal(afterWindow.status, 200)
  })

  it('tracks identities independently via keyFn', async () => {
    const app = buildApp(makeLimiter({
      keyFn: (req) => `ip:${req.headers['x-test-ip'] || 'a'}`
    }))

    for (let i = 0; i < 3; i += 1) {
      await request(app).post('/limited').set('x-test-ip', 'one')
    }
    assert.equal((await request(app).post('/limited').set('x-test-ip', 'one')).status, 429)

    const other = await request(app).post('/limited').set('x-test-ip', 'two')
    assert.equal(other.status, 200)
  })

  it('supports env-driven limits resolved per request', async () => {
    const original = process.env.AUTH_LOGIN_RATE_LIMIT_MAX_REQUESTS
    process.env.AUTH_LOGIN_RATE_LIMIT_MAX_REQUESTS = '2'
    try {
      const { loginRateLimiter } = await import('../middlewares/rateLimiter.js')
      const app = buildApp(loginRateLimiter)

      await request(app).post('/limited')
      await request(app).post('/limited').send({ email: 'a@example.com' })
      await request(app).post('/limited').send({ email: 'a@example.com' })
      const third = await request(app).post('/limited').send({ email: 'a@example.com' })
      assert.equal(third.status, 429)

      // A different account from the same IP is not blocked by the first.
      const otherAccount = await request(app).post('/limited').send({ email: 'b@example.com' })
      assert.equal(otherAccount.status, 200)
    } finally {
      if (original === undefined) delete process.env.AUTH_LOGIN_RATE_LIMIT_MAX_REQUESTS
      else process.env.AUTH_LOGIN_RATE_LIMIT_MAX_REQUESTS = original
    }
  })
})
