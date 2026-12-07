import { chineseText } from '@/lib/chinese'

export default function AuditOutcome({ outcome, source }: { outcome: string; source: string }) {
  const demo = source === 'demo.activity'
  const labels: Record<string, string> = {
    success: '成功',
    failed: '失敗',
    failure: '失敗',
    denied: '存取遭拒',
    initiated: '已啟動',
  }
  const descriptions: Record<string, string> = {
    failed: '這是當時的失敗結果；目前是否已排除，須依關聯紀錄查證。',
    failure: '這是當時的失敗結果；目前是否已排除，須依關聯紀錄查證。',
    denied: '當時的請求未通過權限檢查；若仍無法操作，需確認帳號角色及資料存取授權。',
    initiated: '此事件只記錄流程啟動，不表示最終成功或失敗。',
  }
  return <div className="min-w-44 space-y-1">
    <p className="font-medium">{labels[outcome] || chineseText(outcome)}</p>
    {demo ? <><span className="inline-block rounded border border-blue-200 bg-blue-50 px-2 py-0.5 text-xs text-blue-900">示範資料／非真實交易</span><p className="text-xs leading-5 text-gray-600">由示範資料程式產生，沒有實際付款可重試。原始結果保留。</p></> : descriptions[outcome] ? <p className="text-xs leading-5 text-gray-600">{descriptions[outcome]}</p> : null}
    <p className="text-xs text-gray-500">原始結果：<code>{outcome}</code></p>
  </div>
}
