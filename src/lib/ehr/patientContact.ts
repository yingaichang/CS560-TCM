import { z } from 'zod'

export function normalizeUsPhone(value: string): string {
  const digits = value.replace(/\D/g, '')
  return digits.length === 11 && digits.startsWith('1') ? digits.slice(1) : digits
}
export const usPhoneSchema = z.string().trim().refine(value =>
  (!value.includes('+') || (value.startsWith('+1') && value.replace(/\D/g,'').length === 11 && value.split('+').length === 2)) && /^[+\d\s().-]+$/.test(value) && /^[2-9]\d{2}[2-9]\d{6}$/.test(normalizeUsPhone(value)),
'請輸入有效的美國電話號碼（10 位數字，可加國碼 +1）。目前不支援其他國際電話。').transform(normalizeUsPhone)
export function formatUsPhone(value: string): string {
  const parsed = usPhoneSchema.safeParse(value)
  if (!parsed.success) return value
  const digits = parsed.data
  return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`
}
export const usStates = ['AL','AK','AZ','AR','CA','CO','CT','DE','DC','FL','GA','HI','ID','IL','IN','IA','KS','KY','LA','ME','MD','MA','MI','MN','MS','MO','MT','NE','NV','NH','NJ','NM','NY','NC','ND','OH','OK','OR','PA','RI','SC','SD','TN','TX','UT','VT','VA','WA','WV','WI','WY','AS','GU','MP','PR','VI']
export const usZipSchema = z.string().regex(/^\d{5}(-\d{4})?$/, '請輸入 5 位郵遞區號或 ZIP+4（例如 90001 或 90001-1234）。')
