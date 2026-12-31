import 'dotenv/config'
import bcrypt from 'bcrypt'
import mongoose from 'mongoose'
import validator from 'validator'
import connectDB from '../config/mongodb.js'
import userModel from '../models/userModel.js'
import { normalizeEmail } from '../utils/validation.js'

const email = normalizeEmail(process.env.ADMIN_EMAIL)
const password = process.env.ADMIN_PASSWORD || ''
const name = process.env.ADMIN_NAME || 'Platform Administrator'

let exitCode = 0

if (!validator.isEmail(email)) {
  console.error('Set ADMIN_EMAIL to a valid email address before seeding an administrator.')
  process.exit(1)
}

if (!validator.isStrongPassword(password, {
  minLength: 8,
  minLowercase: 1,
  minUppercase: 1,
  minNumbers: 1,
  minSymbols: 0
})) {
  console.error('ADMIN_PASSWORD must be at least 8 characters with uppercase, lowercase and a number.')
  process.exit(1)
}

try {
  await connectDB()

  const existing = await userModel.findOne({ email })
  if (existing && existing.role !== 'admin') {
    throw new Error('That email belongs to a non-admin account. Choose a different ADMIN_EMAIL.')
  }

  const hashedPassword = await bcrypt.hash(password, 12)

  if (existing) {
    existing.name = name
    existing.password = hashedPassword
    existing.isActive = true
    await existing.save()
    console.log(`Admin account updated: ${email}`)
  } else {
    await userModel.create({
      name,
      email,
      password: hashedPassword,
      role: 'admin',
      isActive: true
    })
    console.log(`Admin account created: ${email}`)
  }
} catch (error) {
  console.error(`Failed to seed admin: ${error.message}`)
  exitCode = 1
} finally {
  await mongoose.disconnect()
}

process.exit(exitCode)
