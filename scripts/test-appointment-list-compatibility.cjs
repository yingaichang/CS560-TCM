const assert=require('node:assert/strict')
const fs=require('node:fs')
const ts=require('typescript')
const React=require('react')
const {renderToStaticMarkup}=require('react-dom/server')
const {Prisma}=require('@prisma/client')
function load(file,overrides={}) {
 const m={exports:{}}
 const code=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true,target:ts.ScriptTarget.ES2020}}).outputText
 new Function('require','module','exports',code)(name=>Object.hasOwn(overrides,name)?overrides[name]:require(name),m,m.exports)
 return m.exports
}
const compat=load('src/lib/appointmentReadCompatibility.ts')
function missing(column,code='P2022'){return new Prisma.PrismaClientKnownRequestError('Synthetic missing column',{code,clientVersion:'test',meta:{column}})}
const fixture={id:'synthetic-booking',name:'模擬預約',email:'synthetic@example.com',phone:'5551234567',doctorId:'synthetic-doctor',date:new Date('2026-11-26T00:00:00Z'),appointmentTime:'09:00',service:'針灸',message:null,status:'pending',createdAt:new Date(),updatedAt:new Date(),checkedIn:false,checkedInAt:null}
async function scenario(error,authorized=true,receiptError=null) {
 const calls=[],audits=[]
 const api=load('src/app/api/appointments/route.ts',{
  '@/lib/appointmentReadCompatibility':compat,
  '@/lib/ehrAuthorization':{authorizeEhrRequest:async()=>authorized?{userId:'synthetic',role:'clinic_staff'}:null},
  '@/lib/auditLog':{writeAuditLog:async entry=>audits.push(entry)},
  '@/lib/appointmentMail':{appointmentNotificationKey:(a,kind)=>a.id+':'+kind},
  '@/lib/softwareCommands':{CommandError:class extends Error{},lockSoftwareWrites:async()=>{}},
  '@/lib/prisma':{prisma:{appointment:{findMany:async query=>{calls.push(query);if(calls.length===1&&error)throw error;return [{...fixture,...(!query.select?{patientId:'synthetic-patient',patient:{id:'synthetic-patient',patientId:'SYN-001',firstName:'模擬',lastName:'病人'}}:{})}]}},auditWebhookReceipt:{findMany:async()=>{if(receiptError)throw receiptError;return [{id:fixture.id+':patient',provider:JSON.stringify({state:'accepted',attempts:1})}]}}}},
 })
 const previous=console.error;console.error=()=>{}
 try {const response=await api.GET(new Request('http://localhost/api/appointments?status=pending&date=2026-11-26&take=20&skip=40'));return {response,body:await response.json(),calls,audits}}finally{console.error=previous}
}
function render(rows,selected) {
 let cursor=0
 const Page=load('src/app/admin/appointments/page.tsx',{
  react:{...React,useState:initial=>{const i=cursor++;return [i===0?rows:i===8?selected:initial,()=>{}]},useEffect(){},useRef:initial=>({current:initial})},
  'next/link':{__esModule:true,default:({children,...props})=>React.createElement('a',props,children)},
 }).default
 return renderToStaticMarkup(Page())
}
async function main(){
 for(const column of ['main.Appointment.patientId','Appointment.patientId']) {
  const result=await scenario(missing(column));assert.equal(result.response.status,200);assert.equal(result.calls.length,2)
  assert.equal(result.calls[1].select.patientId,undefined);assert.equal(result.calls[1].include,undefined)
  assert.deepEqual(result.calls[1].where,result.calls[0].where);assert.equal(result.calls[1].skip,40);assert.equal(result.calls[1].take,20)
  assert.equal(result.body[0].patientLinkingAvailable,false);assert.equal(result.body[0].patient,null);assert.equal(result.body[0].patientId,null)
  assert.equal(result.body[0].notifications.patient.state,'accepted');assert.equal(result.audits.length,1)
  const html=render(result.body,result.body[0]);assert.ok(html.includes('目前資料庫尚未支援病人連結'));assert.ok(html.includes('暫時無法連結病人'))
  assert.match(html,/<select[^>]*id="appointment-patient-link"[^>]*disabled=""/)
 }
 const normal=await scenario();assert.equal(normal.response.status,200);assert.equal(normal.calls.length,1);assert.equal(normal.body[0].patient.patientId,'SYN-001')
 assert.ok(!render(normal.body,normal.body[0]).includes('暫時無法連結病人'))
 const missingTable=table=>new Prisma.PrismaClientKnownRequestError('Synthetic missing table',{code:'P2021',clientVersion:'test',meta:{modelName:'AuditWebhookReceipt',table}})
 const unavailable=await scenario(null,true,missingTable('main.AuditWebhookReceipt'))
 assert.equal(unavailable.response.status,200);assert.equal(unavailable.response.headers.get('X-Appointment-Notifications-Unavailable'),'true')
 assert.equal(unavailable.body[0].notifications,null);assert.equal(unavailable.audits.length,1)
 const unavailableHtml=render(unavailable.body,unavailable.body[0]);assert.ok(unavailableHtml.includes('資料庫缺少通知紀錄資料表'));assert.ok(!unavailableHtml.includes('查證後寄送／重試'))
 for(const error of [missingTable('main.OtherTable'),new Error('receipt query failed')]){const result=await scenario(null,true,error);assert.equal(result.response.status,500)}
 for(const error of [missing('main.Appointment.phone'),missing('main.Patient.patientId'),missing('main.Appointment.patientId','P2021'),new Error('network failed')]){const result=await scenario(error);assert.equal(result.response.status,500);assert.equal(result.calls.length,1)}
 const denied=await scenario(null,false);assert.equal(denied.response.status,403);assert.equal(denied.calls.length,0)
 console.log('PASS: legacy missing-patientId list recovery; modern patient links; filters, paging, notifications and audits preserved; unrelated errors remain errors; denied access; disabled legacy link control.')
}
main().catch(error=>{console.error(error);process.exitCode=1})
// Real Prisma queries against disposable SQLite fixtures; never touches the app DB.
async function testSqliteQueries() {
 const os=require('node:os'),path=require('node:path'),{createRequire}=require('node:module')
 const {DatabaseSync}=require('node:sqlite')
 const temporary=fs.mkdtempSync(path.join(os.tmpdir(),'appointment-read-compat-'))
 const generatedFile=path.resolve('node_modules/.prisma/client/index.js')
 const originalRequire=createRequire(generatedFile)
 const runtimeName=fs.readFileSync(generatedFile,'utf8').match(/require\('(@prisma\/client\/runtime\/(?:library|binary)\.js)'\)/)[1]
 const runtime=originalRequire('@prisma/client/runtime/library.js')
 const generated={exports:{}}
 const customRequire=name=>name===runtimeName?{...runtime,warnEnvConflicts:()=>{},getPrismaClient:config=>runtime.getPrismaClient({...config,generator:{...config.generator,config:{...config.generator.config,engineType:'library'}},relativeEnvPaths:{rootEnvPath:null,schemaEnvPath:null}})}:originalRequire(name)
 new Function('require','module','exports','__dirname','__filename',fs.readFileSync(generatedFile,'utf8'))(customRequire,generated,generated.exports,path.dirname(generatedFile),generatedFile)
 for(const modern of [false,true]) {
  const filename=path.join(temporary,modern?'modern.db':'legacy.db')
  const sqlite=new DatabaseSync(filename)
  sqlite.exec(`CREATE TABLE Appointment (id TEXT PRIMARY KEY, ${modern?'patientId TEXT,':''} name TEXT NOT NULL,email TEXT NOT NULL,phone TEXT NOT NULL,doctorId TEXT NOT NULL,date DATETIME NOT NULL,appointmentTime TEXT NOT NULL,service TEXT NOT NULL,message TEXT,status TEXT NOT NULL,createdAt DATETIME NOT NULL,updatedAt DATETIME NOT NULL,checkedIn BOOLEAN NOT NULL,checkedInAt DATETIME,ssnLast4 TEXT,verificationCode TEXT,verificationCodeExpiresAt DATETIME,verificationAttempts INTEGER NOT NULL DEFAULT 0,verifiedForCheckinAt DATETIME)`)
  const timestamp=new Date('2026-11-26T00:00:00Z').getTime()
  sqlite.prepare('INSERT INTO Appointment (id,name,email,phone,doctorId,date,appointmentTime,service,status,createdAt,updatedAt,checkedIn) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)').run('SYN-BOOKING','Synthetic','synthetic@example.com','5551234567','synthetic-doctor',timestamp,'09:00','Synthetic','pending',timestamp,timestamp,0)
  if(modern){sqlite.exec('CREATE TABLE Patient (id TEXT PRIMARY KEY,patientId TEXT NOT NULL,firstName TEXT NOT NULL,lastName TEXT NOT NULL); CREATE TABLE AuditWebhookReceipt (id TEXT PRIMARY KEY,provider TEXT NOT NULL,receivedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)');sqlite.prepare('INSERT INTO Patient VALUES (?,?,?,?)').run('SYN-PATIENT','SYN-001','Synthetic','Patient');sqlite.prepare('UPDATE Appointment SET patientId=? WHERE id=?').run('SYN-PATIENT','SYN-BOOKING')}
  sqlite.close()
  const prisma=new generated.exports.PrismaClient({datasourceUrl:'file:'+filename.split(path.sep).join('/'),log:[]})
  const api=load('src/app/api/appointments/route.ts',{
   '@/lib/appointmentReadCompatibility':compat,
   '@/lib/ehrAuthorization':{authorizeEhrRequest:async()=>({role:'clinic_staff',userId:'synthetic'})},
   '@/lib/auditLog':{writeAuditLog:async()=>{}},
   '@/lib/appointmentMail':{appointmentNotificationKey:(a,kind)=>a.id+':'+kind},
   '@/lib/softwareCommands':{CommandError:class extends Error{},lockSoftwareWrites:async()=>{}},
   '@/lib/prisma':{prisma:{appointment:prisma.appointment,auditWebhookReceipt:prisma.auditWebhookReceipt}},
  })
  const timeout=setTimeout(()=>{console.error('SQLite fixture query timed out');process.exit(1)},30000)
  try {
   const response=await api.GET(new Request('http://localhost/api/appointments?status=pending&take=10'))
   const rows=await response.json()
   assert.equal(response.status,200);assert.equal(rows.length,1);assert.equal(rows[0].id,'SYN-BOOKING')
   if(modern){assert.equal(rows[0].patient.patientId,'SYN-001');assert.equal(rows[0].notifications.patient.state,'not_attempted');assert.equal(response.headers.get('X-Appointment-Notifications-Unavailable'),null)}
   else {assert.equal(rows[0].patientLinkingAvailable,false);assert.equal(rows[0].patient,null);assert.equal(rows[0].notifications,null);assert.equal(response.headers.get('X-Appointment-Notifications-Unavailable'),'true')}
  } finally {await prisma.$disconnect();clearTimeout(timeout)}
  // Remove only the exact disposable fixture file created above.
  fs.unlinkSync(filename)
 }
 fs.rmdirSync(temporary)
 console.log('PASS: real Prisma list queries on disposable old-schema and modern-schema SQLite databases; no migrations or app-database writes.')
}
if(process.argv.includes('--sqlite')) testSqliteQueries().catch(error=>{console.error(error);process.exitCode=1})
