'use client'

import { consentItems, createConsentRecords, readConsentRecords } from '@/lib/ehr/patientConsents'
import { formatUsPhone } from '@/lib/ehr/patientContact'
import { fieldIsVisible, readIntakeRows, type IntakeField } from '@/lib/ehr/patientIntakeForm'

const inputClass = 'mt-1.5 w-full rounded-md border border-gray-300 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none transition focus:border-[#355C46] focus:ring-2 focus:ring-[#355C46]/15'
const selectStyle = { backgroundImage: 'url("data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%2716%27 height=%2716%27 viewBox=%270 0 24 24%27 fill=%27none%27 stroke=%27%236b7280%27 stroke-width=%272%27%3E%3Cpath d=%27m6 9 6 6 6-6%27/%3E%3C/svg%3E")', backgroundPosition:'right 0.75rem center',backgroundRepeat:'no-repeat' }
const buttonClass='rounded-md border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-[#355C46] hover:bg-gray-50 disabled:opacity-50'

export default function PatientIntakeFields({ fields, values, errors, onChange, today, prefix = '' }: {
 fields:IntakeField[];values:Record<string,string>;errors:Record<string,string>;onChange:(name:string,value:string)=>void;today:string;prefix?:string
}) {
 return <>{fields.filter(field=>fieldIsVisible(field,values)).map(field=>{
  const key=prefix+field.name,id=`intake-${key.replace(/\./g,'-')}`,error=errors[key]
  const full=['repeatable','consents','checkbox','multiCheckbox'].includes(field.type||'')
  const props={id,name:key,required:field.required,'aria-invalid':Boolean(error),'aria-describedby':error?`${id}-error`:undefined,className:inputClass}
  const label=<>{field.label}{field.required?<span className="text-red-600"> *</span>:<span className="font-normal text-gray-500">（選填）</span>}</>
  const value=values[field.name]||''
  if(field.type==='repeatable'){
   const rows=readIntakeRows(value)||[]
   return <fieldset key={key} className="min-w-0 rounded-md border border-gray-200 p-4 md:col-span-2" aria-describedby={error?`${id}-error`:undefined}>
    <legend className="px-1 text-sm font-medium text-gray-700">{label}</legend>
    {error&&<p id={`${id}-error`} role="alert" className="mb-3 text-sm text-red-700">{error}</p>}
    <div className="space-y-5">{rows.map((row,index)=><div key={index} className="rounded-md bg-gray-50 p-4">
     <div className="mb-3 flex items-center justify-between gap-3"><h3 className="text-sm font-semibold text-[#355C46]">{field.label}：第 {index+1} 項</h3><button type="button" className={buttonClass} aria-label={`移除${field.label}第 ${index+1} 項`} onClick={()=>onChange(field.name,JSON.stringify(rows.filter((_,i)=>i!==index)))}>移除此項</button></div>
     <div className="grid grid-cols-1 gap-4 md:grid-cols-2"><PatientIntakeFields fields={field.rowFields||[]} values={row} errors={errors} today={today} prefix={`${key}.${index}.`} onChange={(name,next)=>onChange(field.name,JSON.stringify(rows.map((item,i)=>i===index?{...item,[name]:next}:item)))} /></div>
    </div>)}</div>
    <button type="button" id={id} aria-invalid={Boolean(error)} aria-describedby={error?`${id}-error`:undefined} className={`${buttonClass} mt-4`} disabled={rows.length>=(field.maxRows||20)} onClick={()=>onChange(field.name,JSON.stringify([...rows,field.name==='majorComplaints'?{priority:rows.length?'次要':'主要'}:{}]))}>新增{field.label}</button>
    <p className="mt-2 text-sm text-gray-500">最多可填寫 {field.maxRows||20} 項。移除此項會刪除本次表單中的該項資料。</p>
   </fieldset>
  }
  if(field.type==='consents'){
   const records=readConsentRecords(value)||createConsentRecords()
   return <fieldset key={key} className="min-w-0 space-y-4 md:col-span-2"><legend className="mb-2 text-sm font-medium text-gray-700">{field.label}</legend>
    <p className="text-sm leading-6 text-gray-600">診所尚未提供核准文件與版本，以下項目僅記錄待確認、拒絕或不適用，不代表已取得正式同意。每項狀態、送出時間、文件版本及確認方式會分開保留。</p>
    {consentItems.map((item,index)=><div key={item.id} className="rounded-md border border-gray-200 p-4"><label className="block text-sm font-medium text-gray-700" htmlFor={`${id}-${item.id}`}>{item.label}</label>
     <p className="mt-1 text-sm text-gray-500">文件版本：待診所提供</p>
     <select id={`${id}-${item.id}`} className={`${inputClass} appearance-none pr-10`} style={selectStyle} value={records[index].status} onChange={event=>onChange(field.name,JSON.stringify(createConsentRecords({...Object.fromEntries(records.map(record=>[record.kind,record.status])),[item.id]:event.target.value})))}>
      <option value="pending">待提供文件／稍後確認</option><option value="declined">目前拒絕</option>{item.id==='release'&&<option value="not_applicable">本次不適用</option>}
     </select>
    </div>)}
    {error&&<p role="alert" className="text-sm text-red-700">{error}</p>}
   </fieldset>
  }
  if(field.type==='toggle')return <fieldset key={key} className="min-w-0"><legend className="text-sm font-medium text-gray-700">{label}</legend>{field.description&&<p className="mt-1 text-xs leading-5 text-gray-500">{field.description}</p>}<div className="mt-2 flex flex-wrap gap-2">{field.options?.map((option,index)=><label key={option} className={`inline-flex max-w-full cursor-pointer items-start gap-2 rounded-md border px-3 py-2 text-sm ${value===option?'border-[#355C46] bg-[#E8EFEA] text-[#355C46]':'border-gray-300 bg-white text-gray-700'}`}>
   <input type="radio" id={index===0?id:undefined} name={key} value={option} checked={value===option} aria-invalid={Boolean(error)} aria-describedby={error?`${id}-error`:undefined} onChange={()=>onChange(field.name,option)} className="mt-0.5 shrink-0 accent-[#355C46]" /><span className="min-w-0"><span className="block">{field.optionLabels?.[option]||(field.name==='insuranceStatus'?(option==='有保險'?'是':'否（自費）'):option)}</span>{field.optionDescriptions?.[option]&&<span className="mt-0.5 block text-xs leading-4 text-gray-500">{field.optionDescriptions[option]}</span>}</span>
  </label>)}</div>{error&&<p id={`${id}-error`} className="mt-1 text-sm text-red-700">{error}</p>}</fieldset>
  if(field.type==='multiCheckbox'){
   let selected:string[]=[]
   try{const parsed=JSON.parse(value);if(Array.isArray(parsed)&&parsed.every(item=>typeof item==='string'))selected=parsed}catch{}
   return <fieldset key={key} className="min-w-0 md:col-span-2" aria-describedby={error?`${id}-error`:undefined}><legend className="text-sm font-medium text-gray-700">{label}</legend>{field.description&&<p className="mt-1 text-xs leading-5 text-gray-500">{field.description}</p>}<div className="mt-2 flex flex-wrap gap-2">{field.options?.map((option,index)=><label key={option} className={`inline-flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm ${selected.includes(option)?'border-[#355C46] bg-[#E8EFEA] text-[#355C46]':'border-gray-300 bg-white text-gray-700'}`}><input type="checkbox" id={index===0?id:undefined} name={key} value={option} checked={selected.includes(option)} aria-invalid={Boolean(error)} aria-describedby={error?`${id}-error`:undefined} onChange={event=>{const next=new Set(selected);if(event.target.checked)next.add(option);else next.delete(option);onChange(field.name,JSON.stringify(field.options?.filter(item=>next.has(item))||[]))}} className="accent-[#355C46]" />{field.optionLabels?.[option]||option}</label>)}</div>{error&&<p id={`${id}-error`} role="alert" className="mt-1 text-sm text-red-700">{error}</p>}</fieldset>
  }
  return <div key={key} className={full?'min-w-0 md:col-span-2':'min-w-0'}>
   <label htmlFor={id} className="block text-sm font-medium text-gray-700">{label}</label>{field.description&&<p className="mt-1 text-xs leading-5 text-gray-500">{field.description}</p>}
   {field.type==='select'?<select {...props} style={selectStyle} className={`${inputClass} appearance-none pr-10`} autoComplete={field.autoComplete} value={value} onChange={event=>onChange(field.name,event.target.value)}><option value="">請選擇{field.required?'':'（可略過）'}</option>{field.options?.map(option=><option key={option} value={option}>{field.optionLabels?.[option]||option}</option>)}</select>
    :field.type==='textarea'?<textarea {...props} rows={3} maxLength={field.maxLength||2000} value={value} onChange={event=>onChange(field.name,event.target.value)} />
    :field.type==='checkbox'?<input {...props} className="mt-2 h-5 w-5 accent-[#355C46]" type="checkbox" checked={value==='true'} onChange={event=>onChange(field.name,event.target.checked?'true':'')} />
    :<input {...props} type={field.type||'text'} inputMode={field.type==='tel'?'tel':field.name==='postalCode'?'text':undefined} placeholder={field.type==='tel'?'202-555-0100':field.name==='postalCode'?'90001 或 90001-1234':undefined} min={field.min} max={field.type==='date'?today:field.max} step={field.type==='number'?1:undefined} maxLength={field.maxLength||2000} autoComplete={field.autoComplete||'off'} value={value} onChange={event=>onChange(field.name,event.target.value)} onBlur={field.type==='tel'?()=>onChange(field.name,formatUsPhone(value)):undefined} />}
   {error&&<p id={`${id}-error`} className="mt-1 text-sm text-red-700">{error}</p>}
  </div>
 })}</>
}
