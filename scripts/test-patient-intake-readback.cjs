const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const ts = require('typescript')
const React = require('react')
const { renderToStaticMarkup } = require('react-dom/server')

// Isolated route/component integration: database and authorization are doubles.
// This does not claim browser, real database, or real identity coverage.
function loader(overrides = {}) {
  const cache = new Map()
  function load(file) {
    file = path.resolve(file)
    if (cache.has(file)) return cache.get(file).exports
    const module = { exports: {} }; cache.set(file, module)
    const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true, target: ts.ScriptTarget.ES2020 } }).outputText
    function resolve(name) {
      if (Object.hasOwn(overrides, name)) return overrides[name]
      if (name.startsWith('@/') || name.startsWith('.')) {
        const base = name.startsWith('@/') ? path.resolve('src', name.slice(2)) : path.resolve(path.dirname(file), name)
        const found = [base, base + '.ts', base + '.tsx'].find(candidate => fs.existsSync(candidate) && fs.statSync(candidate).isFile())
        if (!found) throw new Error('Unresolved source import: '+name)
        return load(found)
      }
      return require(name)
    }
    new Function('require', 'module', 'exports', code)(resolve, module, module.exports)
    return module.exports
  }
  return load
}
const base = loader()
const { intakeSteps, validateIntakeStep, makeIntakeSubmission } = base('src/lib/ehr/patientIntakeForm.ts')
const { parsePatientIntake, readInitialIntake } = base('src/lib/ehr/patientIntakeReadback.ts')
const { patientEmailSchema } = base('src/lib/ehr/patientEmail.ts')
const { chineseText } = base('src/lib/chinese.ts')
const Readback = base('src/components/admin/PatientIntakeReadback.tsx').default
const envelope = answers => JSON.stringify({form:'patient-intake',version:1,answers})
const row = (id, additionalInformation, day = 1) => ({id,additionalInformation,createdAt:new Date(`2026-01-${String(day).padStart(2,'0')}T12:00:00Z`)})
const answers = require('./patient-intake-fixtures.cjs')(base('src/lib/ehr/patientIntakeForm.ts'), base('src/lib/ehr/patientConsents.ts'))
const medName='模擬中草藥',allergyName='模擬過敏原'
Object.assign(answers,{medications:JSON.stringify([{name:medName,dosage:'每日一次'}]),allergies:JSON.stringify([{name:allergyName,reaction:'模擬皮疹'}]),familyHistory:'模擬家族病史',insuranceProvider:'模擬保險公司',memberId:'SYN-POLICY-001',signatureName:'模擬簽署人',healthGoals:'<script>alert("synthetic")</script>'})

function testParsing() {
  assert.deepEqual(parsePatientIntake(envelope({medications:'歷史資料',unknown:'忽略'})),{medications:'歷史資料'})
  assert.deepEqual(parsePatientIntake(envelope({})),{})
  for(const value of [null,undefined,'','一般舊版備註','{broken','[]','null','42',JSON.stringify({form:'other',version:1,answers:{}}),JSON.stringify({form:'patient-intake',version:2,answers:{}}),JSON.stringify({form:'patient-intake',version:1,answers:[]}),envelope({allergies:4}),envelope({allergies:null})]) assert.equal(parsePatientIntake(value),null)
  const selected=readInitialIntake([row('broken','{'),row('original',envelope(answers),2),...Array.from({length:6},(_,i)=>row('recent-'+i,envelope({medications:'較新的問卷'}),i+3))])
  assert.equal(selected.initialIntake.id,'original')
  assert.equal(selected.initialIntake.answers.medications,answers.medications)
  assert.equal(readInitialIntake([]).initialIntakeStatus,'missing')
  assert.equal(readInitialIntake([row('empty',null)]).initialIntakeStatus,'missing')
  assert.equal(readInitialIntake([row('broken','{')]).initialIntakeStatus,'unreadable')
  const html=renderToStaticMarkup(React.createElement(Readback,{intake:selected.initialIntake}))
  for(const step of intakeSteps) assert.ok(html.includes(step.title))
  for(const value of [medName,allergyName,answers.familyHistory,answers.insuranceProvider,answers.memberId,answers.signatureName]) assert.ok(html.includes(value))
  assert.ok(html.includes('已確認'));assert.ok(!html.includes('>true<'))
  assert.ok(html.includes('病人自述，尚未經醫療人員核實'))
  assert.ok(html.includes('2026/1/2'))
  assert.ok(!html.includes('<script>'));assert.ok(html.includes('&lt;script&gt;'))
  assert.ok(renderToStaticMarkup(React.createElement(Readback,{status:'unreadable'})).includes('格式無法辨識'))
  assert.ok(renderToStaticMarkup(React.createElement(Readback,{})).includes('尚無可讀取'))
  assert.equal(chineseText('patient_reported'),'病人自述')
  console.log('PASS: safe JSON parsing, historical partial answers, unknown fields, original beyond latest five, all nine sections, multiline text, HTML escaping, consent and category translation.')
}

