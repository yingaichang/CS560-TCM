"use client"

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'

type Appointment = {
  id: string
  name: string
  service: string
  date: string
  appointmentTime: string
  doctorId: string
  phone: string
  email: string
  message?: string | null
  status: string
  createdAt: string
  checkedIn: boolean
  checkedInAt?: string | null
  patientLinkingAvailable?: boolean
  patientId: string | null
  patient: { id: string; patientId: string; firstName: string; lastName: string } | null
  updatedAt: string
  notifications?: Record<'admin' | 'patient', { state: string; attempts: number }> | null
}

type AppointmentUpdates = {
  status?: string
  date?: string
  appointmentTime?: string
  message?: string | null
  patientId?: string | null
}

type PatientOption = {
  id: string
  patientId: string
  firstName: string
  lastName: string
}

function toCsv(rows: Appointment[]) {
  const headers = [
    '預約編號',
    '病人姓名',
    '預約類型',
    '預約日期',
    '預約時間',
    '指定醫師',
    '電話',
    '電子郵件',
    '預約備註',
    '預約狀態',
    '送出時間',
  ]

  const lines = rows.map((r) => [
    r.id,
    r.name,
    r.service,
    new Date(r.date).toISOString().slice(0, 10),
    r.appointmentTime,
    r.doctorId,
    r.phone,
    r.email,
    r.message ? '已填寫' : '未填寫',
    r.status,
    new Date(r.createdAt).toISOString(),
  ])

  const csv = [headers, ...lines].map((row) => row.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n')
  return csv
}

export default function AdminAppointmentsPage() {
  const [appointments, setAppointments] = useState<Appointment[]>([])
  const [loading, setLoading] = useState(false)
  const [filter, setFilter] = useState('pending')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [hasMore, setHasMore] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [actionError, setActionError] = useState('')
  const [selected, setSelected] = useState<Appointment | null>(null)
  const [patients, setPatients] = useState<PatientOption[]>([])
  const [editDate, setEditDate] = useState('')
  const [editTime, setEditTime] = useState('')
  const pollInFlight = useRef(false)
  const [sendingNotification, setSendingNotification] = useState(false)
  const [notificationsUnavailable, setNotificationsUnavailable] = useState(false)

  async function retryNotification(appointment: Appointment, kind: 'admin' | 'patient') {
    if (!window.confirm('確認寄送目前版本的預約通知？請先查證先前結果，避免重複郵件。')) return
    setSendingNotification(true); setActionError('')
    try {
      const response = await fetch(`/api/appointments/${encodeURIComponent(appointment.id)}/notification`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind, expectedUpdatedAt: appointment.updatedAt, expectedAttempts: appointment.notifications?.[kind]?.attempts ?? 0, acknowledgePossibleDuplicate: true }) })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || '無法確認通知結果。')
      setSelected(null)
      await fetchAppointments(filter, page, pageSize)
    } catch (reason) { setActionError(reason instanceof Error ? reason.message : '無法確認通知結果。') }
    finally { setSendingNotification(false) }
  }

  const fetchAppointments = async (status = 'pending', pageArg = 1, size = 10) => {
    setLoading(true)
    try {
      const skip = (pageArg - 1) * size
      const res = await fetch(`/api/appointments?status=${encodeURIComponent(status)}&take=${size}&skip=${skip}`)
      const responseText = await res.text()
      let data: unknown = null
      if (responseText.trim()) {
        try {
          data = JSON.parse(responseText)
        } catch {
          console.error('Appointments API returned a non-JSON response', res.status, responseText.slice(0, 500))
        }
      }
      if (!res.ok || !Array.isArray(data)) {
        const message = data && typeof data === 'object' && 'error' in data && typeof data.error === 'string'
          ? data.error
          : 'Unable to load appointments (HTTP ' + res.status + (responseText.trim() ? ': invalid response).' : ': empty response).')
        console.error('Failed to load appointments', res.status, message, data && typeof data === 'object' && 'details' in data ? data.details : undefined)
        setLoadError(message)
        setHasMore(false)
        return
      }
      setLoadError(null)
      setNotificationsUnavailable(res.headers.get('X-Appointment-Notifications-Unavailable') === 'true')
      setAppointments(data)
      setHasMore(data.length === size)
    } catch (e) {
      console.error(e)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    setPage(1)
  }, [filter, pageSize])

  // A single fetch effect avoids concurrent duplicate requests, each of which writes an audit-log entry.
  useEffect(() => {
    fetchAppointments(filter, page, pageSize)
  }, [filter, page, pageSize])

  useEffect(() => {
    let active = true
    fetch('/api/ehr/patients')
      .then(async (response) => {
        const result = await response.json()
        if (!response.ok) throw new Error(result.error || '無法載入病人清單。')
        if (active) setPatients(result.patients)
      })
      .catch((error: unknown) => {
        console.error('Unable to load patients for appointment linking:', error)
        if (active) setActionError(error instanceof Error ? error.message : '無法載入病人清單。')
      })
    return () => { active = false }
  }, [])

  // Poll so kiosk self check-ins show up here without a manual refresh.
  // Skip a tick while a request is still running so slow responses don't pile up.
  useEffect(() => {
    const interval = setInterval(() => {
      if (pollInFlight.current) return
      pollInFlight.current = true
      fetchAppointments(filter, page, pageSize).finally(() => { pollInFlight.current = false })
    }, 15000)
    return () => clearInterval(interval)
  }, [filter, page, pageSize])

  useEffect(() => {
    if (selected) {
      setEditDate(new Date(selected.date).toISOString().slice(0, 10))
      setEditTime(selected.appointmentTime)
    } else {
      setEditDate('')
      setEditTime('')
    }
  }, [selected])

  const updateAppointment = async (id: string, updates: AppointmentUpdates) => {
    setActionError('')
    try {
      const res = await fetch(`/api/appointments/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...updates, expectedUpdatedAt: selected?.id === id ? selected.updatedAt : appointments.find(a => a.id === id)?.updatedAt }),
      })
      const result = await res.json()
      if (!res.ok) {
        setActionError(result.error || '無法更新預約。')
        return
      }
      if (selected?.id === id) setSelected(result)
      await fetchAppointments(filter, page, pageSize)
    } catch (error) {
      console.error('Unable to update appointment:', error)
      setActionError('無法更新預約，請稍後重試。')
    }
  }

  const exportCsv = () => {
    const csv = toCsv(appointments)
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `appointments_${filter}_${new Date().toISOString().slice(0,10)}.csv`
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(url)
  }

  return (
    <section>
      <div className="mb-6 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-[#355C46]">預約管理</h1>
          <p className="mt-1 text-sm text-gray-600">查看、建立、修改或取消病人預約。</p>
        </div>
        <div className="flex items-center gap-2">
          <Link href="/admin/appointments/new" className="rounded bg-[#355C46] px-3 py-2 text-sm font-medium text-white">新增預約</Link>
          <select value={filter} onChange={(e) => setFilter(e.target.value)} className="rounded-md border px-3 py-2">
            <option value="all">全部預約</option>
            <option value="pending">待確認預約</option>
            <option value="new">初診預約</option>
            <option value="followup">複診預約</option>
            <option value="ai_initial">智慧初診預約</option>
            <option value="waitlist">候補名單</option>
            <option value="confirmed">已確認預約</option>
            <option value="completed">已完成預約</option>
            <option value="cancelled">已取消預約</option>
            <option value="no_show">未到診預約</option>
          </select>
          <select value={pageSize} onChange={(e) => setPageSize(Number(e.target.value))} className="rounded-md border px-3 py-2">
            <option value={5}>5 / 頁</option>
            <option value={10}>10 / 頁</option>
            <option value={25}>25 / 頁</option>
          </select>
          <button onClick={exportCsv} className="rounded bg-sky-600 px-3 py-2 text-white text-sm">匯出試算表</button>
        </div>
      </div>

      <div className="overflow-x-auto rounded-lg border bg-white p-4 shadow-sm">
        {actionError ? <p className="mb-3 rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800" role="alert">{actionError}</p> : null}
        {notificationsUnavailable ? <p role="alert" className="mb-3 rounded border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">資料庫缺少通知紀錄資料表，無法查詢通知狀態或寄送通知。請聯絡系統管理員。</p> : null}
        {loadError ? (
          <div role="alert" className="mb-3 rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
            {loadError}
            <button onClick={() => fetchAppointments(filter, page, pageSize)} className="ml-2 underline">重試</button>
          </div>
        ) : null}
        {loading ? (
          <p>讀取中…</p>
        ) : (
          <table className="w-full text-sm min-w-[900px]">
            <thead>
              <tr className="text-left text-xs text-gray-500">
                <th className="py-2">預約編號</th>
                <th>病人姓名</th>
                <th>病歷連結</th>
                <th>預約類型</th>
                <th>日期</th>
                <th>時間</th>
                <th>指定醫師</th>
                <th>電話</th>
                <th>電子郵件</th>
                <th>問卷完成</th>
                <th>狀態</th>
                <th>報到</th>
                <th>送出時間</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {appointments.map((a) => (
                <tr key={a.id} className="border-t align-top">
                  <td className="py-3 align-top">{a.id}</td>
                  <td className="align-top">{a.name}</td>
                  <td className="align-top">{a.patient ? `${a.patient.patientId} · ${a.patient.firstName} ${a.patient.lastName}` : a.patientLinkingAvailable === false ? '目前資料庫尚未支援病人連結' : '尚未連結'}</td>
                  <td className="align-top">{a.service}</td>
                  <td className="align-top">{new Date(a.date).toLocaleDateString('zh-TW')}</td>
                  <td className="align-top">{a.appointmentTime}</td>
                  <td className="align-top">{a.doctorId}</td>
                  <td className="align-top">{a.phone}</td>
                  <td className="align-top">{a.email}</td>
                  <td className="align-top">{a.message ? '已填寫' : '未填寫'}</td>
                  <td className="align-top">{a.status}</td>
                  <td className="align-top">
                    {a.checkedIn ? (
                      <span className="rounded bg-green-100 px-2 py-1 text-xs font-semibold text-green-700">
                        已報到 {a.checkedInAt ? new Date(a.checkedInAt).toLocaleTimeString() : ''}
                      </span>
                    ) : (
                      <span className="rounded bg-gray-100 px-2 py-1 text-xs text-gray-500">尚未報到</span>
                    )}
                  </td>
                  <td className="align-top">{new Date(a.createdAt).toLocaleString()}</td>
                  <td className="space-y-2 py-3 align-top">
                    <div className="flex flex-col gap-2">
                      <button onClick={() => updateAppointment(a.id, { status: 'confirmed' })} className="rounded bg-green-600 px-2 py-1 text-white text-xs">確認預約</button>
                      <button onClick={() => setSelected(a)} className="rounded bg-blue-600 px-2 py-1 text-white text-xs">查看詳細</button>
                      <Link href={`/admin/appointments/${a.id}/edit`} className="rounded bg-amber-600 px-2 py-1 text-center text-white text-xs">修改預約資料</Link>
                      <button onClick={() => {
                        const newDate = prompt('新的預約日期 (YYYY-MM-DD)', new Date(a.date).toISOString().slice(0,10))
                        const newTime = prompt('新的預約時間 (HH:MM)', a.appointmentTime)
                        if (newDate && newTime) updateAppointment(a.id, { date: newDate, appointmentTime: newTime })
                      }} className="rounded bg-yellow-500 px-2 py-1 text-white text-xs">修改日期/時間</button>
                      <button onClick={() => updateAppointment(a.id, { status: 'cancelled' })} className="rounded bg-red-600 px-2 py-1 text-white text-xs">取消預約</button>
                      <button onClick={() => updateAppointment(a.id, { status: 'ai_sent' })} className="rounded bg-indigo-600 px-2 py-1 text-white text-xs">發送智慧問卷</button>
                      <button onClick={() => updateAppointment(a.id, { status: 'waitlist' })} className="rounded bg-slate-500 px-2 py-1 text-white text-xs">加入候補名單</button>
                      <button onClick={() => updateAppointment(a.id, { status: 'completed' })} className="rounded bg-teal-600 px-2 py-1 text-white text-xs">標記已完成</button>
                      <button onClick={() => updateAppointment(a.id, { status: 'no_show' })} className="rounded bg-gray-700 px-2 py-1 text-white text-xs">標記未到診</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="mt-4 flex items-center justify-between">
        <div className="text-sm text-gray-600">第 {page} 頁</div>
        <div className="flex items-center gap-2">
          <button onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page === 1} className="rounded border px-3 py-1">上一頁</button>
          <button onClick={() => setPage((p) => p + 1)} disabled={!hasMore} className="rounded border px-3 py-1">下一頁</button>
        </div>
      </div>

      {selected ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div className="absolute inset-0 bg-black/40" onClick={() => setSelected(null)} />
          <div className="relative z-10 w-full max-w-2xl rounded-lg bg-white p-6 shadow-lg">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold">預約詳細 — {selected.name}</h2>
              <button onClick={() => setSelected(null)} className="text-sm text-gray-600">關閉</button>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
              <div>
                <p className="text-sm text-gray-500">預約編號</p>
                <p className="font-medium">{selected.id}</p>
              </div>
              <div>
                <p className="text-sm text-gray-500">聯絡電話</p>
                <p className="font-medium">{selected.phone}</p>
              </div>
              <div>
                <p className="text-sm text-gray-500">電子郵件</p>
                <p className="font-medium">{selected.email}</p>
              </div>
              <div>
                <p className="text-sm text-gray-500">指定醫師</p>
                <p className="font-medium">{selected.doctorId}</p>
              </div>
              <div>
                <p className="text-sm text-gray-500">預約類型</p>
                <p className="font-medium">{selected.service}</p>
              </div>
              <div>
                <p className="text-sm text-gray-500">預約備註</p>
                <p className="font-medium">{selected.message ? '有備註（不代表已完成問卷）' : '無備註'}</p>
              </div>
              <div className="md:col-span-2">
                <label htmlFor="appointment-patient-link" className="text-sm text-gray-500">關聯既有病人</label>
                <select
                  id="appointment-patient-link"
                  disabled={selected.patientLinkingAvailable === false}
                  aria-describedby={selected.patientLinkingAvailable === false ? 'appointment-patient-link-unavailable' : undefined}
                  value={selected.patientId || ''}
                  onChange={(event) => updateAppointment(selected.id, { patientId: event.target.value || null })}
                  className="mt-1 w-full rounded border px-3 py-2"
                >
                  <option value="">不連結病歷</option>
                  {patients.map((patient) => (
                    <option key={patient.id} value={patient.id}>
                      {patient.patientId} · {patient.firstName} {patient.lastName}
                    </option>
                  ))}
                </select>
                {selected.patientLinkingAvailable === false && <p id="appointment-patient-link-unavailable" className="mt-1 text-sm text-gray-600">目前資料庫缺少病人連結欄位，暫時無法連結病人。既有預約資料仍可查看。</p>}
                <p className="mt-1 text-xs text-gray-500">僅選擇經診所人員確認的既有病歷；系統不會依姓名或電話自動合併資料。</p>
              </div>
              <div>
                <p className="text-sm text-gray-500">預約日期</p>
                <input type="date" value={editDate} onChange={(e) => setEditDate(e.target.value)} className="mt-1 rounded border px-3 py-2 w-full" />
              </div>
              <div>
                <p className="text-sm text-gray-500">預約時間</p>
                <input type="time" value={editTime} onChange={(e) => setEditTime(e.target.value)} className="mt-1 rounded border px-3 py-2 w-full" />
              </div>
              <div className="md:col-span-2">
                <p className="text-sm text-gray-500">看診原因 / 預約備註</p>
                <textarea value={selected.message || ''} readOnly className="mt-1 h-28 w-full rounded border px-3 py-2" />
                {selected.notifications === null ? <p role="alert" className="mt-3 text-sm text-amber-800">資料庫缺少通知紀錄資料表，無法查詢通知狀態或寄送通知。請聯絡系統管理員。</p> : <div className="mt-3 space-y-2">{(['admin', 'patient'] as const).map(kind => {
                  const delivery = selected.notifications?.[kind] || { state: 'not_attempted', attempts: 0 }
                  const labels: Record<string, string> = { not_attempted: '此版本未嘗試', not_configured: '郵件未設定', sending: '處理中／待查證', sent: '郵件服務已接受', failed: '服務拒絕／連線失敗', unknown: '結果不明，請先查證', missing_recipient: '缺少收件人' }
                  return <div key={kind} className="text-sm">{kind === 'admin' ? '診所通知' : '病人通知'}：{labels[delivery.state] || '未知'}（{delivery.attempts} 次）{['not_attempted', 'failed', 'not_configured'].includes(delivery.state) && <button disabled={sendingNotification} className="ml-2 underline" onClick={() => void retryNotification(selected, kind)}>查證後寄送／重試</button>}</div>
                })}</div>}
              </div>
            </div>

            <div className="mt-6 flex flex-wrap gap-2">
              <button onClick={() => { updateAppointment(selected.id, { status: 'confirmed' }); setSelected(null) }} className="rounded bg-green-600 px-4 py-2 text-white">確認預約</button>
              <button onClick={() => { updateAppointment(selected.id, { date: editDate, appointmentTime: editTime }); setSelected(null) }} className="rounded bg-yellow-500 px-4 py-2 text-white">儲存日期/時間</button>
              <button onClick={() => { updateAppointment(selected.id, { status: 'cancelled' }); setSelected(null) }} className="rounded bg-red-600 px-4 py-2 text-white">取消預約</button>
              <button disabled title="尚未設定問卷與發送服務" className="rounded bg-gray-200 px-4 py-2 text-gray-600">智慧問卷尚未連接</button>
              <button onClick={() => { updateAppointment(selected.id, { status: 'waitlist' }); setSelected(null) }} className="rounded bg-slate-500 px-4 py-2 text-white">加入候補</button>
              <button onClick={() => { updateAppointment(selected.id, { status: 'completed' }); setSelected(null) }} className="rounded bg-teal-600 px-4 py-2 text-white">標記已完成</button>
              <button onClick={() => { updateAppointment(selected.id, { status: 'no_show' }); setSelected(null) }} className="rounded bg-gray-700 px-4 py-2 text-white">標記未到診</button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  )
}
