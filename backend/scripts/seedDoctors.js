import 'dotenv/config'
import path from 'path'
import { fileURLToPath } from 'url'
import bcrypt from 'bcrypt'
import mongoose from 'mongoose'
import validator from 'validator'
import connectDB from '../config/mongodb.js'
import userModel from '../models/userModel.js'
import doctorModel from '../models/doctorModel.js'
import { normalizeEmail } from '../utils/validation.js'

export const DEMO_DOCTORS = [
  {
    name: 'Dr. Richard James',
    email: 'demo.general.physician@example.com',
    speciality: 'General physician',
    degree: 'MBBS',
    experience: '8 Years',
    about: 'General physician focused on preventive care, early diagnosis and long-term patient wellbeing.',
    fee: 50,
    address: { line1: '12 Medical Street', line2: 'Suite 4', city: 'New York', state: 'NY', pincode: '10001' },
    image: '/doctors/doc1.png'
  },
  {
    name: 'Dr. Sophia Patel',
    email: 'demo.gynecologist@example.com',
    speciality: 'Gynecologist',
    degree: 'MBBS, MS',
    experience: '11 Years',
    about: 'Gynecologist providing women’s health consultations with a calm, patient-led approach.',
    fee: 60,
    address: { line1: '28 Park Avenue', line2: 'Floor 3', city: 'New York', state: 'NY', pincode: '10016' },
    image: '/doctors/doc5.png'
  },
  {
    name: 'Dr. Ada Specialist',
    email: 'demo.dermatologist@example.com',
    speciality: 'Dermatologist',
    degree: 'MBBS, MD',
    experience: '6 Years',
    about: 'Board-certified dermatologist treating skin, hair and nail conditions with evidence-based care.',
    fee: 75,
    address: { line1: '45 Skin Clinic Road', line2: '', city: 'Boston', state: 'MA', pincode: '02115' },
    image: '/doctors/doc4.png'
  },
  {
    name: 'Dr. Zoe Kelly',
    email: 'demo.pediatricians@example.com',
    speciality: 'Pediatricians',
    degree: 'MBBS, DCH',
    experience: '9 Years',
    about: 'Pediatrician dedicated to child health, development and supportive family guidance.',
    fee: 40,
    address: { line1: '8 Children’s Lane', line2: '', city: 'Chicago', state: 'IL', pincode: '60614' },
    image: '/doctors/doc3.png'
  },
  {
    name: 'Dr. Evelyn Reed',
    email: 'demo.neurologist@example.com',
    speciality: 'Neurologist',
    degree: 'MBBS, DM Neurology',
    experience: '14 Years',
    about: 'Neurologist specialising in headache, epilepsy and movement disorder consultations.',
    fee: 90,
    address: { line1: '100 Neuro Center', line2: 'Building B', city: 'San Francisco', state: 'CA', pincode: '94103' },
    image: '/doctors/doc6.png'
  },
  {
    name: 'Dr. Jeffrey King',
    email: 'demo.gastroenterologist@example.com',
    speciality: 'Gastroenterologist',
    degree: 'MBBS, DM Gastroenterology',
    experience: '12 Years',
    about: 'Gastroenterologist offering digestive health assessments and personalised treatment plans.',
    fee: 65,
    address: { line1: '77 Digestive Health Way', line2: '', city: 'Seattle', state: 'WA', pincode: '98101' },
    image: '/doctors/doc2.png'
  }
]

const isPlaceholderImage = (image = '') => !image || image.startsWith('data:image/svg+xml')
const isStrongDemoPassword = (password) => validator.isStrongPassword(password, {
  minLength: 8,
  minLowercase: 1,
  minUppercase: 1,
  minNumbers: 1,
  minSymbols: 0
})

export const seedDemoDoctors = async ({ connect = true } = {}) => {
  const password = process.env.DEMO_DOCTOR_PASSWORD || ''

  if (!isStrongDemoPassword(password)) {
    throw new Error('DEMO_DOCTOR_PASSWORD must be at least 8 characters with uppercase, lowercase and a number.')
  }

  if (connect) await connectDB()

  const hashedPassword = await bcrypt.hash(password, 12)
  const result = { createdUsers: 0, createdDoctors: 0, updated: 0, skipped: 0 }

  for (const demo of DEMO_DOCTORS) {
    const email = normalizeEmail(demo.email)
    const existingDoctor = await doctorModel.findOne({ email })

    if (existingDoctor) {
      let updated = false

      if (isPlaceholderImage(existingDoctor.image)) {
        existingDoctor.image = demo.image
        updated = true
      }

      if (existingDoctor.user) {
        const existingUser = await userModel.findById(existingDoctor.user)
        if (existingUser && isPlaceholderImage(existingUser.image)) {
          existingUser.image = demo.image
          await existingUser.save()
          updated = true
        }
      }

      if (updated) {
        await existingDoctor.save()
        result.updated += 1
        console.log(`Demo doctor updated: ${email}`)
      } else {
        result.skipped += 1
        console.log(`Demo doctor already present: ${email}`)
      }
      continue
    }

    let user = await userModel.findOne({ email })

    if (user && user.role !== 'doctor') {
      result.skipped += 1
      console.warn(`Skipped ${email}: that email belongs to a ${user.role} account.`)
      continue
    }

    if (!user) {
      user = await userModel.create({
        name: demo.name,
        email,
        password: hashedPassword,
        role: 'doctor',
        isActive: true,
        image: demo.image
      })
      result.createdUsers += 1
    }

    await doctorModel.create({
      user: user._id,
      name: demo.name,
      email,
      image: demo.image,
      speciality: demo.speciality,
      degree: demo.degree,
      experience: demo.experience,
      about: demo.about,
      fee: demo.fee,
      address: demo.address,
      available: true,
      verification: {
        status: 'approved',
        reviewedAt: new Date(),
        notes: 'Seeded demo profile for local development.'
      }
    })

    result.createdDoctors += 1
    console.log(`Demo doctor created: ${email}`)
  }

  return result
}

const isMainModule = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])

if (isMainModule) {
  let exitCode = 0

  try {
    const result = await seedDemoDoctors()
    console.log(`Demo doctors complete: ${result.createdDoctors} created, ${result.updated} updated, ${result.skipped} already present.`)
  } catch (error) {
    console.error(`Failed to seed demo doctors: ${error.message}`)
    exitCode = 1
  } finally {
    await mongoose.disconnect()
  }

  process.exit(exitCode)
}