async function testRoutesAndScreens() {
  let createdData, storedPatient, sources=[], sourceQuery, writes=0, actor={role:'clinic_staff',userId:'synthetic-staff'}
  const patientId='synthetic-patient'
  const db={
    patient:{findFirst:async()=>storedPatient},
    patientIntake:{findMany:async query=>{sourceQuery=query;return sources}},
  }
  const routes=loader({
    '@/lib/ehrAuthorization':{authorizeEhrRequest:async()=>actor},
    '@/lib/prisma':{prisma:db},
    '@/lib/auditLog':{writeAuditLog:async()=>{}},
    '@/lib/softwareCommands':{CommandError:class extends Error{},runSoftwareCommand:async(scope,key,payload,callback)=>({duplicate:false,result:await callback({patient:{findMany:async()=>[],create:async input=>{
      writes++;createdData=input.data
      const {intakes,profile,...data}=createdData
      sources=[row('initial',intakes.create.additionalInformation)]
      storedPatient={...data,id:patientId,profile:profile.create,intakes:[],medications:[],allergies:[],familyHistories:[],medicalHistories:createdData.medicalHistories.create,symptoms:[],interviews:[],encounters:[],documents:[],womensHealth:null}
      return storedPatient
    }}})})},
  })
  const create=routes('src/app/api/ehr/patients/route.ts').POST
  const detail=routes('src/app/api/ehr/patients/[id]/route.ts').GET
  const profile=makeIntakeSubmission(answers)
  const request=payload=>new Request('http://localhost/api/ehr/patients',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)})
  for(const value of ['person@example.com','first.last+clinic@example.co.uk','a..b@example.com','missing-domain@','person@example','a@b.c']) {
    const valid=patientEmailSchema.safeParse(value).success
    for(const field of ['email','emergencyContactEmail']) {
      assert.equal(!validateIntakeStep(field==='email'?1:2,{...answers,[field]:value})[field],valid)
      const response=await create(request({...profile,[field]:value,requireCompleteProfile:true,intake:{...answers,[field]:value}}))
      assert.equal(response.status,valid?201:400)
      if(!valid) assert.equal((await response.json()).fieldErrors[field],'請輸入有效的電子郵件地址。')
    }
  }
  const result=await create(request({...profile,requireCompleteProfile:true,intake:answers}))
  assert.equal(result.status,201)
  for(const relation of ['medications','allergies','familyHistories','encounters','treatments']) assert.equal(createdData[relation],undefined)
  assert.equal(createdData.medicalHistories.create[0].category,'patient_reported')
  storedPatient.intakes=Array.from({length:5},(_,i)=>({id:'recent-'+i,majorComplaints:'較新的問卷',frequency:null,symptomChange:null,painIntensity:null,selections:[],diagnosticTests:[]}))
  sources.push(...Array.from({length:6},(_,i)=>row('later-'+i,envelope({medications:'較新的自述'}),i+2)))
  const get=()=>detail(new Request('http://localhost/api/ehr/patients/'+patientId),{params:Promise.resolve({id:patientId})})
  const payload=await (await get()).json()
  assert.equal(payload.patient.initialIntake.id,'initial')
  assert.equal(payload.patient.intakes.length,5)
  assert.equal(sourceQuery.where.patientId,patientId)
  assert.equal(sourceQuery.take,undefined)
  assert.deepEqual(sourceQuery.orderBy,[{createdAt:'asc'},{id:'asc'}])
  const storedAnswers=payload.patient.initialIntake.answers
  for(const [name,value] of Object.entries(answers))if(name!=='consents')assert.equal(storedAnswers[name],value)
  assert.equal(JSON.parse(storedAnswers.consents).length,5)
  const countBeforeRead=writes
  const patient={id:patientId,firstName:'模擬',lastName:'病人',patientId:'SYN-TEST',status:'Active',complaint:'模擬健康問題'}
  let tab='Intake'
  const ui=loader({
    react:{...React,useState:initial=>[tab,()=>{}]},
    'next/link':{__esModule:true,default:({children,...props})=>React.createElement('a',props,children)},
    './EncounterQueueScreen':{__esModule:true,default:()=>null},
    './WorkflowScreen':{__esModule:true,default:()=>null},
  })
  const Profile=ui('src/app/ehr/EhrScreens.tsx').PatientProfileScreen
  function render(record){return renderToStaticMarkup(Profile({patient,record}))}
  const record=payload.patient
  for(const [name,answer] of [['Intake',answers.insuranceProvider],['Medications',medName],['Allergies',allergyName],['Family History',answers.familyHistory]]) {
    tab=name;const html=render(record);assert.ok(html.includes(answer));assert.ok(html.includes('病人自述，尚未經醫療人員核實'))
  }
  record.medications=[{medication:{name:'既有藥物',category:'Western'},dosage:'1',active:true}]
  record.allergies=[{allergen:'既有過敏原'}]
  record.familyHistories=[{condition:'既有家族病史'}]
  for(const [name,existing] of [['Medications','既有藥物'],['Allergies','既有過敏原'],['Family History','既有家族病史']]){tab=name;assert.ok(render(record).includes(existing))}
  Object.assign(storedPatient,{medications:record.medications,allergies:record.allergies,familyHistories:record.familyHistories})
  tab='Medical History';assert.ok(render(record).includes('病人自述'));assert.ok(!render(record).includes('patient_reported'))
  for(const [source,status] of [[[], 'missing'],[[row('bad','{')],'unreadable'],[[row('old','舊版備註')],'unreadable']]) {
    sources=source;const oldPayload=await (await get()).json();assert.equal(oldPayload.patient.initialIntake,null);assert.equal(oldPayload.patient.initialIntakeStatus,status)
    tab='Intake';assert.ok(render(oldPayload.patient).includes(status==='missing'?'尚無可讀取':'格式無法辨識'))
    tab='Medications';assert.ok(render(oldPayload.patient).includes('既有藥物'))
  }
  assert.equal(writes,countBeforeRead)
  actor=null;assert.equal((await get()).status,403)
  console.log('PASS: isolated create→detail API→EHR sections round trip; shared email parity; old/malformed records; clinical records preserved; no clinical writes on read; denied access.')
}

