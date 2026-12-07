// No clinic-approved legal documents have been supplied. Do not infer consent.
export const consentItems = [
  { id: 'privacy', label: '隱私實務告知書確認' },
  { id: 'treatment', label: '治療同意' },
  { id: 'electronic', label: '電子通訊同意' },
  { id: 'financial', label: '財務政策確認' },
  { id: 'release', label: '資料釋出授權（如適用）' },
] as const
export type ConsentStatus = 'pending' | 'declined' | 'not_applicable'
export type ConsentRecord = { kind: string; status: ConsentStatus; recordedAt: string | null; documentVersion: null; confirmationMethod: 'not_confirmed' | 'patient_selected_declined' | 'patient_selected_not_applicable' }
export function createConsentRecords(statuses: Record<string, string> = {}, recordedAt: string | null = null): ConsentRecord[] {
  return consentItems.map(item => {
    const requested = statuses[item.id]
    const status: ConsentStatus = requested === 'declined' ? 'declined' : requested === 'not_applicable' && item.id === 'release' ? 'not_applicable' : 'pending'
    return { kind: item.id, status, recordedAt, documentVersion: null, confirmationMethod: status === 'declined' ? 'patient_selected_declined' : status === 'not_applicable' ? 'patient_selected_not_applicable' : 'not_confirmed' }
  })
}
export function readConsentRecords(value: string): ConsentRecord[] | null {
  try {
    const parsed: unknown = JSON.parse(value)
    if (!Array.isArray(parsed) || parsed.length !== consentItems.length) return null
    if (!parsed.every((entry, index) => entry && typeof entry === 'object' && entry.kind === consentItems[index].id && ['pending','declined',...(entry.kind === 'release' ? ['not_applicable'] : [])].includes(entry.status))) return null
    return createConsentRecords(Object.fromEntries(parsed.map(entry => [entry.kind, entry.status])), null).map((entry,index) => ({ ...entry, recordedAt: typeof parsed[index].recordedAt === 'string' && !Number.isNaN(Date.parse(parsed[index].recordedAt)) ? parsed[index].recordedAt : null }))
  } catch { return null }
}
