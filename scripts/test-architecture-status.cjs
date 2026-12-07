const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const ts = require('typescript')
const React = require('react')
const { renderToStaticMarkup } = require('react-dom/server')

// Exercise the real server guard and page without external accounts or a database.
function load(file, overrides) {
  const source = fs.readFileSync(file, 'utf8')
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
    },
  })
  const module = { exports: {} }
  new Function('require', 'module', 'exports', outputText)(
    (name) => Object.hasOwn(overrides, name) ? overrides[name] : require(name),
    module,
    module.exports,
  )
  return module.exports
}

async function main() {
  const verificationFile = 'src/data/architectureStatusVerification.json'
  const verification = JSON.parse(fs.readFileSync(verificationFile, 'utf8'))
  const productionReview = JSON.parse(fs.readFileSync('src/data/productionWorkflowReview.json', 'utf8'))
  const recoveryReview = JSON.parse(fs.readFileSync('src/data/contactRecoveryVerification.json', 'utf8'))
  const fileReview = JSON.parse(fs.readFileSync('src/data/fileRecoveryVerification.json', 'utf8'))
  assert.equal(fileReview.overallStatus, 'incomplete')
  assert.equal(fileReview.cases.length, 13)
  assert.ok(fileReview.cases.every(item => item.status === 'passed' && Number.isFinite(Date.parse(item.testedAt))))
  for (const key of ['productionWritePerformed', 'productionRestartPerformed', 'normalDeploymentPerformed', 'visibleApplicationAccessVerified', 'offHostRestoreVerified']) assert.equal(fileReview[key], false)
  assert.equal(require('node:crypto').createHash('sha256').update(fs.readFileSync(fileReview.testSource)).digest('hex'), fileReview.testScriptSha256)
  assert.equal(recoveryReview.passed, true)
  assert.equal(recoveryReview.productionWritePerformed, false)
  assert.equal(recoveryReview.productionRestartPerformed, false)
  assert.equal(recoveryReview.productionOutagePerformed, false)
  assert.equal(require('node:crypto').createHash('sha256').update(fs.readFileSync(recoveryReview.testSource)).digest('hex'), recoveryReview.testScriptSha256)
  assert.ok(recoveryReview.runs.every(run => run.passed && run.cases.every(test => test.passed && Number.isFinite(Date.parse(test.testedAt)))))
  const map = load('src/lib/architectureMap.ts', {
    '@/data/architectureStatusVerification.json': verification,
    '@/data/softwareConnectionVerification.json': JSON.parse(fs.readFileSync('src/data/softwareConnectionVerification.json', 'utf8')),
    '@/data/kioskConnectionVerification.json': JSON.parse(fs.readFileSync('src/data/kioskConnectionVerification.json', 'utf8')),
    '@/data/workflowConnectionVerification.json': JSON.parse(fs.readFileSync('src/data/workflowConnectionVerification.json', 'utf8')),
    '@/data/architectureStatusSnapshot.json': JSON.parse(fs.readFileSync('src/data/architectureStatusSnapshot.json', 'utf8')),
  })
  const ArchitectureMap = load('src/components/admin/ArchitectureMap.tsx', {
    '@/lib/architectureMap': map,
    '@/lib/architectureLiveStatus': load('src/lib/architectureLiveStatus.ts', {}),
    './ArchitectureAutoRefresh': { __esModule: true, default: () => null },
  }).default
  const connectionIds = map.architectureConnections.map((connection) => connection.id)
  assert.equal(productionReview.status, 'blocked')
  assert.equal(productionReview.savedRecordId, null)
  assert.equal(productionReview.savedRecordTimestamp, null)
  assert.equal(new Set(productionReview.rows.map(row => row.connectionId)).size, productionReview.rows.length)
  assert.deepEqual(productionReview.rows.map(row => row.connectionId).sort(), [
    'contact-submit', 'contact-storage', 'contact-mail', 'contact-audit', 'audit-storage', 'audit-view',
    'admin-guard', 'identity-session', 'ubuntu-application', 'ubuntu-database', 'database-migration',
  ].sort(), 'Every affected production workflow connection needs a review row')
  for (const test of productionReview.cases) {
    if (test.status === 'not_tested') assert.equal(test.testedAt, null)
  }
  for (const row of productionReview.rows) {
    assert.ok(connectionIds.includes(row.connectionId), `Unknown production review connection ${row.connectionId}`)
    assert.ok(['partly_connected', 'unknown', 'failed'].includes(row.status), 'Partial observations must not promote production workflow success')
    assert.ok(row.evidence && row.remainingRequirement && row.source)
    if (row.source === 'Not executed') assert.equal(row.testedAt, null, 'Untested rows must not inherit the report timestamp')
    else assert.ok(Number.isFinite(Date.parse(row.testedAt)))
  }
  assert.equal(new Set(connectionIds).size, connectionIds.length, 'Connection IDs must be unique')
  const usedComponents = new Set()
  assert.deepEqual(Object.keys(map.systemStatuses).sort(), ['connected', 'partly_connected', 'planned', 'unknown', 'failed'].sort())
  function checkItem(item) {
    assert.ok(Object.hasOwn(map.systemStatuses, item.status), `Invalid status ${item.status}`)
    assert.ok(item.assessment && item.missingRequirement)
    assert.ok(Object.hasOwn(item, 'safeError') && Object.hasOwn(item, 'lastTest'))
    assert.ok(item.evidence.length, 'Every item must show supporting evidence')
    for (const evidence of item.evidence) {
      assert.ok(['code', 'plan'].includes(evidence.kind))
      const source = fs.readFileSync(evidence.path, 'utf8')
      assert.ok(evidence.anchor && source.includes(evidence.anchor), `Unverifiable evidence ${evidence.path}: ${evidence.symbol}`)
      assert.ok(source.split(/\r?\n/)[evidence.line - 1]?.includes(evidence.anchor), `Incorrect evidence line ${evidence.path}:${evidence.line}`)
    }
    if (item.status === 'connected') assert.ok(item.evidence.some(evidence => evidence.kind === 'code'))
    if (item.status === 'failed') assert.ok(item.safeError, 'Failures must provide a safe error message')
    if (item.lastTest) {
      assert.ok(!Number.isNaN(Date.parse(item.lastTest.at)))
      const workflowTimes = JSON.parse(fs.readFileSync('src/data/workflowConnectionVerification.json', 'utf8')).connections.map(c => c.at)
      assert.ok([verification.at, JSON.parse(fs.readFileSync('src/data/kioskConnectionVerification.json', 'utf8')).at, JSON.parse(fs.readFileSync('src/data/softwareConnectionVerification.json', 'utf8')).at, ...workflowTimes].includes(item.lastTest.at))
      assert.ok(item.lastTest.command && item.lastTest.scope)
    }
  }
  for (const component of Object.values(map.architectureComponents)) checkItem(component)
  assert.equal(map.architectureComponents.ubuntuHost.status, 'planned')
  assert.equal(map.architectureComponents.databaseServer.status, 'planned')
  const withoutEvidence = load('src/lib/architectureMap.ts', {
    '@/data/softwareConnectionVerification.json': JSON.parse(fs.readFileSync('src/data/softwareConnectionVerification.json', 'utf8')),
    '@/data/kioskConnectionVerification.json': JSON.parse(fs.readFileSync('src/data/kioskConnectionVerification.json', 'utf8')),
    '@/data/architectureStatusVerification.json': verification,
    '@/data/workflowConnectionVerification.json': JSON.parse(fs.readFileSync('src/data/workflowConnectionVerification.json', 'utf8')),
    '@/data/architectureStatusSnapshot.json': { generatedAt: null, evidence: {}, routes: [], connections: [] },
  })
  assert.equal(withoutEvidence.architectureComponents.bookingApi.status, 'unknown', 'Missing evidence must downgrade connected components')
  assert.equal(withoutEvidence.architectureConnections.find(item => item.id === 'booking-submit').status, 'unknown', 'Missing evidence must downgrade connected connections')
  assert.equal(withoutEvidence.architectureComponents.ubuntuHost.status, 'planned', 'Source scans cannot promote planned infrastructure')
  assert.equal(withoutEvidence.architectureComponents.databaseServer.status, 'planned')
  for (const connection of map.architectureConnections) {
    for (const endpoint of [connection.from, connection.to]) {
      assert.ok(map.architectureComponents[endpoint], `Unknown endpoint ${endpoint}`)
      usedComponents.add(endpoint)
    }
    checkItem(connection)
    assert.ok(connection.description)
    assert.ok(connection.data && connection.assessment && connection.next)
    assert.ok(connection.evidence.length, `No evidence for ${connection.id}`)
    for (const evidence of connection.evidence) {
      assert.ok(fs.existsSync(evidence.path), `Missing source ${evidence.path}`)
      assert.ok(evidence.symbol, `Missing source location for ${connection.id}`)
    }
  }
  assert.deepEqual([...usedComponents].sort(), Object.keys(map.architectureComponents).sort())
  const workflowConnections = map.architectureWorkflows.flatMap((workflow) => workflow.connections)
  assert.deepEqual([...workflowConnections].sort(), [...connectionIds].sort(), 'Each connection must belong to one workflow')
  const mapHtml = renderToStaticMarkup(React.createElement(ArchitectureMap))
  const orderedComponents = [...mapHtml.matchAll(/data-dependency-component="([^"]+)"/g)].map(match => match[1])
  assert.equal(orderedComponents.length, 27)
  assert.deepEqual(orderedComponents.slice().sort(), Object.keys(map.architectureComponents).sort(), 'Dependency order must cover all components exactly once')
  for (const workflow of map.architectureWorkflows) assert.ok(mapHtml.includes(workflow.name))
  for (const connection of map.architectureConnections) assert.ok(mapHtml.includes(connection.assessment))
  for (const component of Object.values(map.architectureComponents)) assert.ok(mapHtml.includes(component.assessment))
  for (const text of ['已連接', '部分連接', '規劃中', '未知', '失敗', '最後測試時間與範圍', '安全錯誤訊息']) assert.ok(mapHtml.includes(text))
  assert.ok(!mapHtml.includes('可核對的程式碼：'), 'Do not render raw source snippets')
  const roles = ['user', 'patient', 'student', 'customer', 'clinic_staff', 'provider', 'billing_staff']
  const cases = [
    { name: 'signed out', signedIn: false, databaseRole: 'admin', allowed: false },
    { name: 'unassigned', allowed: false },
    { name: 'database administrator', databaseRole: 'admin', allowed: true },
    { name: 'metadata administrator', metadataRole: 'admin', databaseRole: 'patient', allowed: true },
    { name: 'missing email', metadataRole: 'admin', email: null, allowed: false },
    ...roles.flatMap((role) => [
      { name: `database ${role}`, databaseRole: role, allowed: false },
      { name: `metadata ${role} overrides database admin`, metadataRole: role, databaseRole: 'admin', allowed: false },
    ]),
  ]

  for (const scenario of cases) {
    const { canViewArchitectureStatus } = load('src/lib/architectureStatusAccess.ts', {
      'server-only': {},
      react: { cache: (fn) => fn },
      '@clerk/nextjs/server': {
        auth: async () => ({ userId: scenario.signedIn === false ? null : 'synthetic-user' }),
        clerkClient: async () => ({ users: { getUser: async () => ({
          primaryEmailAddress: scenario.email === null ? null : { emailAddress: 'synthetic@example.test' },
          publicMetadata: { role: scenario.metadataRole },
        }) } }),
      },
      '@/lib/prisma': { prisma: { user: { findUnique: async () => scenario.databaseRole ? { role: scenario.databaseRole } : null } } },
    })
    assert.equal(await canViewArchitectureStatus(), scenario.allowed, scenario.name)

    let reportReads = 0
    let connectionReads = 0
    const page = load('src/app/admin/development/architecture-status/page.tsx', {
      '@/components/admin/ArchitectureMap': { __esModule: true, default: ArchitectureMap },
      '@/lib/architectureStatusAccess': { canViewArchitectureStatus },
      '@/lib/readKioskTestReport': { readKioskTestReport: () => { reportReads++; return null } },
      '@/lib/architectureMap': map,
      '@/data/productionWorkflowReview.json': productionReview,
      '@/data/contactRecoveryVerification.json': recoveryReview,
      '@/data/fileRecoveryVerification.json': fileReview,
      '@/lib/systemConnections': { getSystemConnections: async () => { connectionReads++; return { checkedAt: new Date().toISOString(), environment: 'local', databaseKind: 'sqlite', checks: [] } } },
      'next/navigation': { notFound: () => { throw new Error('NOT_FOUND') } },
      'next/link': { __esModule: true, default: ({ children, href, ...props }) => React.createElement('a', { href, ...props }, children) },
    })
    if (!scenario.allowed) {
      await assert.rejects(page.default(), /NOT_FOUND/, scenario.name)
      assert.equal(reportReads, 0, 'Denied requests must not read test evidence')
      assert.equal(connectionReads, 0, 'Denied requests must not execute service probes')
    } else {
      const html = renderToStaticMarkup(await page.default())
      for (const row of fileReview.rows) assert.ok(html.includes(`data-file-recovery="${row.targetType}-${row.targetId}"`), `Missing file recovery evidence row ${row.targetId}`)
      assert.ok(html.includes('完整流程未完成'))
      assert.ok(html.includes('未驗證應用稽核鏈'))
      assert.equal(reportReads, 1, 'Authorized page must read current test evidence')
      assert.equal(connectionReads, 1)
      for (const text of ['系統架構狀態總覽', '臨時開發工具', '已連接', '部分連接', '規劃中', '未知', '失敗', '目前部署的實際連線檢查']) {
        assert.ok(html.includes(text), `Administrator view missing ${text}`)
      }
      assert.ok(html.includes('正式環境單一流程驗收：受阻，尚未完成'))
      for (const row of productionReview.rows) assert.ok(html.includes(`data-production-review="${row.connectionId}"`), `Production review missing ${row.connectionId}`)
      assert.ok(html.includes('未執行，無測試時間'))
      assert.ok(html.includes('隔離聯絡流程與故障復原測試：通過列明範圍'))
      for (const id of recoveryReview.connections) assert.ok(html.includes(`data-isolated-recovery="${id}"`))
      assert.ok(html.includes(recoveryReview.fictionalRecordEvidence.savedAt))
      assert.ok(html.includes('新程序讀回不是正式 Next.js 服務重啟'))
    }
    assert.equal(page.dynamic, 'force-dynamic')
    assert.deepEqual(page.metadata.robots, { index: false, follow: false })
  }

  for (const showDevelopment of [false, true]) {
    const sidebar = load('src/components/AdminSidebar.tsx', {
      'next/navigation': { usePathname: () => '/admin/development/architecture-status' },
      'next/link': { __esModule: true, default: ({ children, href, ...props }) => React.createElement('a', { href, ...props }, children) },
    }).default
    const html = renderToStaticMarkup(React.createElement(sidebar, { showDevelopment }))
    assert.equal(html.includes('href="/admin/development/architecture-status"'), showDevelopment)
    assert.equal(html.includes('href="/admin/development/architecture-tests"'), showDevelopment)
  }

  const references = []
  function scan(directory) {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const file = path.join(directory, entry.name)
      if (entry.isDirectory()) scan(file)
      else if (/\.tsx?$/.test(file)) {
        const source = fs.readFileSync(file, 'utf8')
        if (source.includes("'/admin/development/architecture-status'") || source.includes('"/admin/development/architecture-status"')) {
          references.push(file.replaceAll('\\', '/'))
        }
      }
    }
  }
  scan('src')
  assert.deepEqual(references.sort(), [
    'src/app/admin/development/architecture-status/page.tsx',
    'src/components/AdminSidebar.tsx',
    'src/components/admin/ArchitectureTestCenter.tsx',
  ])
  if (process.argv.includes('--record')) {
    // Record only the scopes actually exercised with mocks; no operational service claims.
    fs.writeFileSync(verificationFile, JSON.stringify({ ...verification, at: new Date().toISOString(), result: 'passed' }, null, 2) + '\n')
  }
  console.log(`Passed ${cases.length} access scenarios, direct-page denials, admin rendering, conditional navigation, navigation isolation, and ${connectionIds.length} evidence-backed map connections across ${map.architectureWorkflows.length} workflows.`)
}

main().catch((error) => { console.error(error); process.exitCode = 1 })
