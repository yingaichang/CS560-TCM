// Synthetic answers only; no network or database access.
module.exports = function createAnswers(schema, consents) {
 function answer(field) {
  if(field.type==='repeatable')return JSON.stringify([Object.fromEntries((field.rowFields||[]).map(child=>[child.name,answer(child)]))])
  if(field.type==='consents')return JSON.stringify(consents.createConsentRecords())
  if(field.options)return field.options[0]
  if(field.type==='checkbox')return 'true'
  if(field.type==='date')return '2000-01-01'
  if(field.type==='email')return 'synthetic@example.com'
  if(field.type==='tel')return '2025550100'
  if(field.type==='number')return '3'
  return `模擬${field.name}`
 }
 const values=Object.fromEntries(schema.intakeSteps.flatMap(step=>step.fields).map(field=>[field.name,answer(field)]))
 Object.assign(values,{country:'美國',state:'CA',postalCode:'90001-1234',insuranceStatus:'有保險',medicationStatus:'有使用',allergyStatus:'有過敏',contactMethod:'電話',textPermission:'否'})
 return values
}
