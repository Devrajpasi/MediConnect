import mongoose from 'mongoose'
import notificationModel from '../models/notificationModel.js'
import { AppError, asyncHandler } from '../utils/AppError.js'

const parseLimit = (value) => {
  const limit = Number(value)
  return Number.isInteger(limit) && limit > 0 ? Math.min(limit, 100) : 50
}

const serializeNotification = (notification) => ({
  id: notification._id,
  type: notification.type,
  title: notification.title,
  message: notification.message,
  data: notification.data || {},
  href: notification.href || '',
  read: Boolean(notification.readAt),
  readAt: notification.readAt,
  createdAt: notification.createdAt
})

export const listNotifications = asyncHandler(async (req, res) => {
  const filter = { recipient: req.user._id }

  if (req.query.unread === 'true') filter.readAt = null
  if (req.query.unread === 'false') filter.readAt = { $ne: null }
  if (req.query.unread && !['true', 'false'].includes(req.query.unread)) {
    throw new AppError(400, 'unread must be true or false')
  }

  const notifications = await notificationModel
    .find(filter)
    .sort({ createdAt: -1 })
    .limit(parseLimit(req.query.limit))
    .lean()

  const unread = await notificationModel.countDocuments({ recipient: req.user._id, readAt: null })

  res.json({
    success: true,
    count: notifications.length,
    unread,
    notifications: notifications.map(serializeNotification)
  })
})

export const getUnreadCount = asyncHandler(async (req, res) => {
  const unread = await notificationModel.countDocuments({ recipient: req.user._id, readAt: null })
  res.json({ success: true, unread })
})

export const markNotificationRead = asyncHandler(async (req, res) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
    throw new AppError(400, 'Invalid notification identifier')
  }

  const notification = await notificationModel.findOneAndUpdate(
    { _id: req.params.id, recipient: req.user._id },
    { $set: { readAt: new Date() } },
    { returnDocument: 'after' }
  ).lean()

  if (!notification) throw new AppError(404, 'Notification not found')

  res.json({
    success: true,
    message: 'Notification marked as read',
    notification: serializeNotification(notification)
  })
})

export const markAllNotificationsRead = asyncHandler(async (req, res) => {
  const result = await notificationModel.updateMany(
    { recipient: req.user._id, readAt: null },
    { $set: { readAt: new Date() } }
  )

  res.json({
    success: true,
    message: 'All notifications marked as read',
    modified: result.modifiedCount
  })
})
