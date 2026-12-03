import { useState } from 'react'
import { Link } from 'react-router-dom'
import { exportHandoff } from '../../core/exports'
import { meta, rowTime } from '../../core/workspace'
import { useWorkspace, workspace } from '../../store'
import { Button, StatusPill } from '../../library'
import ResultPanel from '../ResultPanel'

export default function VoucherDesk() {
  const { runs, role, handoffs } = useWorkspace()
  const [selected, setSelected] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const run = runs.find(row => row.id === selected) ?? runs[0]
  const signed = handoffs.find(handoff => handoff.runId === run?.id)

  if (!run) {
    return <section className="panel ho-panel"><h2>演算签发凭证</h2>
      <div className="empty">暂无结果。<Link className="app-link" to="/workbench">前往{meta.modules[2]}</Link></div>
    </section>
  }

  return <section className="panel ho-panel" aria-labelledby="voucher-title">
    <div className="ho-panel-head">
      <div><h2 id="voucher-title">演算历史与交接凭证</h2>
        <p>检查输入快照和演算结论，复核员签发并导出交接凭证；台账中的封存、流水与重算结果可另行导出留档。</p></div>
      <StatusPill tone={signed ? 'good' : 'neutral'}>{signed ? '已签发' : '待签发'}</StatusPill>
    </div>
    <div className="work-grid ho-voucher-grid">
      <div className="result-stack">
        <section className="panel ho-inner-panel"><h2>演算历史</h2>
          <div className="run-list">{runs.map(row => <button key={row.id} type="button"
            className="run-choice" aria-pressed={run.id === row.id}
            onClick={() => { setSelected(row.id); setNote(''); setError('') }}>
            <strong>{row.scenario}</strong><small>{rowTime(row.at)} · {row.inputs.length} 条输入</small>
          </button>)}</div>
        </section>
        <section className="panel ho-inner-panel">
          <div className="actions"><h2>交接凭证</h2></div>
          {signed ? <p className="signed-note">{signed.note}<br /><small>{rowTime(signed.at)}</small></p>
            : <label className="field"><span>交接说明</span><textarea rows={3} disabled={role !== 'reviewer'}
              value={note} onChange={event => setNote(event.target.value)} /></label>}
          <div className="actions action-row">
            {!signed && <Button primary disabled={role !== 'reviewer'} onClick={() => setError(workspace.sign(run.id, note))}>{meta.handoff}</Button>}
            <Button onClick={() => exportHandoff(run, signed)} disabled={!signed || role === 'reader'}>导出凭证</Button>
          </div>
          {error && <p className="feedback" role="alert">{error}</p>}
          {!signed && role !== 'reviewer' && <p>请切换到复核员签发。</p>}
        </section>
      </div>
      <ResultPanel result={run.result} />
    </div>
  </section>
}
