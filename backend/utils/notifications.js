import notificationModel from '../models/notificationModel.js'
import userModel from '../models/userModel.js'

const normalizeRecipients = (recipient) => (
  Array.isArray(recipient) ? recipient.filter(Boolean) : [recipient].filter(Boolean)
)

export const createNotifications = async (recipient, payload) => {
  const recipients = normalizeRecipients(recipient)
  if (!recipients.length) return []

  return notificationModel.insertMany(recipients.map((id) => ({
    recipient: id,
    type: payload.type,
    title: payload.title,
    message: payload.message,
    data: payload.data || {},
    href: payload.href || ''
  })))
}

export const notifyRole = async (role, payload) => {
  const users = await userModel.find({ role, isActive: true }).select('_id').lean()
  return createNotifications(users.map((user) => user._id), payload)
}

// Notifications are helpful context, never a reason to fail a core booking or
// review operation. Keep the primary mutation successful if delivery fails.
export const safeCreateNotifications = async (recipient, payload) => {
  try {
    return await createNotifications(recipient, payload)
  } catch (error) {
    console.error(`Notification delivery failed (${payload.type}): ${error.message}`)
    return []
  }
}

export const safeNotifyRole = async (role, payload) => {
  try {
    return await notifyRole(role, payload)
  } catch (error) {
    console.error(`Role notification delivery failed (${payload.type}): ${error.message}`)
    return []
  }
}
