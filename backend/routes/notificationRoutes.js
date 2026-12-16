import { Router } from 'express'
import {
  getUnreadCount,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead
} from '../controllers/notificationController.js'
import { protect } from '../middlewares/authMiddleware.js'

const notificationRouter = Router()

notificationRouter.use(protect)

notificationRouter.get('/', listNotifications)
notificationRouter.get('/unread-count', getUnreadCount)
notificationRouter.patch('/read-all', markAllNotificationsRead)
notificationRouter.patch('/:id/read', markNotificationRead)

export default notificationRouter