async function testAdminTab() {
  const states=[],effects=[];let cursor=0,initialized=false
  const readback=readInitialIntake([row('original',envelope(answers))])
  const patient={patientId:'SYN-ADMIN',firstName:'模擬',lastName:'病人',profile:null,...readback}
  const originalFetch=global.fetch
  global.fetch=async()=>({ok:true,json:async()=>({patient})})
  const ui=loader({
    react:{...React,useState(initial){const i=cursor++;if(!(i in states))states[i]=initial;return [states[i],v=>states[i]=typeof v==='function'?v(states[i]):v]},useEffect(cb){if(!initialized)effects.push(cb)}},
    'next/navigation':{useParams:()=>({id:'synthetic'})},
    'next/link':{__esModule:true,default:({children,...props})=>React.createElement('a',props,children)},
  })
  const Page=ui('src/app/admin/patients/[id]/page.tsx').default
  const render=()=>{cursor=0;const tree=Page();initialized=true;return renderToStaticMarkup(tree)}
  try {
    render();effects.forEach(cb=>cb());await new Promise(resolve=>setImmediate(resolve))
    assert.ok(render().includes('初診資料'))
    states[0]='初診資料'
    const html=render();for(const section of intakeSteps)assert.ok(html.includes(section.title))
    assert.ok(html.includes(medName));assert.ok(html.includes(answers.insuranceProvider));assert.ok(html.includes(answers.signatureName))
    states[1]={...patient,initialIntake:null,initialIntakeStatus:'unreadable'};assert.ok(render().includes('格式無法辨識'))
    states[0]='總覽';assert.ok(render().includes('SYN-ADMIN'))
    console.log('PASS: admin detail fetch, original tabs, new full intake tab, and malformed JSON fallback (isolated effects/render).')
  } finally {global.fetch=originalFetch}
}
async function main(){testParsing();await testRoutesAndScreens();await testAdminTab()}
main().catch(error=>{console.error(error);process.exitCode=1})
