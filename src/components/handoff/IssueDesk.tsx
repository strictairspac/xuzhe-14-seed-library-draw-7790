import { useEffect, useMemo, useState } from 'react'
import { rowTime } from '../../core/workspace'
import { buildBatchViews } from '../../domain/handoff'
import { useWorkspace, workspace } from '../../store'
import { Button, StatusPill } from '../../library'

export default function IssueDesk() {
  const { items, extraBatches, seals, issues, role } = useWorkspace()
  const views = useMemo(() => buildBatchViews(items, extraBatches, seals, issues), [items, extraBatches, seals, issues])
  const applications = useMemo(() => items.filter(item => item.values.kind === '申领'), [items])
  const duty = role !== 'reader'

  const firstAvailable = views.find(view => !view.sealed && view.remaining > 0)?.id ?? ''
  const [batchId, setBatchId] = useState(firstAvailable)
  const [applicationId, setApplicationId] = useState('')
  const [bags, setBags] = useState<number>(1)
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [filterBatch, setFilterBatch] = useState('')

  const batch = views.find(view => view.id === batchId)
  const cropApps = applications.filter(app => String(app.values.crop ?? '').trim() === batch?.crop)
  const effectiveAppId = applicationId && cropApps.some(app => app.id === applicationId) ? applicationId : cropApps[0]?.id ?? ''

  // 当前选中批次被封存或发完时，自动切到第一个可发完好批次（封存批无法提交新发）
  useEffect(() => {
    const current = views.find(view => view.id === batchId)
    if (!current || current.sealed || current.remaining <= 0) {
      const next = views.find(view => !view.sealed && view.remaining > 0)
      if (next && next.id !== batchId) setBatchId(next.id)
    }
  }, [views, batchId])

  const visibleIssues = [...issues]
    .filter(row => !filterBatch || row.batchId === filterBatch || (filterBatch === '__pending' && row.state === 'pending_batch'))
    .sort((a, b) => b.at.localeCompare(a.at))

  function chooseBatch(id: string) {
    setBatchId(id)
    setApplicationId('')
    setError('')
    setSuccess('')
  }

  function submit(event: React.FormEvent) {
    event.preventDefault()
    setSuccess('')
    const message = workspace.recordIssue({ batchId, applicationId: effectiveAppId, bags: Number(bags), note })
    if (message) { setError(message); return }
    const app = applications.find(item => item.id === effectiveAppId)
    setError('')
    setSuccess(`已登记：${app?.name ?? '领袋户'} 从「${batch?.name}」领取 ${bags} 袋；同一户可继续登记下一次领取。`)
    setBags(1)
    setNote('')
  }

  return <section className="panel ho-panel" aria-labelledby="issue-desk-title">
    <div className="ho-panel-head">
      <div><h2 id="issue-desk-title">发袋登记 · 实交流水</h2>
        <p>每一笔领取都绑定实交批次与领袋户；同户分次领取逐笔登记，封存批次在下拉中不可选。</p></div>
      <StatusPill tone="neutral">{issues.filter(row => row.state !== 'pending_batch').length} 笔实交</StatusPill>
    </div>
    <div className="ho-desk-grid">
      <form className="ho-issue-form" noValidate onSubmit={submit} data-testid="issue-form">
        <label className="field"><span>实交批次</span>
          <select data-testid="issue-batch" value={batchId} disabled={!duty} onChange={event => chooseBatch(event.target.value)}>
            <option value="">选择批次…</option>
            {views.map(view => <option key={view.id} value={view.id} disabled={view.sealed || view.remaining <= 0}>
              {view.name}（{view.crop} · 余 {view.remaining} 袋{view.sealed ? ' · 已封存禁发' : view.remaining <= 0 ? ' · 已发完' : ''}）
            </option>)}
          </select>
        </label>
        <label className="field"><span>领袋户（申领记录）</span>
          <select data-testid="issue-household" value={effectiveAppId} disabled={!duty || !batch}
            onChange={event => setApplicationId(event.target.value)}>
            {cropApps.length === 0 && <option value="">该品种暂无申领记录</option>}
            {cropApps.map(app => <option key={app.id} value={app.id}>
              {app.name}（申请 {app.values.packs} 袋 · {app.values.member} · 签 {app.values.turn}）
            </option>)}
          </select>
        </label>
        <div className="form-grid compact">
          <label className="field"><span>本次领取袋数</span>
            <input type="number" min={1} max={batch?.remaining ?? 1} step={1} data-testid="issue-bags"
              value={bags} disabled={!duty} onChange={event => setBags(Number(event.target.value))} />
          </label>
          <label className="field"><span>签包备注（可选）</span>
            <input type="text" value={note} disabled={!duty} placeholder="如：第二次领取"
              onChange={event => setNote(event.target.value)} />
          </label>
        </div>
        <div className="actions">
          <Button primary type="submit" disabled={!duty || !batch || !effectiveAppId} data-testid="issue-submit">登记本次发袋</Button>
        </div>
        {error && <p className="feedback" role="alert" data-testid="issue-error">{error}</p>}
        {success && <p className="ho-success" role="status" data-testid="issue-success">{success}</p>}
        {!duty && <p className="ho-hint">访客身份不能登记发袋。</p>}
      </form>
      <div className="ho-ledger">
        <div className="actions ho-ledger-filter">
          <label className="field"><span>流水筛选</span>
            <select value={filterBatch} onChange={event => setFilterBatch(event.target.value)} aria-label="按批次筛选流水">
              <option value="">全部流水</option>
              {views.map(view => <option key={view.id} value={view.id}>{view.name}</option>)}
              <option value="__pending">缺批次旧单（挂起）</option>
            </select>
          </label>
        </div>
        <div className="table-scroll ho-ledger-scroll">
          <table aria-label="发袋流水">
            <thead><tr><th scope="col">时间</th><th scope="col">批次/单号</th><th scope="col">领袋户</th>
              <th scope="col">品种</th><th scope="col">袋数</th><th scope="col">状态</th></tr></thead>
            <tbody>{visibleIssues.map(row => <tr key={row.id} data-testid={'issue-row-' + row.id}>
              <td className="mono">{rowTime(row.at)}</td>
              <td>{row.batchId ? <>{row.batchId}<small className="ho-cell-sub">{views.find(v => v.id === row.batchId)?.name}</small></>
                : <span className="ho-warn-text">{row.orderNo || '缺批次'}</span>}</td>
              <td>{row.household}</td><td>{row.crop}</td><td><strong>{row.bags}</strong></td>
              <td>{row.state === 'confirmed' && <StatusPill tone="good">已实交</StatusPill>}
                {row.state === 'resolved' && <StatusPill tone="good">已补批</StatusPill>}
                {row.state === 'pending_batch' && <StatusPill tone="warn">挂起待核</StatusPill>}</td>
            </tr>)}</tbody>
          </table>
        </div>
      </div>
    </div>
  </section>
}
