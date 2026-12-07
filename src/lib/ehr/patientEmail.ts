import { z } from 'zod'

// Match the existing API rule in both step validation and patient creation.
export const patientEmailSchema = z.email({ error: '請輸入有效的電子郵件地址。' })
