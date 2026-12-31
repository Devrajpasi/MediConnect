import { after, before, beforeEach, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import doctorModel from '../models/doctorModel.js'
import userModel from '../models/userModel.js'
import { DEMO_DOCTORS, seedDemoDoctors } from '../scripts/seedDoctors.js'
import { clearCollections, setupTestDB, teardownTestDB } from './setup.js'

describe('Demo doctor seed', () => {
  const originalPassword = process.env.DEMO_DOCTOR_PASSWORD

  before(async () => {
    await setupTestDB()
  })

  after(async () => {
    if (originalPassword === undefined) delete process.env.DEMO_DOCTOR_PASSWORD
    else process.env.DEMO_DOCTOR_PASSWORD = originalPassword
    await teardownTestDB()
  })

  beforeEach(async () => {
    await clearCollections()
    process.env.DEMO_DOCTOR_PASSWORD = 'DemoDoctor123'
  })

  it('creates approved, available demo doctors linked to doctor accounts', async () => {
    const result = await seedDemoDoctors({ connect: false })

    assert.equal(result.createdUsers, DEMO_DOCTORS.length)
    assert.equal(result.createdDoctors, DEMO_DOCTORS.length)
    assert.equal(result.skipped, 0)

    const doctors = await doctorModel.find({
      'verification.status': 'approved',
      available: true
    })

    assert.equal(doctors.length, DEMO_DOCTORS.length)
    assert.ok(doctors.every((doctor) => doctor.user))
    assert.ok(doctors.every((doctor) => doctor.image.startsWith('/doctors/doc')))

    const users = await userModel.find({ role: 'doctor' }).select('+password')
    assert.equal(users.length, DEMO_DOCTORS.length)
    assert.ok(users.every((user) => user.password.startsWith('$2')))
  })

  it('does not duplicate doctors when run again', async () => {
    await seedDemoDoctors({ connect: false })
    const secondRun = await seedDemoDoctors({ connect: false })

    assert.equal(secondRun.createdUsers, 0)
    assert.equal(secondRun.createdDoctors, 0)
    assert.equal(secondRun.updated, 0)
    assert.equal(secondRun.skipped, DEMO_DOCTORS.length)
    assert.equal(await doctorModel.countDocuments(), DEMO_DOCTORS.length)
    assert.equal(await userModel.countDocuments(), DEMO_DOCTORS.length)
  })

  it('rejects a missing demo password before touching the database', async () => {
    delete process.env.DEMO_DOCTOR_PASSWORD

    await assert.rejects(
      () => seedDemoDoctors({ connect: false }),
      /DEMO_DOCTOR_PASSWORD/
    )
  })
})
