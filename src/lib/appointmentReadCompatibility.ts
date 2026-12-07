import type { Prisma } from '@prisma/client'

/** Only handle the known older Appointment schema; all other failures propagate. */
export function isMissingAppointmentPatientId(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  // Prisma's binary and library runtimes have distinct error constructors.
  const known = error as Prisma.PrismaClientKnownRequestError
  if (known.name !== 'PrismaClientKnownRequestError' || known.code !== 'P2022') return false
  const column = typeof known.meta?.column === 'string' ? known.meta.column.replace(/["`]/g, '') : ''
  return column === 'Appointment.patientId' || column === 'main.Appointment.patientId'
    || (column === 'patientId' && known.meta?.modelName === 'Appointment')
}

export function isMissingAuditWebhookReceipt(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const known = error as Prisma.PrismaClientKnownRequestError
  if (known.name !== 'PrismaClientKnownRequestError' || known.code !== 'P2021') return false
  const table = typeof known.meta?.table === 'string' ? known.meta.table.replace(/["`]/g, '') : ''
  return table === 'AuditWebhookReceipt' || table === 'main.AuditWebhookReceipt'
}

// Explicit selection avoids the absent relation column and returns only list data.
export const legacyAppointmentListSelect = {
  id: true,
  name: true,
  email: true,
  phone: true,
  doctorId: true,
  date: true,
  appointmentTime: true,
  service: true,
  message: true,
  status: true,
  createdAt: true,
  updatedAt: true,
  checkedIn: true,
  checkedInAt: true,
} satisfies Prisma.AppointmentSelect
