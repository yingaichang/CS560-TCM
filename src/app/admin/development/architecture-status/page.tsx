import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { canViewArchitectureStatus } from '@/lib/architectureStatusAccess'
import ArchitectureMap from '@/components/admin/ArchitectureMap'
import { readKioskTestReport } from '@/lib/readKioskTestReport'
import { getSystemConnections } from '@/lib/systemConnections'
import { systemStatuses } from '@/lib/architectureMap'
import productionWorkflowReview from '@/data/productionWorkflowReview.json'
import contactRecoveryVerification from '@/data/contactRecoveryVerification.json'
import fileRecoveryVerification from '@/data/fileRecoveryVerification.json'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: '系統架構狀態｜開發工具',
  robots: { index: false, follow: false },
}

export default async function ArchitectureStatusPage() {
  // Enforce access before rendering status data, including direct and RSC requests.
  if (!(await canViewArchitectureStatus())) notFound()

  const liveReport = await getSystemConnections()

  return (
    <section className="space-y-6" aria-labelledby="architecture-title">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-[#355C46]">開發工具／系統狀態</p>
          <h1 id="architecture-title" className="mt-2 text-3xl font-semibold tracking-tight text-gray-900">系統架構狀態總覽</h1>
          <p className="mt-3 max-w-2xl text-base leading-7 text-gray-600">供管理員檢視元件、連線、交換資料、證據及尚未完成的條件。</p>
        </div>
        <span className="rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-sm font-medium text-amber-900">臨時開發工具</span>
      </div>

      <section className="rounded-xl border border-gray-200 bg-white p-5 sm:p-6" aria-labelledby="config-title">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="config-title" className="text-xl font-semibold text-gray-900">目前部署的實際連線檢查</h2>
          <a href="/admin/development/architecture-status" className="rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#355C46]">重新整理快照</a>
        </div>
        <p className="mt-2 text-sm leading-6 text-gray-600">目前環境：{liveReport.environment === 'ubuntu' ? 'Ubuntu' : '本機開發'}。結果最多快取三十秒。檢查資料庫查詢、必要欄位、Clerk／Stripe 唯讀 API、SMTP 登入及正式網址版本；不寄信、不發簡訊、不建立付款，也不修改資料庫。</p>
        <p className="mt-2 text-sm text-gray-600">檢查時間：<time dateTime={liveReport.checkedAt}>{new Intl.DateTimeFormat('zh-TW', { timeZone: 'America/Los_Angeles', dateStyle: 'medium', timeStyle: 'long' }).format(new Date(liveReport.checkedAt))}</time>（美國洛杉磯時間）。服務 API 連通不代表尚未實作的業務功能已完成。</p>
        <dl className="mt-4 divide-y divide-gray-100">
          {liveReport.checks.map((item) => (
            <div key={item.name} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
              <dt className="font-medium text-gray-900">{item.name}</dt>
              <dd className="max-w-2xl"><span className={`inline-flex rounded-full border px-3 py-1 font-medium ${systemStatuses[item.status].style}`}>{systemStatuses[item.status].label}</span><p className="mt-2 text-gray-600">{item.detail}</p></dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="rounded-xl border border-amber-300 bg-amber-50 p-5" aria-labelledby="production-review-title">
        <h2 id="production-review-title" className="text-xl font-semibold text-gray-900">正式環境單一流程驗收：受阻，尚未完成</h2>
        <p className="mt-2 text-sm leading-6">{productionWorkflowReview.workflow}</p>
        <p className="mt-2 text-sm">歷史查核時間：{new Intl.DateTimeFormat('zh-TW', { timeZone: 'America/Los_Angeles', dateStyle: 'medium', timeStyle: 'long' }).format(new Date(productionWorkflowReview.checkedAt))}（美國洛杉磯時間）；來源版本：<code>{productionWorkflowReview.sourceRevision.slice(0, 7)}</code>。這是記錄當時的觀察，重新整理不會重跑流程，也不表示目前版本已通過。</p>
        <p className="mt-2 text-sm">正式測試紀錄：未建立；實際儲存時間：未取得；重啟與正式資料庫中斷：未執行。</p>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-sm">{productionWorkflowReview.blockers.map(item => <li key={item}>{item}</li>)}</ul>
        <dl className="mt-4 space-y-3 text-sm">{productionWorkflowReview.cases.map(item => <div key={item.id}>
          <dt className="font-semibold">{item.id} · {({ passed: '通過列明範圍', inconclusive: '證據不足', not_tested: '未測試' } as Record<string, string>)[item.status]}</dt>
          <dd>{item.detail}<p>測試時間：{item.testedAt ? new Intl.DateTimeFormat('zh-TW', { timeZone: 'America/Los_Angeles', dateStyle: 'medium', timeStyle: 'long' }).format(new Date(item.testedAt)) : '未執行，無測試時間'}；實際來源：{item.source}</p></dd>
        </div>)}</dl>
      </section>

      <section className="rounded-xl border border-blue-200 bg-blue-50 p-5" aria-labelledby="contact-recovery-title">
        <h2 id="contact-recovery-title" className="text-xl font-semibold text-gray-900">隔離聯絡流程與故障復原測試：通過列明範圍</h2>
        <p className="mt-2 text-sm leading-6">Ubuntu 上獨立 PostgreSQL、實際處理器與接收元件；使用合成授權，未執行真實登入或瀏覽器操作，未寫入、重啟或中斷正式服務。新程序讀回不是正式 Next.js 服務重啟。</p>
        <p className="mt-2 text-sm">來源：<code>{contactRecoveryVerification.testSource}</code>；受測部署版本：<code>{contactRecoveryVerification.sourceRevision.slice(0, 7)}</code>；測試程式 SHA-256：<code className="break-all">{contactRecoveryVerification.testScriptSha256}</code>。重新整理不會重跑測試。</p>
        <dl className="mt-3 space-y-1 text-sm"><div><dt>隔離虛構紀錄識別碼</dt><dd><code>{contactRecoveryVerification.fictionalRecordEvidence.recordId}</code></dd></div><div><dt>隔離資料庫實際建立時間（UTC）</dt><dd><time dateTime={contactRecoveryVerification.fictionalRecordEvidence.savedAt}>{contactRecoveryVerification.fictionalRecordEvidence.savedAt}</time></dd></div><div><dt>關聯稽核事件與時間（UTC）</dt><dd><code>{contactRecoveryVerification.fictionalRecordEvidence.auditEventId}</code> · <time dateTime={contactRecoveryVerification.fictionalRecordEvidence.auditAt}>{contactRecoveryVerification.fictionalRecordEvidence.auditAt}</time></dd></div></dl>
        <ul className="mt-4 space-y-2 text-sm">{contactRecoveryVerification.runs.flatMap((run, index) => run.cases.map(test => <li key={`${index}-${test.id}`}><strong>{run.mode} · {test.id}</strong>：通過 · <time dateTime={test.testedAt}>{new Intl.DateTimeFormat('zh-TW', { timeZone: 'America/Los_Angeles', dateStyle: 'medium', timeStyle: 'long' }).format(new Date(test.testedAt))}</time>（美國洛杉磯時間）</li>))}</ul>
      </section>

      <section className="rounded-xl border border-amber-300 bg-amber-50 p-5" aria-labelledby="file-recovery-title">
        <h2 id="file-recovery-title" className="text-xl font-semibold">資料庫與檔案復原驗收：隔離測試通過，完整流程未完成</h2>
        <p className="mt-2 text-sm">使用現有 PostgreSQL schema、無外部網路的獨立資料庫及虛構文件。13 項檢查通過；未寫入正式資料、未重啟正式應用、未執行一般部署。正式首頁當時回 HTTP {fileRecoveryVerification.productionHttpStatus}。</p>
        <p className="mt-2 text-sm">虛構文件 ID：<code>{fileRecoveryVerification.fixture.id}</code>；病人關聯：<code>{fileRecoveryVerification.fixture.patientId}</code>；建立時間：<time dateTime={fileRecoveryVerification.fixture.createdAt}>{fileRecoveryVerification.fixture.createdAt}</time>。檔案雜湊、修改時間、0600 權限與識別碼在隔離還原後符合備份。</p>
        <p className="mt-2 text-sm">AuditLog 僅由隔離 SQL 工具建立並確認關聯；未驗證應用稽核鏈、角色授權或可見應用存取。隔離資料庫重啟不是應用重啟；沒有將一般部署標為通過。</p>
        <ul className="mt-3 space-y-1 text-sm">{fileRecoveryVerification.cases.map(item => <li key={item.id}><code>{item.id}</code>：隔離範圍通過 · <time dateTime={item.testedAt}>{item.testedAt}</time>（UTC）</li>)}</ul>
        <p className="mt-3 text-sm">尚缺：受保護檔案傳輸／下載、專用服務身分、可用授權工作階段、異機復原前置條件，以及正式重啟與部署後畫面驗證。證據來源：<code>{fileRecoveryVerification.testSource}</code>；受測部署版本：<code>{fileRecoveryVerification.sourceRevision.slice(0, 7)}</code>。這是歷史隔離測試證據，不表示目前部署已完成完整驗收。</p>
      </section>

      <ArchitectureMap kioskTest={readKioskTestReport()} liveReport={liveReport} productionReview={productionWorkflowReview} recoveryReview={contactRecoveryVerification} fileReview={fileRecoveryVerification} />

      <div className="flex flex-wrap gap-4 text-sm font-medium text-[#355C46]">
        <Link href="/admin" className="underline underline-offset-4">返回後台首頁</Link>
        <Link href="/admin/audit-logs" className="underline underline-offset-4">查看稽核紀錄</Link>
        <Link href="/admin/development/architecture-tests" className="underline underline-offset-4">Architecture Test Center</Link>
      </div>
    </section>
  )
}
