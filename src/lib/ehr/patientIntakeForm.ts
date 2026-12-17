import { patientEmailSchema } from './patientEmail'
import { normalizeUsPhone, usPhoneSchema, usStates, usZipSchema } from './patientContact'
import { createConsentRecords, readConsentRecords } from './patientConsents'

export type IntakeField = {
  name: string; label: string
  type?: 'text' | 'email' | 'tel' | 'date' | 'textarea' | 'select' | 'checkbox' | 'toggle' | 'multiCheckbox' | 'number' | 'repeatable' | 'consents'
  whenMinor?: boolean; required?: boolean; options?: string[]; optionLabels?: Record<string,string>; optionDescriptions?: Record<string,string>; description?: string; autoComplete?: string; maxLength?: number
  when?: [string, string | string[]]; whenAll?: [string,string][]; rowFields?: IntakeField[]; minRows?: number; maxRows?: number; min?: number; max?: number
}
const yesNo = ['是','否']
const question = (name: string, label: string): IntakeField => ({ name, label, type: 'toggle', options: yesNo })
const detail = (name: string, label: string, dependsOn: string): IntakeField => ({ name, label, type: 'textarea', required: true, when: [dependsOn,'是'] })
export const medicationRowFields: IntakeField[] = [
  { name:'name',label:'藥物／中草藥／保健品名稱',required:true,maxLength:160 },{name:'dosage',label:'劑量',maxLength:100},
  {name:'frequency',label:'使用頻率',maxLength:100},{name:'route',label:'使用途徑',type:'select',options:['口服','外用','吸入','注射','其他']},
  {name:'reason',label:'使用原因',maxLength:500},{name:'prescriber',label:'開立醫療人員',maxLength:160},
]
export const allergyRowFields: IntakeField[] = [
  {name:'name',label:'過敏物質名稱',required:true,maxLength:160},{name:'reaction',label:'過敏反應',maxLength:500},
  {name:'severity',label:'嚴重程度',type:'select',options:['輕微','中等','嚴重','不詳']},{name:'notes',label:'補充說明',maxLength:500},
]
export const concernRowFields: IntakeField[] = [
  {name:'title',label:'健康問題',required:true,maxLength:500},{name:'priority',label:'問題類別',type:'select',required:true,options:['主要','次要']},
  {name:'onsetDate',label:'症狀開始日期',type:'date'},{name:'duration',label:'症狀持續時間',maxLength:160},
  {name:'hasPain',label:'是否有疼痛',type:'toggle',options:yesNo},{name:'painLevel',label:'疼痛程度（0 至 10）',type:'number',min:0,max:10,when:['hasPain','是']},
  {name:'frequency',label:'症狀發生頻率',type:'select',options:['持續發生','經常發生','偶爾發生','間歇發生','不適用']},
  {name:'aggravating',label:'加重因素',maxLength:500},{name:'relieving',label:'緩解因素',maxLength:500},
  {name:'previousTreatments',label:'曾接受的處理或治療',maxLength:500},{name:'goals',label:'病人希望改善的目標',maxLength:1000},
]
export const intakeSteps: { title: string; description: string; fields: IntakeField[] }[] = [
 {title:'病人基本資料',description:'請填寫身分資料與溝通需求。性別及非必要資訊可不填寫。',fields:[
  {name:'firstName',label:'名字',required:true,maxLength:80,autoComplete:'given-name'},
  {name:'lastName',label:'姓氏',required:true,maxLength:80,autoComplete:'family-name'},
  {name:'middleName',label:'中間名',maxLength:80,autoComplete:'additional-name'},
  {name:'preferredName',label:'偏好稱呼',maxLength:80},
  {name:'dateOfBirth',label:'出生日期',type:'date',required:true,autoComplete:'bday'},
  {name:'gender',label:'性別（如與照護相關）',type:'select',options:['女性','男性','非二元性別','其他','不願透露']},
  {name:'preferredLanguage',label:'偏好語言',maxLength:80},question('interpreterNeeded','是否需要口譯'),
  {name:'referralSource',label:'轉介來源',maxLength:300},
  {name:'guardianName',label:'家長／法定監護人姓名（未成年病人）',required:true,whenMinor:true,maxLength:160},
  {name:'guardianRelationship',label:'監護人與病人的關係',required:true,whenMinor:true,maxLength:160},
  {name:'guardianPhone',label:'監護人電話',type:'tel',required:true,whenMinor:true,maxLength:40},
  {name:'guardianAuthority',label:'監護身分與權限依據（診所尚未核實）',required:true,whenMinor:true,maxLength:1000},
  {...question('hasRepresentative','是否另有獲授權代表')},
  {name:'representativeName',label:'獲授權代表姓名',required:true,when:['hasRepresentative','是'],maxLength:160},
  {name:'representativeAuthority',label:'代表關係、權限範圍與依據（待診所核實）',required:true,when:['hasRepresentative','是'],maxLength:1000},
 ]},
 {title:'聯絡資料',description:'目前支援美國電話與地址。電話顯示為 xxx-xxx-xxxx，儲存時會正規化為 10 位數字；不支援其他國際國碼。',fields:[
  {name:'phone',label:'行動電話',type:'tel',required:true,maxLength:40,autoComplete:'tel-national'},
  {name:'homePhone',label:'住家電話',type:'tel',maxLength:40},{name:'workPhone',label:'工作電話',type:'tel',maxLength:40},
  {name:'email',label:'電子郵件地址',type:'email',required:true,maxLength:254,autoComplete:'email'},
  {name:'address',label:'地址第一行',required:true,maxLength:240,autoComplete:'address-line1'},
  {name:'addressLine2',label:'地址第二行（公寓／樓層）',maxLength:240,autoComplete:'address-line2'},
  {name:'city',label:'城市',required:true,maxLength:120,autoComplete:'address-level2'},
  {name:'state',label:'州／地區縮寫',type:'select',required:true,options:usStates,autoComplete:'address-level1'},
  {name:'postalCode',label:'郵遞區號',required:true,maxLength:10,autoComplete:'postal-code'},
  {name:'country',label:'國家',type:'select',required:true,options:['美國'],autoComplete:'country-name'},
  {name:'contactMethod',label:'偏好聯絡方式',type:'select',options:['電話','電子郵件','簡訊']},question('textPermission','是否允許傳送簡訊'),
 ]},
 {title:'緊急聯絡人',description:'緊急聯絡人不會因此自動成為醫療決策代理人，也不代表獲授權接收全部病人資料。',fields:[
  {name:'emergencyFirstName',label:'聯絡人名字',required:true,maxLength:80},
  {name:'emergencyLastName',label:'聯絡人姓氏',required:true,maxLength:80},
  {name:'emergencyRelationship',label:'與病人的關係',required:true,maxLength:80},
  {name:'emergencyContactPhone',label:'主要電話',type:'tel',required:true,maxLength:40},
  {name:'emergencyAlternatePhone',label:'備用電話',type:'tel',maxLength:40},
  {name:'emergencyContactEmail',label:'聯絡人電子郵件',type:'email',maxLength:254},
  {...question('emergencyPermission','是否允許於緊急情況聯絡'),required:true},
 ]},
 {title:'病史',description:'請依個人所知填寫；未作答不會視為沒有病史。選擇「是」時請提供簡要說明。',fields:[
  question('hasSurgeries','是否曾接受手術'),detail('surgeries','手術與大約日期','hasSurgeries'),
  question('hasHospitalizations','是否曾住院'),detail('hospitalizations','住院原因與大約日期','hasHospitalizations'),
  question('hasChronicConditions','是否有慢性疾病'),detail('medicalHistory','過去及目前的慢性疾病','hasChronicConditions'),
  question('previousAcupuncture','是否曾接受針灸'),detail('acupunctureHistory','針灸經驗與相關反應','previousAcupuncture'),
  question('previousTcm','是否曾接受中醫照護'),detail('tcmHistory','過往中醫照護經驗','previousTcm'),
  question('hasFamilyHistory','是否有相關家族病史'),detail('familyHistory','相關家族病史','hasFamilyHistory'),
  {name:'primaryProvider',label:'主要照護醫師／診所',maxLength:300},
  {name:'providerPhone',label:'主要照護醫師／診所電話',type:'tel',maxLength:40},
  {name:'pregnancyStatus',label:'懷孕狀況（如適用）',type:'select',options:['不適用','未懷孕','已懷孕','可能懷孕','希望與醫療人員面談']},
 ]},
 {title:'用藥與過敏紀錄',description:'請包含處方藥、非處方藥、中草藥及保健品。資料為病人自述，尚未經醫療人員核實。',fields:[
  {name:'medicationStatus',label:'目前是否使用藥物或保健品',type:'select',required:true,options:['有使用','未使用','不詳／不確定']},
  {name:'medications',label:'用藥項目',type:'repeatable',rowFields:medicationRowFields,maxLength:30000,maxRows:20,minRows:1,when:['medicationStatus','有使用']},
  {name:'allergyStatus',label:'過敏狀況',type:'select',required:true,options:['有過敏','無已知藥物過敏','無已知過敏','不詳／不確定']},
  {name:'allergies',label:'過敏項目',type:'repeatable',rowFields:allergyRowFields,maxLength:30000,maxRows:20,when:['allergyStatus',['有過敏','無已知藥物過敏']]},
 ]},
 {title:'目前健康問題',description:'可新增多項健康問題，請標示一項主要問題；其他補充資訊可不填寫。',fields:[
  {name:'majorComplaints',label:'健康問題',type:'repeatable',required:true,minRows:1,maxRows:10,maxLength:60000,rowFields:concernRowFields},
 ]},
 {title:'生活習慣與社會背景',description:'以下問題皆可略過。請選擇最符合您目前或過往情況的答案。',fields:[
  {name:'occupation',label:'職業',maxLength:300},
  {name:'exercise',label:'活動程度',type:'toggle',options:['sedentary','light','moderate','high','very_high','unknown_prefer_not'],optionLabels:{sedentary:'久坐',light:'輕度',moderate:'中度',high:'高度',very_high:'非常高度',unknown_prefer_not:'不確定／不願回答'},optionDescriptions:{sedentary:'多數時間坐著，較少活動',light:'偶爾步行或做輕度家務',moderate:'規律步行、騎車、跳舞等',high:'經常跑步、游泳或劇烈運動',very_high:'體力需求高的工作或長時間劇烈活動'}},
  {name:'exerciseDuration',label:'每週運動時間',type:'toggle',options:['almost_none','under_30','30_89','90_149','150_299','300_plus'],optionLabels:{almost_none:'幾乎沒有',under_30:'少於 30 分鐘','30_89':'30–89 分鐘','90_149':'90–149 分鐘','150_299':'150–299 分鐘','300_plus':'300 分鐘以上'}},
  {name:'sleep',label:'睡眠品質',type:'toggle',options:['very_good','good','fair','poor','very_poor','prefer_not'],optionLabels:{very_good:'非常好',good:'好',fair:'普通',poor:'差',very_poor:'非常差',prefer_not:'不願回答'}},
  {name:'sleepDuration',label:'平均每晚睡眠時間',type:'toggle',options:['under_5','5_6','6_7','7_8','8_9','over_9'],optionLabels:{under_5:'少於 5 小時','5_6':'5–6 小時','6_7':'6–7 小時','7_8':'7–8 小時','8_9':'8–9 小時',over_9:'超過 9 小時'}},
  {name:'diet',label:'飲食型態',type:'toggle',options:['omnivore','pescatarian','vegetarian','lacto_vegetarian','vegan','buddhist_vegetarian','other'],optionLabels:{omnivore:'雜食（肉類與蔬菜）',pescatarian:'魚素（吃魚，不吃其他肉類）',vegetarian:'素食（不吃肉，可吃蛋奶）',lacto_vegetarian:'奶素（不吃肉和蛋，可吃奶類）',vegan:'純素（不吃任何動物性食物）',buddhist_vegetarian:'佛教素食',other:'其他'}},
  {name:'dietOther',label:'請簡短說明其他飲食型態',when:['diet','other'],maxLength:300},
  {name:'caffeine',label:'您通常每天喝幾杯含咖啡因飲品？',type:'toggle',description:'請將咖啡、含咖啡因的茶及能量飲料一併計入。',options:['none','1_cup','2_cups','3_cups','4_cups','5_plus_cups'],optionLabels:{none:'不喝','1_cup':'每天 1 杯','2_cups':'每天 2 杯','3_cups':'每天 3 杯','4_cups':'每天 4 杯','5_plus_cups':'每天 5 杯以上'}},
  {name:'alcohol',label:'目前飲酒情況',type:'toggle',options:['never','former','occasional','weekly','daily','prefer_not'],optionLabels:{never:'從不飲酒',former:'曾經飲酒，已停止',occasional:'偶爾飲酒',weekly:'每週飲酒',daily:'每天飲酒',prefer_not:'不願回答'}},
  {name:'alcoholFrequency',label:'飲酒頻率',type:'toggle',when:['alcohol',['occasional','weekly','daily']],options:['less_than_weekly','1_2_days','3_4_days','5_7_days'],optionLabels:{less_than_weekly:'每週少於 1 天','1_2_days':'每週 1–2 天','3_4_days':'每週 3–4 天','5_7_days':'每週 5–7 天'}},
  {name:'alcoholQuantity',label:'每次飲酒通常喝多少？',type:'toggle',description:'一份美國標準飲品約含 14 克純酒精，例如 12 oz 啤酒、5 oz 葡萄酒或 1.5 oz 烈酒。',when:['alcohol',['occasional','weekly','daily']],options:['one','1_2','3_4','5_plus','unknown'],optionLabels:{one:'1 杯','1_2':'1–2 杯','3_4':'3–4 杯','5_plus':'5 杯以上',unknown:'不確定'}},
  {name:'tobacco',label:'菸草使用情況',type:'toggle',options:['never','former','current','occasional','prefer_not'],optionLabels:{never:'從未使用',former:'曾經使用，已戒除',current:'目前使用',occasional:'偶爾使用',prefer_not:'不願回答'}},
  {name:'tobaccoTypes',label:'曾使用或目前使用的菸草類型（可複選）',type:'multiCheckbox',when:['tobacco',['former','current','occasional']],options:['cigarettes','cigars','vaping','smokeless','other'],optionLabels:{cigarettes:'香菸',cigars:'雪茄',vaping:'電子菸／吸電子煙',smokeless:'無煙菸草',other:'其他'}},
  {name:'tobaccoDailyAmount',label:'目前每日使用量',type:'select',when:['tobacco',['current','occasional']],options:['1_5','6_10','11_20','over_20','not_daily'],optionLabels:{'1_5':'每天 1–5 支香菸','6_10':'每天 6–10 支香菸','11_20':'每天 11–20 支香菸',over_20:'每天超過 20 支香菸',not_daily:'非每日／不固定'}},
  {name:'tobaccoDuration',label:'使用年數',type:'select',when:['tobacco',['former','current','occasional']],options:['under_1','1_5','6_10','11_20','over_20','unknown'],optionLabels:{under_1:'少於 1 年','1_5':'1–5 年','6_10':'6–10 年','11_20':'11–20 年',over_20:'超過 20 年',unknown:'不確定'}},
  {name:'tobaccoQuitDate',label:'戒除日期（如記得）',type:'date',when:['tobacco','former']},
  {name:'secondhandSmoke',label:'您是否經常接觸二手菸？',type:'toggle',options:['yes','no','unsure','prefer_not'],optionLabels:{yes:'是',no:'否',unsure:'不確定',prefer_not:'不願回答'}},
  {name:'stress',label:'壓力程度',type:'toggle',options:['very_low','low','moderate','high','very_high','prefer_not'],optionLabels:{very_low:'非常低',low:'低',moderate:'中等',high:'高',very_high:'非常高',prefer_not:'不願回答'}},
 ]},
 {title:'保險與醫療提供者資料',description:'病人表示有保險不代表保障範圍或資格已經核實。保險查核狀態由診所另行管理。',fields:[
  {name:'insuranceStatus',label:'本次是否使用保險',type:'toggle',required:true,options:['有保險','自費／無保險']},
  {name:'insuranceProvider',label:'保險公司',required:true,when:['insuranceStatus','有保險'],maxLength:300},
  {name:'memberId',label:'會員編號／保單號碼',required:true,when:['insuranceStatus','有保險'],maxLength:120},
  {name:'groupNumber',label:'團體保險編號',when:['insuranceStatus','有保險'],maxLength:120},
  {name:'policyholder',label:'保單持有人姓名',required:true,when:['insuranceStatus','有保險'],maxLength:160},
  {name:'subscriberDateOfBirth',label:'保單持有人出生日期',type:'date',required:true,when:['insuranceStatus','有保險']},
  {name:'subscriberRelationship',label:'病人與保單持有人的關係',type:'select',required:true,options:['本人','配偶','子女','其他'],when:['insuranceStatus','有保險']},
  {name:'insurancePhone',label:'保險公司電話',type:'tel',when:['insuranceStatus','有保險'],maxLength:40},
  {...question('hasSecondaryInsurance','是否有第二保險'),when:['insuranceStatus','有保險']},
  {name:'secondaryInsurance',label:'第二保險公司與保單資料',type:'textarea',whenAll:[['insuranceStatus','有保險'],['hasSecondaryInsurance','是']],maxLength:2000},
 ]},
 {title:'同意與隱私確認',description:'先檢閱各區資料再送出。正式同意須使用診所核准的文件；尚未提供文件的項目不會記錄為已同意。',fields:[
  {name:'consents',label:'各項文件與同意狀態',type:'consents',maxLength:10000},
  {name:'informationConfirmed',label:'本人確認填寫資料在本人所知範圍內正確',type:'checkbox',required:true},
  {name:'signatureName',label:'資料確認人（病人或獲授權代理人）姓名',required:true,maxLength:160},
  {name:'signatureDate',label:'資料確認日期',type:'date',required:true},
  {name:'representativeRelationship',label:'與病人的關係（代理人填寫）',maxLength:160},
 ]},
]
// Legacy questions are read-only definitions, not duplicate questions in the new form.
export const legacyIntakeFields: Record<number, IntakeField[]> = {
  2:[{name:'emergencyContact',label:'緊急聯絡人姓名（舊版）'}],
  5:[{name:'onsetDate',label:'症狀開始日期（舊版）'},{name:'symptomFrequency',label:'症狀頻率（舊版）'},{name:'symptomTriggers',label:'症狀影響因素（舊版）'},{name:'healthGoals',label:'健康目標（舊版）'}],
  6:[{name:'substanceUse',label:'物質使用情形（舊版）'}],
  8:[{name:'privacyAcknowledged',label:'隱私資料聲明確認（舊版，非正式文件同意）',type:'checkbox'}],
}
export const allIntakeFields = [...intakeSteps.flatMap(step=>step.fields), ...Object.values(legacyIntakeFields).flat()]
export function isMinor(dateOfBirth:string,today=new Date().toLocaleDateString('en-CA')) {
 if(!/^\d{4}-\d{2}-\d{2}$/.test(dateOfBirth)||Number.isNaN(Date.parse(dateOfBirth))||dateOfBirth>today)return false
 const age=Number(today.slice(0,4))-Number(dateOfBirth.slice(0,4))-(today.slice(5)<dateOfBirth.slice(5)?1:0)
 return age<18
}
export function fieldIsVisible(field: IntakeField, values: Record<string,string>): boolean {
  if(field.whenMinor&&!isMinor(values.dateOfBirth||''))return false
  if (field.whenAll && !field.whenAll.every(([name,value])=>values[name]===value)) return false
  if (!field.when) return true
  const expected = field.when[1]
  return Array.isArray(expected) ? expected.includes(values[field.when[0]]) : values[field.when[0]] === expected
}
/** Missing or unfamiliar historical control answers cannot establish inapplicability. */
export function intakeFieldApplicability(field: IntakeField, values: Record<string,string>, today=new Date().toLocaleDateString('en-CA')): 'applicable' | 'inactive' | 'unknown' {
  if(field.whenMinor){if(!values.dateOfBirth)return 'unknown';return isMinor(values.dateOfBirth,today)?'applicable':'inactive'}
  const conditions: [string,string | string[]][] = [...(field.whenAll || []), ...(field.when ? [field.when] : [])]
  let unknown = false
  for (const [name, expected] of conditions) {
    let actual = values[name]
    // Display-only aliases: never rewrite previously stored identifiers.
    if (name === 'insuranceStatus') actual = ({Insured:'有保險','Self-pay / no insurance':'自費／無保險'} as Record<string,string>)[actual] || actual
    if ((Array.isArray(expected) ? expected : [expected]).includes(actual)) continue
    const control = allIntakeFields.flatMap(item=>[item,...(item.rowFields || [])]).find(item=>item.name===name)
    if (actual && control?.options?.includes(actual)) return 'inactive'
    unknown = true
  }
  return unknown ? 'unknown' : 'applicable'
}
export function readIntakeRows(value: string): Record<string,string>[] | null {
  try { const parsed: unknown = JSON.parse(value); return Array.isArray(parsed) && parsed.every(row=>row && typeof row==='object' && !Array.isArray(row) && Object.values(row).every(v=>typeof v==='string')) ? parsed as Record<string,string>[] : null } catch { return null }
}
function validateFields(fields: IntakeField[], values: Record<string,string>, today: string, prefix = ''): Record<string,string> {
  const errors: Record<string,string> = {}
  for (const field of fields) {
    if (field.whenMinor ? !isMinor(values.dateOfBirth||'',today) : !fieldIsVisible(field,values)) continue
    const value = (values[field.name] || '').trim(), key=prefix+field.name
    if (field.required && !value) {errors[key]=field.type==='checkbox'?'請勾選確認此聲明。':'此欄位為必填。';continue}
    if (field.type==='repeatable') {
      const rows = value ? readIntakeRows(value) : []
      if (!rows || rows.length>(field.maxRows||20)) {errors[key]='請提供有效的項目清單。';continue}
      if (rows.length<(field.minRows||0) || (field.name==='allergies' && values.allergyStatus==='有過敏' && !rows.length)) errors[key]='請至少新增一項。'
      rows.forEach((row,index)=>Object.assign(errors,validateFields(field.rowFields||[],row,today,`${key}.${index}.`)))
      if(field.name==='majorComplaints' && rows.length && rows.filter(row=>row.priority==='主要').length!==1)errors[key]='請標示一項主要健康問題。'
    }
    if(field.type==='multiCheckbox'){
      if(value){
        let validSelection = false
        try{
          const selected:unknown=JSON.parse(value)
          validSelection=Array.isArray(selected)&&selected.every(item=>typeof item==='string'&&field.options?.includes(item))&&new Set(selected).size===selected.length
        }catch{validSelection=field.options?.includes(value)||false}
        if(!validSelection)errors[key]='請只選擇有效的項目。'
      }
      continue
    }
    if(!value)continue
    if(value.length>(field.maxLength||2000))errors[key]=`請輸入 ${field.maxLength||2000} 個字元以內。`
    if(field.options&&!field.options.includes(value))errors[key]='請選擇有效的選項。'
    if(field.type==='checkbox'&&value!=='true')errors[key]='請勾選確認此聲明。'
    if(field.type==='email'&&!patientEmailSchema.safeParse(value).success)errors[key]='請輸入有效的電子郵件地址。'
    if(field.type==='tel'&&!usPhoneSchema.safeParse(value).success)errors[key]='請輸入有效的美國電話號碼（10 位數字，可加國碼 +1）。目前不支援其他國際電話。'
    if(field.type==='date'&&(!/^\d{4}-\d{2}-\d{2}$/.test(value)||Number.isNaN(Date.parse(value))||new Date(value).toISOString().slice(0,10)!==value||value>today))errors[key]='請輸入有效日期，且不得晚於今天。'
    if(field.type==='number'&&(!/^\d+$/.test(value)||Number(value)<(field.min??0)||Number(value)>(field.max??Number.MAX_SAFE_INTEGER)))errors[key]=`請輸入 ${field.min??0} 至 ${field.max} 的整數。`
    if(field.type==='consents'&&!readConsentRecords(value))errors[key]='文件尚未提供，不能將項目標示為已同意。請重新選擇待確認、拒絕或不適用。'
  }
  return errors
}
export function validateIntakeStep(step:number,values:Record<string,string>,today=new Date().toLocaleDateString('en-CA')) {
  const errors=validateFields(intakeSteps[step].fields,values,today)
  if(step===1){if(values.postalCode&&!usZipSchema.safeParse(values.postalCode).success)errors.postalCode='請輸入 5 位郵遞區號或 ZIP+4（例如 90001-1234）。';if(values.contactMethod==='簡訊'&&values.textPermission!=='是')errors.textPermission='選擇簡訊聯絡前，請確認允許傳送簡訊。'}
  return errors
}
export function normalizeIntakeAnswers(values:Record<string,string>):Record<string,string> {
 const result=Object.fromEntries(allIntakeFields.filter(field=>Object.prototype.hasOwnProperty.call(values,field.name)).map(field=>[field.name,(values[field.name]||'').trim()]))
 for(const field of allIntakeFields)if(field.type==='tel'&&result[field.name]&&usPhoneSchema.safeParse(result[field.name]).success)result[field.name]=normalizeUsPhone(result[field.name])
 return result
}
export function finalizeConsentAnswers(values:Record<string,string>,submittedAt:string):Record<string,string> {
 const records=readConsentRecords(values.consents||'')
 return {...values,consents:JSON.stringify(createConsentRecords(Object.fromEntries((records||[]).map(record=>[record.kind,record.status])),submittedAt))}
}
export function makeIntakeSubmission(values:Record<string,string>) {
 const intake=normalizeIntakeAnswers(values)
 const profileNames=['firstName','lastName','middleName','dateOfBirth','gender','preferredLanguage','phone','email','address','addressLine2','city','state','postalCode','country','emergencyRelationship','emergencyContactPhone','emergencyContactEmail']
 return {...Object.fromEntries(profileNames.map(name=>[name,intake[name]||''])),emergencyContact:[intake.emergencyFirstName,intake.emergencyLastName].filter(Boolean).join(' '),requireCompleteProfile:true,intakeFormRevision:2,intake}
}
