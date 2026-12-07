const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { randomUUID } = require('node:crypto')
const ts = require('typescript')
const { NextRequest } = require('next/server')
const { PrismaClient } = require('@prisma/client')
const renderScreen = require('./render-workflow-screen.cjs')

// Refuse every application database. The runner must supply an isolated network,
// fresh synthetic database and disposable working directory, with no real secrets.
const url = new URL(process.env.DATABASE_URL || 'http://invalid')
assert.equal(process.env.TCM_CONTACT_RECOVERY_TEST, '1')
assert.equal(url.protocol, 'postgresql:')
assert.equal(url.hostname, 'synthetic-db')
assert.equal(url.pathname, '/synthetic_connections')
const mode = process.argv[2]
assert.ok(['submit', 'read-after-restart', 'outage'].includes(mode))
const prisma = new PrismaClient({ datasourceUrl: url.href, log: [] })
const root = path.resolve(__dirname, '..')
const witnessPath = path.join(root, 'contact-recovery-witness.json')
const cache = new Map()
const cases = []
let role = 'admin'
let stage = 'initialization'

function load(relative) {
  if (cache.has(relative)) return cache.get(relative).exports
  const module = { exports: {} }
  cache.set(relative, module)
  const code = ts.transpileModule(fs.readFileSync(path.join(root, relative), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true, target: ts.ScriptTarget.ES2020 },
  }).outputText
  new Function('require', 'module', 'exports', 'process', 'console', code)(name => {
    if (name === 'server-only') return {}
    if (name === '@/lib/prisma') return { prisma }
    if (name === '@/lib/ehrAuthorization') return {
      authorizeEhrRequest: async allowed => role && allowed.includes(role)
        ? { role, userId: null, externalUserId: 'synthetic-recovery-admin', sessionId: 'synthetic-session' } : null,
    }
    if (name === 'nodemailer') return { createTransport() { throw new Error('External delivery is forbidden in this test') } }
    if (name.startsWith('@/')) return load('src/' + name.slice(2) + '.ts')
    if (name.startsWith('.')) return load(path.posix.join(path.posix.dirname(relative), name) + '.ts')
    return require(name)
  }, module, module.exports, { env: { NODE_ENV: 'test' } }, { log() {}, warn() {}, error() {} })
  return module.exports
}
const contacts = load('src/app/api/contact/route.ts')
const request = (body, key) => new NextRequest('http://synthetic.invalid/api/contact', {
  method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key }, body: JSON.stringify(body),
})
async function response(result, status) {
  assert.equal(result.status, status)
  return result.json()
}
async function test(id, fn) {
  stage = id
  await fn()
  cases.push({ id, passed: true, testedAt: new Date().toISOString() })
}
async function inbox() {
  return renderScreen('src/app/admin/contacts/page.tsx', 'default', {}, route => {
    assert.equal(route, '/api/contact')
    return contacts.GET()
  })
}
async function verifySaved(witness) {
  const saved = await prisma.contact.findUniqueOrThrow({ where: { submissionId: witness.submissionId } })
  assert.equal(saved.id, witness.recordId)
  assert.equal(saved.createdAt.toISOString(), witness.savedAt)
  assert.equal(saved.subject, witness.body.subject)
  assert.equal(saved.status, 'new')
  assert.equal(saved.emailDeliveryStatus, 'not_configured')
  assert.equal(await prisma.contact.count(), 1)
  const listed = await response(await contacts.GET(), 200)
  assert.equal(listed[0].id, saved.id)
  assert.equal(listed[0].createdAt, witness.savedAt)
  assert.ok((await inbox()).includes(witness.body.subject))
  assert.equal(await load('src/lib/auditLog.ts').verifyAuditChain(), true)
}
async function main() {
  if (mode === 'submit') {
    assert.equal(await prisma.contact.count(), 0)
    const witness = { submissionId: randomUUID(), body: { name: 'Fictional Recovery Test', email: 'recovery@example.test', subject: 'Synthetic contact recovery witness', message: 'Fictional information for disposable recovery verification only.' } }
    await test('invalid-input', async () => {
      await response(await contacts.POST(request({ name: 123 }, randomUUID())), 400)
      assert.equal(await prisma.contact.count(), 0)
    })
    await test('create-and-audit-reference', async () => {
      const result = await response(await contacts.POST(request(witness.body, witness.submissionId)), 201)
      assert.equal(result.savedToDatabase, true)
      const saved = await prisma.contact.findUniqueOrThrow({ where: { submissionId: witness.submissionId } })
      const event = await prisma.auditLog.findFirstOrThrow({ where: { action: 'submit', resource: 'contact_message', resourceId: saved.id } })
      witness.recordId = saved.id
      witness.savedAt = saved.createdAt.toISOString()
      witness.auditEventId = event.id
      witness.auditAt = event.createdAt.toISOString()
    })
    await test('duplicate-and-conflict', async () => {
      const replay = await response(await contacts.POST(request(witness.body, witness.submissionId)), 200)
      assert.equal(replay.duplicate, true)
      await response(await contacts.POST(request({ ...witness.body, subject: 'Conflicting synthetic content' }, witness.submissionId)), 409)
      assert.equal(await prisma.contact.count(), 1)
      assert.equal(await prisma.auditLog.count({ where: { action: 'submit', resourceId: witness.recordId } }), 1)
    })
    await test('unauthorized-synthetic-actors', async () => {
      try {
        for (role of [null, 'patient', 'provider']) await response(await contacts.GET(), 403)
      } finally { role = 'admin' }
    })
    await test('receiving-component-and-read', async () => verifySaved(witness))
    await test('failed-save-rolls-back-contact-and-audit', async () => {
      const before = { contacts: await prisma.contact.count(), audits: await prisma.auditLog.count(), chain: await prisma.auditLogChain.findMany() }
      await prisma.$executeRawUnsafe("CREATE FUNCTION synthetic_reject_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Synthetic audit storage failure'; END $$")
      await prisma.$executeRawUnsafe('CREATE TRIGGER synthetic_reject_audit BEFORE INSERT ON "AuditLog" FOR EACH ROW EXECUTE FUNCTION synthetic_reject_audit()')
      const key = randomUUID()
      try {
        await response(await contacts.POST(request({ ...witness.body, subject: 'Synthetic failure must roll back' }, key)), 500)
      } finally {
        await prisma.$executeRawUnsafe('DROP TRIGGER synthetic_reject_audit ON "AuditLog"')
        await prisma.$executeRawUnsafe('DROP FUNCTION synthetic_reject_audit()')
      }
      assert.equal(await prisma.contact.count(), before.contacts)
      assert.equal(await prisma.auditLog.count(), before.audits)
      assert.deepEqual(await prisma.auditLogChain.findMany(), before.chain)
      assert.equal(await prisma.contact.count({ where: { submissionId: key } }), 0)
    })
    fs.writeFileSync(witnessPath, JSON.stringify(witness, null, 2) + '\n', { flag: 'wx' })
  } else if (mode === 'read-after-restart') {
    const witness = JSON.parse(fs.readFileSync(witnessPath, 'utf8'))
    await test('fresh-handler-process-reads-same-id-time-and-screen', async () => verifySaved(witness))
  } else {
    const witness = JSON.parse(fs.readFileSync(witnessPath, 'utf8'))
    await test('database-outage-save-fails', async () => {
      const result = await response(await contacts.POST(request(witness.body, randomUUID())), 500)
      assert.ok(result.error)
      assert.notEqual(result.savedToDatabase, true)
      assert.ok(!JSON.stringify(result).includes('postgresql://'))
    })
    await test('database-outage-receiving-screen-shows-error', async () => {
      await response(await contacts.GET(), 500)
      const html = await inbox()
      assert.ok(html.includes('role="alert"'))
      assert.ok(html.includes('無法獲取聯絡資訊'))
      assert.ok(!html.includes(witness.body.subject))
    })
  }
  console.log(JSON.stringify({ passed: true, mode, cases, source: 'Isolated deployed handlers, PostgreSQL and receiving component; synthetic authorization; no production or browser claim' }))
}
main().catch(() => {
  console.error(JSON.stringify({ passed: false, mode, stage, source: 'Isolated contact recovery test; raw diagnostics withheld' }))
  process.exitCode = 1
}).finally(() => prisma.$disconnect())
