import { allIntakeFields } from './patientIntakeForm'

export const intakeStatusLabels:Record<string,string>={draft:'草稿',submitted:'已提交',reviewed:'已審閱',verified:'已核實',needs_update:'需要更新',active:'啟用',inactive:'停用'}
export type IntakeRecordMetadata={status:string;source:'patient_reported';createdAt:string|null;updatedAt:string|null;submittedAt:string|null;lastReviewedAt:string|null;reviewedBy:string|null}
function readMetadata(raw:string|null):IntakeRecordMetadata|undefined {
 try {
  const value=JSON.parse(raw||'').recordMetadata
  if(!value||typeof value!=='object'||!Object.prototype.hasOwnProperty.call(intakeStatusLabels,value.status)||value.source!=='patient_reported')return
  const date=(key:string)=>typeof value[key]==='string'&&!Number.isNaN(Date.parse(value[key]))?new Date(value[key]).toISOString():null
  const lastReviewedAt=date('lastReviewedAt'),reviewedBy=typeof value.reviewedBy==='string'?value.reviewedBy:null
  // A bare status identifier is never sufficient evidence of clinical review.
  const status=['reviewed','verified'].includes(value.status)&&(!lastReviewedAt||!reviewedBy)?'submitted':value.status
  return {status,source:'patient_reported',createdAt:date('createdAt'),updatedAt:date('updatedAt'),submittedAt:date('submittedAt'),lastReviewedAt,reviewedBy}
 }catch{return}
}

export type InitialIntake = {
  id: string
  createdAt: string
  recordMetadata?: IntakeRecordMetadata
  answers: Record<string, string>
}

export type InitialIntakeStatus = 'available' | 'missing' | 'unreadable'
export type InitialIntakeReadback = {
  initialIntake: InitialIntake | null
  initialIntakeStatus: InitialIntakeStatus
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** Read the saved v1 envelope without revalidating historical required fields. */
export function parsePatientIntake(value: unknown): Record<string, string> | null {
  if (typeof value !== 'string' || !value.trim()) return null
  try {
    const parsed: unknown = JSON.parse(value)
    if (!isObject(parsed) || parsed.form !== 'patient-intake' || parsed.version !== 1 || !isObject(parsed.answers)) return null
    const answers = parsed.answers
    if (!Object.values(answers).every(answer => typeof answer === 'string')) return null
    return Object.fromEntries(allIntakeFields
      .filter(field => Object.prototype.hasOwnProperty.call(answers, field.name))
      .map(field => [field.name, answers[field.name] as string]))
  } catch {
    return null
  }
}

/** Records must be ordered by createdAt ascending, then id for stable ties. */
export function readInitialIntake(records: Array<{ id: string; createdAt: Date | string; additionalInformation: string | null }>): InitialIntakeReadback {
  for (const record of records) {
    const answers = parsePatientIntake(record.additionalInformation)
    if (answers) {
      const metadata=readMetadata(record.additionalInformation)
      return { initialIntake: { ...(metadata?{recordMetadata:metadata}:{}), id: record.id, createdAt: new Date(record.createdAt).toISOString(), answers }, initialIntakeStatus: 'available' }
    }
  }
  return { initialIntake: null, initialIntakeStatus: records.some(record => record.additionalInformation?.trim()) ? 'unreadable' : 'missing' }
}
