import { useState } from 'react'
import { rowTime } from '../../core/workspace'
import { buildBatchViews } from '../../domain/handoff'
import { useWorkspace, workspace } from '../../store'
import { Button, StatusPill } from '../../library'
import SheetDialog from './SheetDialog'
import type { IssueRecord } from '../../core/types'

export default function LegacyQueue() {
  const { items, extraBatches, seals, issues, role } = useWorkspace()
  const [target, setTarget] = useState<IssueRecord | null>(null)
  const [batchId, setBatchId] = useState('')
  const [error, setError] = useState('')
  const views = buildBatchViews(items, extraBatches, seals, issues)
  const pending = issues.filter(issue => issue.state === 'pending_batch').sort((a, b) => a.at.localeCompare(b.at))
  const duty = role !== 'reader'

  function open(issue: IssueRecord) {
    setTarget(issue)
    setBatchId('')
    setError('')
  }

  function confirm() {
    if (!target) return
    const message = workspace.resolveLegacyIssue(target.id, batchId)
    if (message) { setError(message); return }
    setTarget(null)
  }

  const sameCropBatches = target ? views.filter(view => view.crop === target.crop) : []

  return <section className="panel ho-panel" aria-labelledby="legacy-title" data-testid="legacy-queue">
    <div className="ho-panel-head">
      <div><h2 id="legacy-title">旧单缺批次 · 挂起待核</h2>
        <p>缺少批次签码的旧单先挂起，查清实交批次后补批并入台账；其他单据照常交接，不受影响。</p></div>
      <StatusPill tone={pending.length ? 'warn' : 'good'}>{pending.length ? `${pending.length} 张待核` : '已全部查清'}</StatusPill>
    </div>
    {pending.length === 0
      ? <div className="empty">没有挂起的缺批次旧单，所有旧单均已查清批次。</div>
      : <div className="table-scroll">
        <table aria-label="缺批次旧单待核队列">
          <thead><tr><th scope="col">旧单号</th><th scope="col">领袋户</th><th scope="col">品种</th>
            <th scope="col">袋数</th><th scope="col">录入时间</th><th scope="col">备注</th><th scope="col">操作</th></tr></thead>
          <tbody>{pending.map(issue => <tr key={issue.id} data-testid={'legacy-row-' + issue.id}>
            <th scope="row" className="mono">{issue.orderNo || issue.id}</th>
            <td>{issue.household}</td><td>{issue.crop}</td><td>{issue.bags}</td>
            <td className="mono">{rowTime(issue.at)}</td>
            <td>{issue.note || '—'}</td>
            <td><Button className="small-button" disabled={!duty} onClick={() => open(issue)}
              data-testid={'resolve-button-' + issue.id}>核验补批次</Button></td>
          </tr>)}</tbody>
        </table>
      </div>}
    {!duty && pending.length > 0 && <p className="ho-hint">访客身份不能核验旧单。</p>}
    {target && <SheetDialog title={'核验旧单：' + (target.orderNo || target.id)} onClose={() => setTarget(null)} testId="legacy-resolve-dialog">
      <p className="ho-dialog-lead">{target.household} · {target.crop} · {target.bags} 袋。请根据发袋签码/库位记录查清实交批次后补批；补批只补记历史实交，不会触发新发。</p>
      <div className="form-grid">
        <label className="field"><span>查清后的实交批次</span>
          <select data-testid="legacy-batch-select" value={batchId} onChange={event => setBatchId(event.target.value)}>
            <option value="">选择批次…</option>
            {sameCropBatches.map(view => <option key={view.id} value={view.id}>
              {view.name}（{view.packs} 袋{view.sealed ? ' · 已封存，补记历史实交' : ''}）
            </option>)}
          </select>
        </label>
        {error && <p className="feedback" role="alert">{error}</p>}
        <div className="actions action-row">
          <Button primary data-testid="legacy-resolve-confirm" disabled={!batchId} onClick={confirm}>确认补批并办</Button>
          <Button onClick={() => setTarget(null)}>继续挂起</Button>
        </div>
      </div>
    </SheetDialog>}
  </section>
}
