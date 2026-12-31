import validator from 'validator'
import appointmentModel from '../../models/appointmentModel.js'
import { AppError } from '../../utils/AppError.js'

const pad2 = (value) => String(value).padStart(2, '0')

const getZonedParts = (date, timeZone) => {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false
  })

  const parts = {}
  for (const part of formatter.formatToParts(date)) {
    if (part.type !== 'literal') parts[part.type] = Number(part.value)
  }

  // Some ICU builds emit hour 24 at midnight.
  if (parts.hour === 24) parts.hour = 0

  return {
    year: parts.year,
    month: parts.month,
    day: parts.day,
    hour: parts.hour,
    minute: parts.minute,
    second: parts.second
  }
}

const getTimeZoneOffsetMs = (date, timeZone) => {
  const p = getZonedParts(date, timeZone)
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second)
  const wholeSecondMs = Math.floor(date.getTime() / 1000) * 1000
  return asUtc - wholeSecondMs
}

export const parseDateString = (dateStr) => {
  const value = String(dateStr || '').trim()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !validator.isISO8601(value, { strict: true })) {
    throw new AppError(400, 'Date must be a valid YYYY-MM-DD value')
  }
  const [year, month, day] = value.split('-').map(Number)
  return { value, year, month, day }
}

export const zonedWallTimeToUtc = (dateStr, hour, minute, timeZone) => {
  const { year, month, day } = parseDateString(dateStr)
  const guessUtc = Date.UTC(year, month - 1, day, hour, minute, 0, 0)
  const offset1 = getTimeZoneOffsetMs(new Date(guessUtc), timeZone)
  const candidate = guessUtc - offset1
  const offset2 = getTimeZoneOffsetMs(new Date(candidate), timeZone)
  return new Date(guessUtc - offset2)
}

export const formatSlotLabels = (date, timeZone) => {
  const p = getZonedParts(date, timeZone)
  const period = p.hour >= 12 ? 'PM' : 'AM'
  const hour12 = p.hour % 12 || 12
  return {
    slotDate: `${p.year}-${pad2(p.month)}-${pad2(p.day)}`,
    slotTime: `${pad2(hour12)}:${pad2(p.minute)} ${period}`,
    slotStart: date.toISOString(),
    hour: p.hour,
    minute: p.minute
  }
}

const normalizeTimeLabel = (value) => {
  const raw = String(value || '').trim().toUpperCase()
  const match = raw.match(/^(0?[1-9]|1[0-2]):([0-5]\d)\s?(AM|PM)$/)
  if (!match) return null
  return `${pad2(Number(match[1]))}:${match[2]} ${match[3]}`
}

const calendarDayDiff = (fromDateStr, toDateStr) => {
  const from = parseDateString(fromDateStr)
  const to = parseDateString(toDateStr)
  const fromUtc = Date.UTC(from.year, from.month - 1, from.day)
  const toUtc = Date.UTC(to.year, to.month - 1, to.day)
  return Math.round((toUtc - fromUtc) / (24 * 60 * 60 * 1000))
}

export const computeAvailableSlots = ({ date, bookedSlotStarts = [], clinic, now = new Date() }) => {
  const { value: dateStr } = parseDateString(date)
  const todayStr = formatSlotLabels(now, clinic.timeZone).slotDate
  const diffDays = calendarDayDiff(todayStr, dateStr)

  if (diffDays < 0) {
    throw new AppError(400, 'Cannot search slots in the past')
  }
  if (diffDays >= clinic.maxBookingDays) {
    throw new AppError(
      400,
      `Slots can only be viewed up to ${clinic.maxBookingDays} days ahead`
    )
  }

  const bookedSet = new Set(
    bookedSlotStarts.map((item) => new Date(item).toISOString())
  )

  const openUtc = zonedWallTimeToUtc(dateStr, clinic.openHour, 0, clinic.timeZone)
  const closeUtc = zonedWallTimeToUtc(dateStr, clinic.closeHour, 0, clinic.timeZone)
  const stepMs = clinic.slotMinutes * 60 * 1000

  const availableSlots = []
  for (let ms = openUtc.getTime(); ms < closeUtc.getTime(); ms += stepMs) {
    const slotDateObj = new Date(ms)
    if (slotDateObj <= now) continue
    const iso = slotDateObj.toISOString()
    if (bookedSet.has(iso)) continue
    const labels = formatSlotLabels(slotDateObj, clinic.timeZone)
    availableSlots.push({
      slotDate: labels.slotDate,
      slotTime: labels.slotTime,
      slotStart: labels.slotStart
    })
  }

  return {
    date: dateStr,
    timeZone: clinic.timeZone,
    openHour: clinic.openHour,
    closeHour: clinic.closeHour,
    slotMinutes: clinic.slotMinutes,
    availableSlots
  }
}

export const validateAiBookingSlot = ({
  slotStart,
  slotDate,
  slotTime,
  clinic,
  now = new Date()
}) => {
  const rawStart = String(slotStart || '').trim()
  if (!rawStart || !validator.isISO8601(rawStart, { strict: true })) {
    throw new AppError(400, 'slotStart must be a valid ISO 8601 timestamp')
  }

  const start = new Date(rawStart)
  if (Number.isNaN(start.getTime())) {
    throw new AppError(400, 'slotStart must be a valid timestamp')
  }
  if (start.getUTCSeconds() !== 0 || start.getUTCMilliseconds() !== 0) {
    throw new AppError(400, 'Appointments must start on a whole minute')
  }
  if (start <= now) {
    throw new AppError(400, 'Appointment time must be in the future')
  }

  const canonical = formatSlotLabels(start, clinic.timeZone)
  const todayStr = formatSlotLabels(now, clinic.timeZone).slotDate
  const diffDays = calendarDayDiff(todayStr, canonical.slotDate)

  if (diffDays < 0 || diffDays >= clinic.maxBookingDays) {
    throw new AppError(
      400,
      `Appointments can only be booked up to ${clinic.maxBookingDays} days ahead`
    )
  }

  if (canonical.hour < clinic.openHour || canonical.hour >= clinic.closeHour) {
    throw new AppError(
      400,
      `Appointments must be between ${pad2(clinic.openHour)}:00 and ${pad2(clinic.closeHour)}:00 (${clinic.timeZone})`
    )
  }

  const minutesFromOpen = (canonical.hour - clinic.openHour) * 60 + canonical.minute
  if (minutesFromOpen % clinic.slotMinutes !== 0) {
    throw new AppError(
      400,
      `Appointments must align to ${clinic.slotMinutes}-minute slots`
    )
  }

  if (slotDate !== undefined && slotDate !== null && String(slotDate).trim() !== '') {
    const parsedDate = parseDateString(slotDate).value
    if (parsedDate !== canonical.slotDate) {
      throw new AppError(400, `slotDate does not match slotStart in ${clinic.timeZone}`)
    }
  }

  if (slotTime !== undefined && slotTime !== null && String(slotTime).trim() !== '') {
    const normalizedInput = normalizeTimeLabel(slotTime)
    if (!normalizedInput || normalizedInput !== canonical.slotTime) {
      throw new AppError(400, `slotTime does not match slotStart in ${clinic.timeZone}`)
    }
  }

  return {
    slotStart: canonical.slotStart,
    slotDate: canonical.slotDate,
    slotTime: canonical.slotTime
  }
}

export const assertNoPatientConflict = async ({ patientId, slotStart }) => {
  const existing = await appointmentModel.exists({
    patient: patientId,
    slotStart: new Date(slotStart),
    status: 'booked'
  })
  if (existing) {
    throw new AppError(409, 'You already have an active appointment at this time slot')
  }
}
