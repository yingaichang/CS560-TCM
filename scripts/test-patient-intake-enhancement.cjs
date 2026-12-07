const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),ts=require('typescript'),React=require('react')
const {renderToStaticMarkup}=require('react-dom/server')
function loader(overrides={}){
 const cache=new Map()
 function load(file){file=path.resolve(file);if(cache.has(file))return cache.get(file).exports;const m={exports:{}};cache.set(file,m)
  const code=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2020,esModuleInterop:true}}).outputText
  new Function('require','module','exports',code)(name=>{if(Object.hasOwn(overrides,name))return overrides[name];if(name.startsWith('@/')||name.startsWith('.')){const base=name.startsWith('@/')?path.resolve('src',name.slice(2)):path.resolve(path.dirname(file),name);const found=[base,base+'.ts',base+'.tsx'].find(p=>fs.existsSync(p)&&fs.statSync(p).isFile());if(found)return load(found)}return require(name)},m,m.exports)
  return m.exports
 }return load
}
const load=loader(),schema=load('src/lib/ehr/patientIntakeForm.ts'),contact=load('src/lib/ehr/patientContact.ts'),consents=load('src/lib/ehr/patientConsents.ts')
const {intakeSteps,validateIntakeStep,makeIntakeSubmission,readIntakeRows}=schema
const values=require('./patient-intake-fixtures.cjs')(schema,consents)
const Readback=load('src/components/admin/PatientIntakeReadback.tsx').default
const Fields=load('src/components/admin/PatientIntakeFields.tsx').default
const today='2026-11-26'
function nodes(tree,predicate){if(Array.isArray(tree))return tree.flatMap(item=>nodes(item,predicate));if(!tree||typeof tree!=='object')return [];return [...(predicate(tree)?[tree]:[]),...nodes(tree.props?.children,predicate)]}
function rendered(fields,answers){return renderToStaticMarkup(React.createElement(Fields,{fields,values:answers,errors:{},today,onChange(){}}))}
function frontendTests(){
 for(let step=0;step<9;step++)assert.deepEqual(validateIntakeStep(step,values,today),{})
 const phones=intakeSteps.flatMap((section,step)=>section.fields.filter(f=>f.type==='tel'&&!f.whenMinor).map(field=>({field,step})))
 assert.equal(phones.length,7)
 for(const {field,step} of phones){
  for(const value of ['2025550100','202-555-0100','(202) 555-0100','+1 (202) 555-0100','12025550100'])assert.equal(validateIntakeStep(step,{...values,[field.name]:value},today)[field.name],undefined)
  for(const value of ['123','202555010000','+44 20 7555 0100','+4422555010','202+5550100','202-155-0100'])assert.ok(validateIntakeStep(step,{...values,[field.name]:value},today)[field.name],field.name+' rejects '+value)
  assert.equal(makeIntakeSubmission({...values,[field.name]:'+1 (202) 555-0100'}).intake[field.name],'2025550100')
 }
 assert.equal(contact.formatUsPhone('2025550100'),'202-555-0100')
 // Formatting is a UI blur operation, not permission to erase an invalid country prefix.
 for(const invalid of ['+4422555010','202+5550100','202-155-0100']){
  assert.equal(contact.formatUsPhone(invalid),invalid)
  let blurredValue=invalid
  const tree=Fields({fields:[intakeSteps[1].fields.find(field=>field.name==='phone')],values:{phone:invalid},errors:{},today,onChange:(_name,value)=>blurredValue=value})
  nodes(tree,node=>node.type==='input'&&node.props.name==='phone')[0].props.onBlur()
  assert.equal(blurredValue,invalid)
  assert.ok(validateIntakeStep(1,{...values,phone:blurredValue},today).phone)
 }
 for(const valid of ['2025550100','+1 (202) 555-0100','12025550100'])assert.equal(contact.formatUsPhone(valid),'202-555-0100')
 for(const zip of ['90001','90001-1234'])assert.equal(validateIntakeStep(1,{...values,postalCode:zip},today).postalCode,undefined)
 for(const zip of ['9000','900011','90001-123','90001-12345','ABCDE'])assert.ok(validateIntakeStep(1,{...values,postalCode:zip},today).postalCode)
 assert.ok(validateIntakeStep(1,{...values,state:'California'},today).state)
 for(const state of contact.usStates)assert.equal(validateIntakeStep(1,{...values,state},today).state,undefined)
 for(const field of ['emergencyFirstName','emergencyLastName'])assert.ok(validateIntakeStep(2,{...values,[field]:''},today)[field])
 assert.equal(makeIntakeSubmission(values).emergencyContact,[values.emergencyFirstName,values.emergencyLastName].join(' '))
 assert.ok(validateIntakeStep(1,{...values,contactMethod:'簡訊',textPermission:'否'},today).textPermission)
 assert.ok(validateIntakeStep(3,{...values,hasSurgeries:'是',surgeries:''},today).surgeries)
 assert.deepEqual(validateIntakeStep(3,{},today),{})
 assert.deepEqual(validateIntakeStep(6,{},today),{})
 const noInsurance={...values,insuranceStatus:'自費／無保險',insuranceProvider:'',memberId:'',policyholder:'',subscriberDateOfBirth:'',subscriberRelationship:''}
 assert.deepEqual(validateIntakeStep(7,noInsurance,today),{})
 for(const field of ['insuranceProvider','memberId','policyholder','subscriberDateOfBirth','subscriberRelationship'])assert.ok(validateIntakeStep(7,{...values,[field]:''},today)[field])
 const yesHtml=rendered(intakeSteps[7].fields,values),noHtml=rendered(intakeSteps[7].fields,noInsurance)
 assert.ok(yesHtml.includes('name="insuranceProvider"'));assert.ok(!noHtml.includes('name="insuranceProvider"'));assert.ok(!noHtml.includes('name="secondaryInsurance"'))
 const emptyAllergy={...values,allergyStatus:'有過敏',allergies:'[]'}
 assert.ok(validateIntakeStep(4,emptyAllergy,today).allergies)
 assert.ok(validateIntakeStep(4,{...values,allergyStatus:''},today).allergyStatus)
 for(const status of ['無已知藥物過敏','無已知過敏','不詳／不確定'])assert.equal(validateIntakeStep(4,{...values,allergyStatus:status,allergies:'[]'},today).allergies,undefined)
 const controls={...values}
 for(const name of ['medications','allergies','majorComplaints']){
  const field=intakeSteps.flatMap(step=>step.fields).find(f=>f.name===name)
  const tree=Fields({fields:[field],values:controls,errors:{},today,onChange:(key,value)=>controls[key]=value})
  const add=nodes(tree,node=>node.type==='button'&&String(node.props.children).startsWith('新增'))[0]
  assert.ok(add);add.props.onClick();assert.equal(readIntakeRows(controls[name]).length,2)
  const next=Fields({fields:[field],values:controls,errors:{},today,onChange:(key,value)=>controls[key]=value})
  const remove=nodes(next,node=>node.type==='button'&&node.props.children==='移除此項')[1]
  remove.props.onClick();assert.equal(readIntakeRows(controls[name]).length,1)
 }
 const concern=readIntakeRows(values.majorComplaints)[0]
 assert.ok(validateIntakeStep(5,{...values,majorComplaints:JSON.stringify([{...concern,hasPain:'是',painLevel:'11'}])},today)['majorComplaints.0.painLevel'])
 assert.ok(validateIntakeStep(5,{...values,majorComplaints:JSON.stringify([concern,{...concern}])},today).majorComplaints)
 const pending=consents.createConsentRecords();pending[0].status='accepted'
 assert.ok(validateIntakeStep(8,{...values,consents:JSON.stringify(pending)},today).consents)
 const legacy=load('src/lib/ehr/patientIntakeReadback.ts').parsePatientIntake(JSON.stringify({form:'patient-intake',version:1,answers:{medications:'舊版用藥文字',allergies:'舊版過敏文字',onsetDate:'2000-01-01',privacyAcknowledged:'true',substanceUse:'舊版生活資料'}}))
 const html=renderToStaticMarkup(React.createElement(Readback,{intake:{id:'legacy',createdAt:'2026-01-01',answers:legacy}}))
 const historicalAnswers={medicalHistory:'舊版慢性病史',surgeries:'舊版手術史',familyHistory:'舊版家族病史',medications:'舊版用藥',allergies:'舊版過敏'}
 const legacyDetails=renderToStaticMarkup(React.createElement(Readback,{intake:{id:'historical',createdAt:'2026-01-01',answers:historicalAnswers},fields:Object.keys(historicalAnswers)}))
 for(const value of Object.values(historicalAnswers))assert.ok(legacyDetails.includes(value))
 assert.ok(!legacyDetails.includes('（目前不適用）'))
 assert.ok(!legacyDetails.includes('依目前選項不適用'))
 const explicitNo=renderToStaticMarkup(React.createElement(Readback,{intake:{id:'inactive',createdAt:'2026-01-01',answers:{...historicalAnswers,hasSurgeries:'否'}},fields:['surgeries']}))
 assert.ok(explicitNo.includes('依目前選項不適用'))
 assert.ok(html.includes('舊版用藥文字'));assert.ok(html.includes('舊版過敏文字'));assert.ok(html.includes('舊版生活資料'))
 console.log('PASS: all phone fields, U.S. states and ZIPs, split emergency names, conditional insurance/history, optional lifestyle, NKDA/NKA/unknown, repeatable add/remove controls, pain bounds, unavailable-document consent safety, legacy text readback.')
}
async function apiTests(){
 let created,writes=0
 const routes=loader({
  '@/lib/ehrAuthorization':{authorizeEhrRequest:async()=>({role:'clinic_staff',userId:'synthetic'})},
  '@/lib/auditLog':{writeAuditLog:async()=>{}},
  '@/lib/prisma':{prisma:{patient:{findFirst:async()=>({id:'synthetic',patientId:'SYN-TEST'})}}},
  '@/lib/softwareCommands':{CommandError:class extends Error{},runSoftwareCommand:async(scope,key,payload,operation)=>({duplicate:false,result:await operation({patient:{findMany:async()=>[],create:async input=>{created=input.data;writes++;return {id:'synthetic',patientId:'SYN-TEST'}}}})})},
 })
 const POST=routes('src/app/api/ehr/patients/route.ts').POST
 const submit=answers=>POST(new Request('http://localhost/api/ehr/patients',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(makeIntakeSubmission(answers))}))
 for(const {fields} of intakeSteps)for(const field of fields.filter(f=>f.type==='tel'&&!f.whenMinor)){
  const response=await submit({...values,[field.name]:'+44 20 7555 0100'});assert.equal(response.status,400);assert.ok((await response.json()).fieldErrors[field.name])
 }
 for(const field of ['email','emergencyContactEmail'])for(const email of ['a..b@example.com','invalid','a@b.c']){const result=await submit({...values,[field]:email});assert.equal(result.status,400);assert.ok((await result.json()).fieldErrors[field])}
 for(const invalid of [{state:'California'},{postalCode:'BAD'},{emergencyFirstName:''},{emergencyLastName:''},{insuranceProvider:''}])assert.equal((await submit({...values,...invalid})).status,400)
 assert.equal(writes,0)
 const multi={...values}
 for(const field of ['medications','allergies']){const row=readIntakeRows(values[field])[0];multi[field]=JSON.stringify([row,{...row,name:'第二項模擬'+field}])}
 const main=readIntakeRows(values.majorComplaints)[0];multi.majorComplaints=JSON.stringify([main,{...main,title:'第二項模擬健康問題',priority:'次要'}])
 Object.assign(multi,{phone:'+1 (202) 555-0100',emergencyContactPhone:'202-555-0100',addressLine2:'模擬第二行',gender:'',emergencyContactEmail:''})
 assert.equal((await submit(multi)).status,201)
 const saved=JSON.parse(created.intakes.create.additionalInformation)
 assert.equal(saved.version,1);assert.equal(saved.formRevision,2);assert.equal(saved.source,'patient_reported');assert.ok(saved.submittedAt)
 assert.equal(created.phone,'2025550100');assert.equal(created.profile.create.emergencyContactPhone,'2025550100');assert.equal(created.profile.create.addressLine2,'模擬第二行')
 for(const name of ['medications','allergies','majorComplaints'])assert.equal(readIntakeRows(saved.answers[name]).length,2)
 const records=JSON.parse(saved.answers.consents);assert.equal(records.length,5);for(const record of records){assert.equal(record.status,'pending');assert.equal(record.documentVersion,null);assert.equal(record.confirmationMethod,'not_confirmed');assert.equal(record.recordedAt,saved.submittedAt)}
 for(const relation of ['allergies','medications','encounters','treatments'])assert.equal(created[relation],undefined)
 const stale={...values,insuranceStatus:'自費／無保險',insuranceProvider:'保留的模擬公司',hasSurgeries:'否',surgeries:'保留的手術說明'}
 assert.equal((await submit(stale)).status,201)
 const retained=JSON.parse(created.intakes.create.additionalInformation)
 assert.equal(retained.answers.insuranceProvider,stale.insuranceProvider);assert.equal(retained.answers.surgeries,stale.surgeries)
 assert.ok(!created.medicalHistories.create.some(row=>row.details===stale.surgeries))
 const parsed=load('src/lib/ehr/patientIntakeReadback.ts').parsePatientIntake(JSON.stringify(retained))
 const html=renderToStaticMarkup(React.createElement(Readback,{intake:{id:'synthetic',createdAt:saved.submittedAt,answers:parsed}}))
 assert.ok(html.includes('保留的模擬公司'));assert.ok(html.includes('依目前選項不適用'));assert.ok(html.includes('不進行保障範圍或資格查核'))
 console.log('PASS: enhanced create API rejects all invalid phones/emails/address/name cases; normalizes phones; saves multiple entries, address line 2, source/time, five independent consent records; preserves inactive values and never creates clinical medication/allergy/treatment records (isolated database double).')
}
async function main(){frontendTests();await apiTests()}
main().catch(error=>{console.error(error);process.exitCode=1})
