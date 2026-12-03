import { rowTime } from '../../core/workspace'
import { buildBatchViews, traceBatch } from '../../domain/handoff'
import { useWorkspace } from '../../store'
import { StatusPill } from '../../library'

export default function TracePanel({ traceId, onSelect }: { traceId: string; onSelect: (id: string) => void }) {
  const { items, extraBatches, seals, issues } = useWorkspace()
  const views = buildBatchViews(items, extraBatches, seals, issues)
  const selected = views.find(view => view.id === traceId) ?? views.find(view => view.sealed) ?? views[0]
  if (!selected) return <section className="panel" id="batch-trace"><h2>批次追溯</h2><p>暂无批次记录。</p></section>
  const trace = traceBatch(selected, issues)
  return <section className="panel ho-panel" id="batch-trace" aria-labelledby="trace-title" data-testid="trace-panel">
    <div className="ho-panel-head">
      <div><h2 id="trace-title">按实交批次追溯领袋户</h2>
        <p>选择批次查看已领户；同一户分次领取的每一笔都保留明细并汇总。</p></div>
      <label className="field ho-trace-select"><span>追溯批次</span>
        <select data-testid="trace-batch-select" value={selected.id} onChange={event => onSelect(event.target.value)}>
          {views.map(view => <option key={view.id} value={view.id}>
            {view.name}（{view.crop} · {view.packs} 袋{view.sealed ? ' · 已封存' : ''}）
          </option>)}
        </select>
      </label>
    </div>
    {selected.sealed && selected.seal && <div className="ho-banner warn" role="status">
      <strong>该批次已封存（{selected.seal.reason}），封存的袋不能再发。</strong>
      <span>{rowTime(selected.seal.sealedAt)} 封存 · {selected.seal.detail || '无补充说明'}。以下为封存前按实交批次查到的领袋记录。</span>
    </div>}
    <div className="ho-trace-summary">
      <StatusPill tone={selected.sealed ? 'warn' : 'good'}>{selected.sealed ? '封存批' : '完好批'}</StatusPill>
      <span>批次总量 <strong>{selected.packs}</strong> 袋</span>
      <span>实交 <strong>{trace.totalBags}</strong> 袋 / <strong>{trace.totalVisits}</strong> 笔</span>
      <span>涉及领袋户 <strong>{trace.groups.length}</strong> 户</span>
      {selected.sealed && <span>封存余量 <strong className="ho-warn-text">{selected.remaining}</strong> 袋</span>}
    </div>
    {trace.groups.length === 0
      ? <div className="empty">该批次还没有实交记录。</div>
      : <div className="ho-trace-groups">
        {trace.groups.map(group => <article className="ho-trace-group" key={group.applicationId || group.household}
          data-testid={'trace-group-' + (group.applicationId || group.household)}>
          <header className="ho-trace-group-head">
            <h3>{group.household}</h3>
            <StatusPill tone={group.visits > 1 ? 'warn' : 'neutral'}>
              {group.visits > 1 ? `分次领取 ${group.visits} 次` : '领取 1 次'} · 累计 {group.bags} 袋
            </StatusPill>
          </header>
          <div className="table-scroll">
            <table aria-label={group.household + '领取明细'}>
              <thead><tr><th scope="col">领取时间</th><th scope="col">本次袋数</th><th scope="col">单号/备注</th></tr></thead>
              <tbody>{group.rows.map(row => <tr key={row.id} data-testid={'trace-row-' + row.id}>
                <td>{rowTime(row.at)}</td><td><strong>{row.bags}</strong> 袋</td>
                <td>{[row.orderNo, row.note].filter(Boolean).join(' · ') || '签包交接'}</td>
              </tr>)}</tbody>
            </table>
          </div>
        </article>)}
      </div>}
  </section>
}
