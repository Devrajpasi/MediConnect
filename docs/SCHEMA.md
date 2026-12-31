# Database schema

MongoDB collections used by the API. All documents include Mongoose `createdAt` and `updatedAt` unless noted.

## `users`

Authentication and identity for every role.

| Field | Type | Notes |
|---|---|---|
| `name` | String | Required |
| `email` | String | Required, unique, lowercased, trimmed, indexed |
| `password` | String | Required, bcrypt hash, `select: false` |
| `role` | String | `patient` / `doctor` / `admin`, default `patient`, indexed |
| `isActive` | Boolean | Default `true`; inactive users cannot log in or use protected routes |
| `image` | String | HTTPS avatar URL from `/api/upload/image`; empty string uses the frontend fallback |
| `address` | Object | `line1`, `line2`, `city`, `state`, `pincode` strings |
| `gender` | String | `Not Selected` / `Male` / `Female` / `Other` |
| `dob` | String | Display string |
| `phone` | String | Default `000000000` |

## `doctors`

Practice profile linked one-to-one to a `users` document.

| Field | Type | Notes |
|---|---|---|
| `user` | ObjectId → `users` | Unique, sparse index |
| `name` | String | Required, trimmed |
| `email` | String | Required, unique, lowercased, trimmed |
| `password` | String | Legacy field from the retired add-doctor flow; `select: false` |
| `image` | String | HTTPS profile photo URL; empty string by default |
| `speciality` | String | One of the six supported specialities |
| `degree` | String | Required, trimmed |
| `experience` | String | Required, trimmed |
| `about` | String | Required, trimmed |
| `available` | Boolean | Default `false`; only approved and available doctors are publicly bookable |
| `fee` | Number | Required, minimum `0`; server-derived source for appointment fees |
| `address` | Object | Same shape as `users.address` |
| `date` | Number | Legacy timestamp, default `Date.now` |
| `slots_booked` | Object | Legacy slot map; current bookings live in `appointments` |
| `verification.status` | String | `pending` / `approved` / `rejected`, default `pending` |
| `verification.reviewedBy` | ObjectId → `users` | Admin who last reviewed the application |
| `verification.reviewedAt` | Date | Review timestamp |
| `verification.notes` | String | Optional admin review note |

## `appointments`

Canonical booking records; replaces the legacy `slots_booked` object.

| Field | Type | Notes |
|---|---|---|
| `patient` | ObjectId → `users` | Required, indexed |
| `doctor` | ObjectId → `doctors` | Required, indexed |
| `slotDate` | String | Display date (`YYYY-MM-DD`) |
| `slotTime` | String | Display label, e.g. `10:00 AM` |
| `slotStart` | Date | Canonical instant used for conflict checks |
| `fee` | Number | Required, minimum `0`; copied from `doctors.fee` at booking time |
| `status` | String | `booked` / `cancelled` / `completed`, default `booked` |
| `notes` | String | Patient notes, maximum 500 characters |
| `cancelledAt` | Date | Set when cancelled |

Indexes:

- Unique partial index on `{ doctor: 1, slotStart: 1 }` where `status: 'booked'` — prevents double booking and lets cancelled/completed slots be reused.
- Index on `{ patient: 1, slotStart: 1 }` — supports patient appointment lists.

## `notifications`

In-app activity feed, one document per recipient/event.

| Field | Type | Notes |
|---|---|---|
| `recipient` | ObjectId → `users` | Required, indexed |
| `type` | String | `appointment_booked`, `appointment_cancelled`, `appointment_completed`, `doctor_application`, `doctor_approved`, `doctor_rejected` |
| `title` | String | Required, maximum 120 characters |
| `message` | String | Required, maximum 500 characters |
| `data` | Mixed | Context such as `appointmentId`, `doctorId`, `slotStart`, `status` |
| `href` | String | Frontend route opened when the notification is clicked |
| `readAt` | Date | `null` while unread |

Indexes:

- `{ recipient: 1, createdAt: -1 }` — newest-first inbox queries.
- `{ recipient: 1, readAt: 1 }` — unread counts and filters.

## Relationships

```text
users (doctor)  ──1:1──  doctors.user
users (patient) ──1:N──  appointments.patient
doctors         ──1:N──  appointments.doctor
users           ──1:N──  notifications.recipient
users (admin)   ──1:N──  doctors.verification.reviewedBy
```

There are no cascading deletes. Account deactivation is preferred over deletion so historical appointments keep their references.
