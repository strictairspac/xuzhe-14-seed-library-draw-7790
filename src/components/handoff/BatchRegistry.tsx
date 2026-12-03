import { useState } from 'react'
import { rowTime } from '../../core/workspace'
import { buildBatchViews } from '../../domain/handoff'
import { sealReasons } from '../../domain/handoff-demo'
import { useWorkspace, workspace } from '../../store'
import { Button, StatusPill } from '../../library'
import SheetDialog from './SheetDialog'
import type { BatchView } from '../../core/types'

export default function BatchRegistry({ onTrace }: { onTrace: (batchId: string) => void }) {
  const { items, extraBatches, seals, issues, role } = useWorkspace()
  const [target, setTarget] = useState<BatchView | null>(null)
  const [reason, setReason] = useState<string>(sealReasons[0])
  const [detail, setDetail] = useState('')
  const [error, setError] = useState('')
  const views = buildBatchViews(items, extraBatches, seals, issues)
  const duty = role !== 'reader'

  function openSeal(batch: BatchView) {
    setTarget(batch)
    setReason(sealReasons[0])
    setDetail('')
    setError('')
  }

  function confirmSeal() {
    if (!target) return
    const message = workspace.sealBatch(target.id, reason, detail)
    if (message) { setError(message); return }
    const sealedId = target.id
    setTarget(null)
    onTrace(sealedId)
  }

  return <section className="panel ho-panel" aria-labelledby="batch-registry-title">
    <div className="ho-panel-head">
      <div><h2 id="batch-registry-title">批次台账 · 受潮封存</h2>
        <p>发到一半发现受潮的批次，由轮值人在此封存；封存后该批只能追溯，不能再登记发袋。</p></div>
      <StatusPill tone={seals.length ? 'warn' : 'neutral'}>{seals.length ? `已封存 ${seals.length} 批` : '暂无封存'}</StatusPill>
    </div>
    <div className="table-scroll">
      <table aria-label="种袋批次台账">
        <thead><tr>
          <th scope="col">批次</th><th scope="col">品种</th><th scope="col">整袋</th>
          <th scope="col">已实交</th><th scope="col">可发/余量</th><th scope="col">状态</th><th scope="col">操作</th>
        </tr></thead>
        <tbody>
          {views.map(batch => <tr key={batch.id} data-testid={'batch-row-' + batch.id} className={batch.sealed ? 'row-sealed' : ''}>
            <th scope="row">
              {batch.name}<br /><small className="mono">{batch.id} · {batch.origin === 'handoff' ? '交接台登记' : '种袋批次记录'}</small>
            </th>
            <td>{batch.crop}</td>
            <td>{batch.packs}</td>
            <td>{batch.issued}</td>
            <td>{batch.sealed ? <strong className="ho-warn-text">{batch.remaining}（封存）</strong> : batch.remaining}</td>
            <td>
              {batch.sealed && batch.seal
                ? <span className="ho-seal-cell"><StatusPill tone="warn">已封存 · {batch.seal.reason}</StatusPill>
                  <small>{rowTime(batch.seal.sealedAt)} · {batch.seal.sealedBy === 'reviewer' ? '复核员' : batch.seal.sealedBy === 'operator' ? '录入员/轮值' : '访客'}</small>
                  {batch.seal.detail && <small>{batch.seal.detail}</small>}</span>
                : <StatusPill tone="good">完好可发</StatusPill>}
            </td>
            <td><div className="actions ho-row-actions">
              <Button className="small-button" onClick={() => onTrace(batch.id)} data-testid={'trace-button-' + batch.id}>批次追溯</Button>
              {!batch.sealed && <Button primary className="small-button" disabled={!duty}
                onClick={() => openSeal(batch)} data-testid={'seal-button-' + batch.id}>封存该批</Button>}
            </div></td>
          </tr>)}
        </tbody>
      </table>
    </div>
    {!duty && <p className="ho-hint">当前为访客身份，封存与发袋登记需切换到录入员或复核员。</p>}
    {target && <SheetDialog title={'封存批次：' + target.name} onClose={() => setTarget(null)} testId="seal-dialog">
      <p className="ho-dialog-lead">封存后「{target.name}」（{target.crop} · {target.packs} 袋）将退出可发库存，已实交 {target.issued} 袋仍可按批次追溯。</p>
      <div className="form-grid">
        <label className="field"><span>封存原因</span>
          <select data-testid="seal-reason" value={reason} onChange={event => setReason(event.target.value)}>
            {sealReasons.map(item => <option key={item}>{item}</option>)}
          </select>
        </label>
        <label className="field"><span>现场情况说明（可选）</span>
          <textarea rows={3} data-testid="seal-detail" value={detail} onChange={event => setDetail(event.target.value)}
            placeholder="例如：库位 B-02 一角受潮，袋身发软，余袋待清点。" />
        </label>
        {error && <p className="feedback" role="alert">{error}</p>}
        <div className="actions action-row">
          <Button primary data-testid="seal-confirm" onClick={confirmSeal}>确认封存</Button>
          <Button onClick={() => setTarget(null)}>取消</Button>
        </div>
      </div>
    </SheetDialog>}
  </section>
}
