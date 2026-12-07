import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { patientEmailSchema } from '@/lib/ehr/patientEmail'
import { normalizeUsPhone } from '@/lib/ehr/patientContact'
import { readIntakeRows, normalizeIntakeAnswers, finalizeConsentAnswers, validateIntakeStep } from '@/lib/ehr/patientIntakeForm'
import { authorizeEhrRequest } from '@/lib/ehrAuthorization'
import { prisma } from '@/lib/prisma'
import { writeAuditLog } from '@/lib/auditLog'
import { CommandError, runSoftwareCommand } from '@/lib/softwareCommands'

const isValidPhoneNumber = (value: string) => {
  const digits = value.replace(/\D/g, '')
  return /^[+\d\s().-]+$/.test(value) && digits.length >= 7 && digits.length <= 15
}

const optionalPhone = z.string()
  .trim()
  .max(40)
  .refine((value) => value === '' || isValidPhoneNumber(value), 'Enter a valid phone number.')

const patientInput = z.object({
  firstName: z.string().trim().min(1).max(80),
  middleName: z.string().trim().max(80).optional(),
  lastName: z.string().trim().min(1).max(80),
  dateOfBirth: z.iso.date().optional(),
  gender: z.string().trim().max(40).optional(),
  phone: optionalPhone.optional(),
  email: patientEmailSchema.optional().or(z.literal('')),
  preferredLanguage: z.string().trim().max(80).optional(),
  address: z.string().trim().max(240).optional(),
  addressLine2: z.string().trim().max(240).optional(),
  city: z.string().trim().max(120).optional(),
  state: z.string().trim().max(120).optional(),
  postalCode: z.string().trim().max(30).optional(),
  country: z.string().trim().max(120).optional(),
  emergencyContact: z.string().trim().max(161).optional(),
  emergencyRelationship: z.string().trim().max(80).optional(),
  emergencyContactPhone: optionalPhone.optional(),
  emergencyContactEmail: patientEmailSchema.optional().or(z.literal('')),
  duplicateAcknowledged: z.boolean().optional(),
  requireCompleteProfile: z.boolean().optional(),
  intakeFormRevision: z.literal(2).optional(),
  intake: z.record(z.string(), z.string().max(60000)).optional(),
}).superRefine((data, context) => {
  if (data.intakeFormRevision === 2 && !data.intake) context.addIssue({code:'custom',path:['intake'],message:'缺少初診資料。'})
  if (data.intake && data.intakeFormRevision === 2) {
    const answers = { ...data.intake, ...Object.fromEntries(Object.entries(data).filter(([key]) => !['intake','requireCompleteProfile','intakeFormRevision','duplicateAcknowledged'].includes(key))) } as Record<string, string>
    for (let step = 0; step < 9; step++) {
      for (const [field, message] of Object.entries(validateIntakeStep(step, answers))) {
        context.addIssue({ code: 'custom', path: [field], message })
      }
    }
  }
  if (!data.requireCompleteProfile) return

  const requiredFields = [
    ['firstName', data.firstName],
    ['lastName', data.lastName],
    ['dateOfBirth', data.dateOfBirth],
    ...(data.intakeFormRevision === 2 ? [] : [['gender', data.gender]] as const),
    ['phone', data.phone],
    ['email', data.email],
    ['address', data.address],
    ['city', data.city],
    ['state', data.state],
    ['postalCode', data.postalCode],
    ['country', data.country],
    ['emergencyContact', data.emergencyContact],
    ['emergencyRelationship', data.emergencyRelationship],
    ['emergencyContactPhone', data.emergencyContactPhone],
    ...(data.intakeFormRevision === 2 ? [] : [['emergencyContactEmail', data.emergencyContactEmail]] as const),
  ] as const

  for (const [field, value] of requiredFields) {
    if (!value?.trim()) {
      context.addIssue({
        code: 'custom',
        path: [field],
        message: 'This field is required.',
      })
    }
  }
})

