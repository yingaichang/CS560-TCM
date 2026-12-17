import { intakeStatusLabels } from '@/lib/ehr/patientIntakeReadback'
﻿import { intakeFieldApplicability, intakeSteps, legacyIntakeFields, readIntakeRows, type IntakeField } from '@/lib/ehr/patientIntakeForm'
import { formatUsPhone } from '@/lib/ehr/patientContact'
import { consentItems, readConsentRecords } from '@/lib/ehr/patientConsents'
import type { InitialIntake, InitialIntakeStatus } from '@/lib/ehr/patientIntakeReadback'

function Answer({field,value}:{field:IntakeField;value?:string}) {
 if(!value?.trim())return <>未提供</>
 if(field.type==='checkbox')return <>{value==='true'?'已確認':value==='false'?'未確認':'未提供'}</>
 if(field.type==='tel')return <>{formatUsPhone(value)}</>
 if(field.type==='multiCheckbox'){
  try{const selected:unknown=JSON.parse(value);if(Array.isArray(selected)&&selected.every(item=>typeof item==='string'))return <>{selected.map(item=>field.optionLabels?.[item]||item).join('、')||'未選擇項目'}</>}catch{}
  return <>{field.options?.includes(value)?field.optionLabels?.[value]||value:value}</>
 }
 if(field.options?.includes(value))return <>{field.optionLabels?.[value]||value}</>
 if(field.type==='repeatable'){
  const rows=readIntakeRows(value)
  if(rows)return rows.length?<div className="space-y-3">{rows.map((row,index)=><div key={index} className="rounded border border-gray-200 p-3"><p className="mb-2 font-medium text-[#355C46]">第 {index+1} 項</p>{field.rowFields?.map(child=><div key={child.name} className="mb-2"><span className="font-medium">{child.label}：</span><Answer field={child} value={row[child.name]} />{intakeFieldApplicability(child,row)==='inactive'&&row[child.name]&&<span className="ml-1 text-gray-500">（保留的前次填寫值，目前不適用）</span>}</div>)}</div>)}</div>:<>未提供項目</>
  // Older v1 intakes used free text for the same identifiers.
  return <>{value}</>
 }
 if(field.type==='consents'){
  const records=readConsentRecords(value)
  return records?<div className="space-y-3">{records.map((record,index)=><div key={record.kind} className="rounded border border-gray-200 p-3"><p className="font-medium">{consentItems[index].label}</p><p>狀態：{record.status==='declined'?'目前拒絕':record.status==='not_applicable'?'本次不適用':'待提供文件／稍後確認'}</p><p>紀錄時間：{record.recordedAt?new Date(record.recordedAt).toLocaleString('zh-TW',{timeZone:'America/Los_Angeles',hour12:false}):'尚未送出'}</p><p>文件版本：待診所提供</p><p>確認方式：{record.status==='declined'?'表單選擇拒絕':record.status==='not_applicable'?'表單選擇不適用':'尚未確認'}</p></div>)}</div>:<>文件狀態格式無法辨識，請由診所確認。</>
 }
 return <>{value}</>
}

export default function PatientIntakeReadback({ intake, status = 'missing', fields, variant = 'admin', review = false }: {
 intake?:InitialIntake|null;status?:InitialIntakeStatus;fields?:string[];variant?:'admin'|'ehr';review?:boolean
}) {
 if(!intake)return fields?null:<p className="text-sm text-gray-600">{status==='unreadable'?'初診資料格式無法辨識，請聯絡診所人員確認。其他病人紀錄仍可正常查看。':'尚無可讀取的初診自述資料。既有病人紀錄仍保留於原有分頁。'}</p>
 const date=new Date(intake.createdAt)
 const sourceDate=Number.isNaN(date.getTime())?'日期不詳':date.toLocaleString('zh-TW',{timeZone:'America/Los_Angeles',hour12:false})
 const sections=intakeSteps.map((step,index)=>({...step,fields:[...step.fields,...(legacyIntakeFields[index]||[]).filter(field=>Object.prototype.hasOwnProperty.call(intake.answers,field.name))].filter(field=>!fields||fields.includes(field.name))})).filter(step=>step.fields.length)
 return <div className="space-y-5" lang="zh-Hant">
  <div className="rounded-md border border-[#355C46]/20 bg-[#E8EFEA] p-4 text-sm text-[#355C46]">
   <p className="font-semibold">{review?'送出前檢閱（尚未儲存）':'病人自述，尚未經醫療人員核實'}</p>
   {!review&&<p className="mt-1">初診資料來源時間（洛杉磯）：{sourceDate}</p>}
   {!review&&intake.recordMetadata&&<div className="mt-2 space-y-1"><p>初診流程狀態：{intakeStatusLabels[intake.recordMetadata.status]||'待確認'}；資料來源：病人自述</p>{(['createdAt','updatedAt','submittedAt','lastReviewedAt'] as const).map(key=><p key={key}>{({createdAt:'建立時間',updatedAt:'更新時間',submittedAt:'提交時間',lastReviewedAt:'最後審閱時間'})[key]}（洛杉磯）：{intake.recordMetadata?.[key]?new Date(intake.recordMetadata[key]!).toLocaleString('zh-TW',{timeZone:'America/Los_Angeles',hour12:false}):'尚無紀錄'}</p>)}<p>審閱人員：{intake.recordMetadata.reviewedBy?'已留存內部人員識別碼':'尚無審閱紀錄'}</p><p>流程狀態與病人啟用／停用狀態分開管理；不代表自述內容已成為臨床核實紀錄。</p></div>}
   <p className="mt-1">條件欄位隱藏後仍會保留原填寫值；目前不適用的值會另行標示，不代表已確認為本次有效資訊。</p>
  </div>
  {sections.map(section=><section key={section.title} className={variant==='ehr'?'ehr-form-section':'rounded-lg border border-gray-200 bg-white p-5'}>
   <h3 className="text-lg font-semibold text-[#355C46]">{section.title}</h3>
   {section.title==='保險與醫療提供者資料'&&<p className="mt-2 text-sm text-gray-600">保險查核狀態：本表單不進行保障範圍或資格查核；病人自述不能作為已核實證明。</p>}
   <dl className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">{section.fields.map(field=>{
    const applicability=intakeFieldApplicability(field,intake.answers,review||Number.isNaN(date.getTime())?undefined:date.toLocaleDateString('en-CA',{timeZone:'America/Los_Angeles'}))
    const inactive=applicability==='inactive'
    return <div key={field.name} className={['repeatable','consents'].includes(field.type||'')?'min-w-0 md:col-span-2':'min-w-0'}><dt className="text-sm font-medium text-gray-600">{field.label}{inactive&&<span>（目前不適用）</span>}</dt><dd className="mt-1 whitespace-pre-wrap break-words text-sm text-gray-900"><Answer field={field} value={intake.answers[field.name]} />{inactive&&intake.answers[field.name]&&<p className="mt-1 text-gray-500">保留的前次填寫值；依目前選項不適用。</p>}{applicability==='unknown'&&intake.answers[field.name]&&<p className="mt-1 text-gray-500">未提供或無法辨識控制問題的答案；保留原始自述，適用性待診所確認。</p>}</dd></div>
   })}</dl>
  </section>)}
 </div>
}
