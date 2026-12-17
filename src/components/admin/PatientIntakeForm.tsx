'use client'

import { useEffect, useRef, useState, type FormEvent } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { chineseText } from '@/lib/chinese'
import PatientIntakeFields from './PatientIntakeFields'
import PatientIntakeReadback from './PatientIntakeReadback'
import { intakeSteps, makeIntakeSubmission, validateIntakeStep } from '@/lib/ehr/patientIntakeForm'


export default function PatientIntakeForm({ variant = 'admin' }: { variant?: 'admin' | 'ehr' }) {
  const [step, setStep] = useState(0)
  const [checkedSections, setCheckedSections] = useState<boolean[]>(() => intakeSteps.map(() => false))
  const [values, setValues] = useState<Record<string, string>>({ country: '美國' })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [error, setError] = useState('')
  const [authorizationError, setAuthorizationError] = useState(false)
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState<{ id: string; patientId: string } | null>(null)
  const router = useRouter()
  const [duplicateWarning,setDuplicateWarning]=useState(false)
  const [duplicateAcknowledged,setDuplicateAcknowledged]=useState(false)
  const pendingSubmission=useRef<{body:string;key:string}|null>(null)
  const keys = useRef(new Map<string, string>())
  const saving = useRef(false)
  const heading = useRef<HTMLHeadingElement>(null)
  const form = useRef<HTMLFormElement>(null)
  const focusError = useRef(false)
  const today = new Date().toLocaleDateString('en-CA')
  useEffect(() => { heading.current?.focus() }, [step])
  useEffect(() => {
    if (focusError.current) {
      form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
      focusError.current = false
    }
  }, [errors, step])

  function showErrors(nextErrors: Record<string, string>) {
    focusError.current = true
    setErrors(nextErrors)
    setError('請先修正標示的欄位，再繼續下一步。')
  }

  function validateSection(index: number, nextValues = values) {
    const nextErrors = validateIntakeStep(index, nextValues, today)
    setCheckedSections(previous => previous.map((checked, section) => section === index ? true : checked))
    return nextErrors
  }

  function goToSection(index: number) {
    if (index === step) return
    if (index > step) {
      for (let section = 0; section < index; section++) {
        const sectionErrors = validateSection(section)
        if (Object.keys(sectionErrors).length) {
          setStep(section)
          showErrors(sectionErrors)
          setError(`請先完成「${intakeSteps[section].title}」再前往後續部分。`)
          return
        }
      }
    }
    setStep(index)
    setErrors({})
    setError('')
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving.current || saved) return
    setError('')
    setAuthorizationError(false)
    const nextErrors = validateSection(step)
    if (Object.keys(nextErrors).length) { showErrors(nextErrors); return }
    if (step < intakeSteps.length - 1) { setErrors({}); setStep(step + 1); return }
    for (let index = 0; index < intakeSteps.length; index++) {
      const stepErrors = validateSection(index)
      if (Object.keys(stepErrors).length) { setStep(index); showErrors(stepErrors); return }
    }
    saving.current = true
    setBusy(true)
    // Hidden values are deliberately retained and marked inactive in review/readback.
    const payload = {...makeIntakeSubmission(values),duplicateAcknowledged}
    try {
      // Ambiguous failures must retry the identical command, even after local edits.
      const body = pendingSubmission.current?.body || JSON.stringify(payload)
      const key = keys.current.get(body) || crypto.randomUUID()
      keys.current.set(body, key)
      pendingSubmission.current={body,key}
      const response = await fetch('/api/ehr/patients', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key }, body })
      const result = await response.json()
      if (!response.ok) {
        if(response.status<500){pendingSubmission.current=null;keys.current.delete(body)}
        if(response.status===409){setDuplicateWarning(true);setDuplicateAcknowledged(false)}
        const apiErrors = Object.fromEntries(Object.entries(result.fieldErrors || {}).map(([name, message]) => {
          const translated = String(chineseText(String(message)))
          return [name, /[\u3400-\u9fff]/.test(translated) ? translated : '請檢查此欄位的內容或格式。']
        }))
        const firstStep = intakeSteps.findIndex(section => section.fields.some(field => Object.keys(apiErrors).some(name=>name===field.name||name.startsWith(field.name+'.'))))
        if (firstStep >= 0) { setStep(firstStep); showErrors(apiErrors) }
        setAuthorizationError(response.status === 403)
        const translatedError = String(chineseText(result.error || ''))
        setError(/[\u3400-\u9fff]/.test(translatedError) ? translatedError : '無法儲存病人資料，請再試一次。')
        return
      }
      setSaved(result.patient)
      pendingSubmission.current=null
      router.push(`${variant==='ehr'?'/ehr/patients':'/admin/patients'}/${encodeURIComponent(result.patient.id)}`)
    } catch {
      setError('無法儲存病人資料，請檢查網路連線後重試。您填寫的內容仍保留於本頁。重試會先確認上次送出的相同資料；後續修改請於儲存成功後另行更新。')
    } finally { saving.current = false; setBusy(false) }
  }

  const current = intakeSteps[step]
  const sectionStatus = intakeSteps.map((_, index) => {
    const sectionErrors = validateIntakeStep(index, values, today)
    if (checkedSections[index] && Object.keys(sectionErrors).length) return 'Needs Attention'
    if (checkedSections[index]) return 'Completed'
    const entered = intakeSteps[index].fields.some(field => Boolean(values[field.name]?.trim()))
    return entered ? 'In Progress' : 'Not Started'
  })
  const completedCount = sectionStatus.filter(status => status === 'Completed').length
  const primary = variant === 'ehr' ? 'ehr-button' : 'rounded-md bg-[#355C46] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#294936]'
  const secondary = variant === 'ehr' ? 'ehr-button ehr-button-light' : 'rounded-md border border-gray-300 bg-white px-5 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50'
  const basePath = variant === 'ehr' ? '/ehr/patients' : '/admin/patients'
  if (saved) return <section className="rounded-lg border border-green-200 bg-green-50 p-6" role="status"><h2 className="text-lg font-semibold text-[#355C46]">病人初診資料已儲存</h2><p className="my-3 text-sm">病歷編號：{saved.patientId}。九個部分的資料皆已儲存。</p><Link className={secondary} href={`${basePath}/${encodeURIComponent(saved.id)}`}>檢視病人資料</Link></section>

  return <form lang="zh-Hant" ref={form} onSubmit={submit} noValidate className="space-y-6">
    <div className="rounded-lg border border-gray-200 bg-white p-5 shadow-sm">
      <p className="text-sm font-medium text-[#355C46]" aria-live="polite">第 {step + 1} 步，共 {intakeSteps.length} 步：{current.title}</p>
      {pendingSubmission.current&&<p role="status" className="mt-2 text-sm text-amber-800">上次送出的結果尚未確認。再次儲存會重試上次相同的資料；請先重試確認上次送出結果；確認期間暫停修改欄位，成功後可於病人頁更新資料。</p>}
      <nav aria-label="初診問卷九個部分" className="mt-4 overflow-x-auto pb-2">
        <ol className="grid min-w-[900px] grid-cols-9">
          {intakeSteps.map((section, index) => {
            const status = sectionStatus[index]
            const selected = index === step
            const titles = ['Patient Information','Contact Information','Emergency Contact','Medical History','Medications & Allergies','Present Health Concerns','Lifestyle & Social History','Insurance & Provider Information','Consent & Privacy']
            const labels = ['Patient Info','Contact','Emergency Contact','Medical History','Meds & Allergies','Health Concerns','Lifestyle','Insurance & Provider','Consent & Privacy']
            const indicator = status === 'Completed' ? '✓' : status === 'Needs Attention' ? '!' : String(index + 1)
            return <li key={section.title} className="relative min-w-0">
              {index < intakeSteps.length - 1 && <span aria-hidden="true" className="absolute left-1/2 right-[-50%] top-4 h-0.5 bg-gray-200" />}
              <button type="button" onClick={() => goToSection(index)} aria-current={selected ? 'step' : undefined} aria-label={`${index + 1}. ${titles[index]} — ${status}`} title={`${titles[index]} · ${status}`} className="group relative z-10 flex w-full flex-col items-center gap-2 px-1 text-center">
                <span aria-hidden="true" className={`flex h-8 w-8 items-center justify-center rounded-full border text-sm font-semibold transition-colors ${selected ? 'border-[#355C46] bg-[#355C46] text-white' : status === 'Completed' ? 'border-[#355C46] bg-[#E8EFEA] text-[#355C46]' : status === 'Needs Attention' ? 'border-amber-400 bg-amber-50 text-amber-800' : 'border-gray-300 bg-white text-gray-500'}`}>{indicator}</span>
                <span className={`max-w-full text-[11px] leading-tight ${selected ? 'font-semibold text-[#355C46]' : status === 'Needs Attention' ? 'text-amber-800' : 'text-gray-600'}`}>{labels[index]}</span>
              </button>
            </li>
          })}
        </ol>
      </nav>
      <div role="progressbar" aria-label="已完成部分" aria-valuemin={0} aria-valuemax={9} aria-valuenow={completedCount} className="mt-2 h-1.5 overflow-hidden rounded-full bg-gray-100"><div className="h-full rounded-full bg-[#355C46] transition-all" style={{ width: `${(completedCount / 9) * 100}%` }} /></div>
      <p className="mt-1 text-xs text-gray-500">已完成 {completedCount} / 9 個部分</p>
      <p className="mt-3 text-sm text-gray-500">標示 * 的欄位為必填，其餘為選填。切換步驟及隱藏條件欄位時均保留已填內容；隱藏值會在摘要標示為目前不適用。按下「儲存病人資料」後才會正式儲存。</p>
    </div>
    <section aria-labelledby="intake-step-title" className={variant === 'ehr' ? 'ehr-form-section' : 'rounded-lg border border-gray-200 bg-white p-5 shadow-sm sm:p-6'}>
      <h2 id="intake-step-title" ref={heading} tabIndex={-1} className="text-lg font-semibold text-[#355C46] outline-none">{current.title}</h2>
      <p className="mt-1 text-sm leading-6 text-gray-500">{current.description}</p>
      {step === 8 && duplicateWarning && <div role="alert" className="mt-4 rounded border border-amber-300 bg-amber-50 p-4 text-sm"><p>可能存在重複病歷。請先於另一分頁查閱病人清單，避免重複建檔；系統不會自動合併。</p><label className="mt-3 flex gap-2"><input type="checkbox" checked={duplicateAcknowledged} onChange={event=>setDuplicateAcknowledged(event.target.checked)} />已人工核對，確認需建立另一位不同病人</label></div>}
      {step === 8 && <details className="mt-5 rounded-md border border-gray-200 p-4"><summary className="cursor-pointer text-sm font-semibold text-[#355C46]">檢閱全部九個部分（送出前請展開確認）</summary><div className="mt-4"><PatientIntakeReadback intake={{id:'draft',createdAt:'',answers:makeIntakeSubmission(values).intake}} review variant={variant} /></div></details>}
      <fieldset disabled={busy || Boolean(pendingSubmission.current)} className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
        <legend className="sr-only">{current.title}</legend>
        <PatientIntakeFields fields={current.fields} values={values} errors={errors} today={today} onChange={(name,value)=>setValues(previous=>{const next={...previous,[name]:value};if(checkedSections[step]){const refreshed=validateIntakeStep(step,next,today);setErrors(refreshed);if(Object.keys(refreshed).length)setError('請先修正標示的欄位，再繼續下一步。');else setError('')}return next})} />
      </fieldset>
    </section>
    {error && <div role="alert" className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"><p>{chineseText(error)}</p>{authorizationError && <p className="mt-2">儲存資料需使用獲授權的診所帳號。<Link className="underline" href={`/sign-in?redirect_url=${encodeURIComponent(`${basePath}/new`)}`}>登入</Link>；若帳號沒有存取權限，請聯絡管理員。</p>}</div>}
    <div className="flex items-center justify-between gap-3">
      <button type="button" className={`${secondary} disabled:cursor-not-allowed disabled:opacity-50`} disabled={step === 0 || busy} onClick={() => goToSection(step - 1)}>上一步</button>
      <button type="submit" className={`${primary} disabled:cursor-not-allowed disabled:opacity-60`} disabled={busy}>{busy ? '儲存中…' : step === 8 ? '儲存病人資料' : '下一步'}</button>
    </div>
  </form>
}