export async function GET() {
  const actor = await authorizeEhrRequest()
  if (!actor) return NextResponse.json({ error: 'Not authorized' }, { status: 403 })

  const patients = await prisma.patient.findMany({
    where: actor.role === 'provider'
      ? { providerAccess: { some: { providerId: actor.userId ?? '', revokedAt: null } } }
      : undefined,
    select: {
      id: true,
      patientId: true,
      firstName: true,
      middleName: true,
      lastName: true,
      dateOfBirth: true,
      gender: true,
      phone: true,
      email: true,
      preferredLanguage: true,
      status: true,
      createdAt: true,
      profile: { select: { address: true, city: true, state: true, postalCode: true, lastVisitAt: true } },
    },
    orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
  })

  for (const patient of patients) {
    await writeAuditLog({
        userId: actor.userId,
        externalUserId: actor.externalUserId,
        sessionId: actor.sessionId,
        patientId: patient.id,
        action: 'read',
        resource: 'patient_list_item',
        resourceId: patient.id,
        actorRole: actor.role,
        source: 'ehr.patient-list',
    })
  }

  return NextResponse.json({ patients })
}

export async function POST(request: NextRequest) {
  const actor = await authorizeEhrRequest()
  if (!actor) return NextResponse.json({ error: 'Not authorized' }, { status: 403 })
  if (actor.role === 'provider' && !actor.userId) return NextResponse.json({ error: 'A mapped provider account is required.' }, { status: 403 })
  if (process.env.NODE_ENV === 'production') {
    return NextResponse.json({ error: 'EHR writes are disabled in this development phase' }, { status: 403 })
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
  }

  const parsed = patientInput.safeParse(body)
  if (!parsed.success) {
    const fieldErrors = Object.fromEntries(
      parsed.error.issues.flatMap((issue) => {
        const field = issue.path[0]
        return typeof field === 'string' ? [[field, issue.message]] : []
      }),
    )
    return NextResponse.json({
      error: 'Please correct the highlighted fields.',
      fieldErrors,
    }, { status: 400 })
  }

  const data = parsed.data
  // Keep hidden answers as reported history; current control values determine applicability.
  const answers = data.intake ? { ...data.intake, ...Object.fromEntries(Object.entries(data).filter(([key]) => !['intake','requireCompleteProfile','intakeFormRevision','duplicateAcknowledged'].includes(key))) } as Record<string,string> : null
  const intake = answers ? normalizeIntakeAnswers(answers) : null
  const concerns = data.intakeFormRevision === 2 && intake ? readIntakeRows(intake.majorComplaints || '') : null
  const primaryConcern = concerns?.find(row => row.priority === '主要')

  try {
    const result = await runSoftwareCommand(`patient-create:${actor.userId || actor.externalUserId}`, request.headers.get('idempotency-key'), data, async (transaction) => {
      // Check inside the shared write lock, so concurrent requests cannot skip detection.
      const birthDate=data.dateOfBirth?new Date(data.dateOfBirth+'T00:00:00.000Z'):null
      const candidates=birthDate?await transaction.patient.findMany({where:{dateOfBirth:birthDate},select:{firstName:true,lastName:true,email:true,phone:true}}):[]
      const normalize=(value:string|null|undefined)=>(value||'').normalize('NFKC').trim().replace(/\s+/g,' ').toLocaleLowerCase('en-US')
      const matches=candidates.filter(candidate=>(normalize(candidate.firstName)===normalize(data.firstName)&&normalize(candidate.lastName)===normalize(data.lastName))||(!!data.email&&normalize(candidate.email)===normalize(data.email))||(!!data.phone&&!!candidate.phone&&normalizeUsPhone(candidate.phone)===normalizeUsPhone(data.phone)))
      if(matches.length&&!data.duplicateAcknowledged)throw new CommandError('可能已有相同出生日期及姓名或聯絡資料的病人。請先查閱既有病歷；確認為不同病人後，勾選確認再建立。',409)
      const submittedAt = new Date().toISOString()
      const submittedIntake = intake && data.intakeFormRevision === 2 ? finalizeConsentAnswers(intake, submittedAt) : intake
      const created = await transaction.patient.create({
        data: {
          patientId: `YAI-${crypto.randomUUID().toUpperCase()}`,
          firstName: data.firstName,
          middleName: data.middleName || null,
          lastName: data.lastName,
          dateOfBirth: data.dateOfBirth ? new Date(`${data.dateOfBirth}T00:00:00.000Z`) : null,
          gender: data.gender || null,
          phone: data.phone ? data.intakeFormRevision === 2 ? normalizeUsPhone(data.phone) : data.phone : null,
          email: data.email || null,
          preferredLanguage: data.preferredLanguage || null,
          ...(intake ? {
            intakes: { create: {
              completedAt: new Date(submittedAt), majorComplaints: primaryConcern?.title || intake.majorComplaints,
              onsetDate: (primaryConcern?.onsetDate || intake.onsetDate) ? new Date((primaryConcern?.onsetDate || intake.onsetDate) + 'T00:00:00.000Z') : null,
              frequency: primaryConcern?.frequency || intake.symptomFrequency, patientConcerns: primaryConcern?.goals || intake.healthGoals,
              previousProviders: intake.primaryProvider, signatureName: intake.signatureName,
              signatureDate: new Date(intake.signatureDate + 'T00:00:00.000Z'),
              additionalInformation: JSON.stringify({ form: 'patient-intake', version: 1, ...(data.intakeFormRevision === 2 ? {formRevision:2,source:'patient_reported',submittedAt,recordMetadata:{status:'submitted',source:'patient_reported',createdAt:submittedAt,updatedAt:submittedAt,submittedAt,lastReviewedAt:null,reviewedBy:null,guardianVerification:'pending',duplicateAcknowledged:data.duplicateAcknowledged===true},hiddenFieldPolicy:'retain_and_mark_inactive'} : {}), answers: submittedIntake }),
            } },
            medicalHistories: { create: [
              ...(intake.medicalHistory && (data.intakeFormRevision !== 2 || intake.hasChronicConditions === '是') ? [{ category: 'patient_reported', condition: '既往與目前病史', details: intake.medicalHistory }] : []),
              ...(intake.surgeries && (data.intakeFormRevision !== 2 || intake.hasSurgeries === '是') ? [{ category: 'disease_surgery', condition: '手術、受傷及住院紀錄', details: intake.surgeries }] : []),
            ] },
            lifestyleEntries: { create: [
              ...[['Sleep',intake.sleep],['Restricted diet',intake.diet],['Exercise',intake.exercise],['Other habits',intake.substanceUse]].filter(([,notes])=>Boolean(notes)).map(([category,notes])=>({category,notes})),
            ] },
          } : {}),
          profile: {
            create: {
              address: data.address || null,
              addressLine2: data.addressLine2 || null,
              city: data.city || null,
              state: data.state || null,
              postalCode: data.postalCode || null,
              country: data.country || null,
              emergencyContact: data.intakeFormRevision === 2 && intake ? [intake.emergencyFirstName,intake.emergencyLastName].filter(Boolean).join(' ') : data.emergencyContact || null,
              emergencyRelationship: data.emergencyRelationship || null,
              emergencyContactPhone: data.emergencyContactPhone ? data.intakeFormRevision === 2 ? normalizeUsPhone(data.emergencyContactPhone) : data.emergencyContactPhone : null,
              emergencyContactEmail: data.emergencyContactEmail || null,
            },
          },
          ...(actor.role === 'provider' && actor.userId
            ? { providerAccess: { create: { providerId: actor.userId } } }
            : {}),
        },
        select: { id: true, patientId: true, firstName: true, lastName: true, status: true },
      })

      await writeAuditLog({
        userId: actor.userId,
        externalUserId: actor.externalUserId,
        sessionId: actor.sessionId,
        patientId: created.id,
        action: 'create',
        resource: 'patient',
        resourceId: created.id,
        actorRole: actor.role,
        source: 'ehr.patient-create',
      }, transaction)

      return { resourceId: created.id }
    })
    const patient = await prisma.patient.findFirst({ where: { id: result.result.resourceId, ...(actor.role === 'provider' ? { providerAccess: { some: { providerId: actor.userId!, revokedAt: null } } } : {}) }, select: { id: true, patientId: true, firstName: true, lastName: true, status: true } })
    if (!patient) return NextResponse.json({ error: 'Patient is no longer available to this account.' }, { status: 404 })
    return NextResponse.json({ patient, duplicate: result.duplicate }, { status: result.duplicate ? 200 : 201 })
  } catch (error) {
    if (error instanceof CommandError) return NextResponse.json({ error: error.message }, { status: error.status })
    console.error('Patient creation failed', { code: typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string' && /^P[0-9]{4}$/.test(error.code) ? error.code : 'UNKNOWN' })
    return NextResponse.json({ error: '無法儲存病人資料。請稍後重試；您填寫的內容仍保留於本頁。' }, { status: 500 })
  }
}
