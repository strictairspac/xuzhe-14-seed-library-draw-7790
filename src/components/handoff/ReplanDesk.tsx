import { useEffect, useMemo, useState } from 'react'
import { controls, scenarios } from '../../domain/controls'
import { buildBatchViews } from '../../domain/handoff'
import { useWorkspace, workspace } from '../../store'
import { Button, StatusPill } from '../../library'
import FieldInput from '../FieldInput'
import ScenarioPicker from '../ScenarioPicker'
import MetricsStrip from '../MetricsStrip'
import type { Parameters, ReplacementPlan, ReplanJob } from '../../core/types'

const lineKindLabel = { replace: '受潮补配', preserve: '保住完好袋', reserve: '留种底量' } as const

function ReplanPlanView({ plan }: { plan: ReplacementPlan }) {
  return <div className="ho-plan" data-testid="replan-result">
    <h3>{plan.headline}</h3>
    <p>{plan.summary}</p>
    <MetricsStrip metrics={[
      { label: '受潮未领', value: plan.totalShortfall + ' 袋', detail: '封存批总量 − 已实交' },
      { label: '完好批补配', value: plan.totalReplace + ' 袋', detail: '按轮转签序补到领袋户' },
      { label: '保住完好配袋', value: plan.totalPreserve + ' 袋', detail: '原先配好的完好袋不重排' },
      { label: '锁定留种底量', value: plan.totalReserve + ' 袋', detail: '从完好批次先行锁定' },
    ]} />
    <ul className="ho-checks">
      {plan.checks.map(check => <li key={check.id} className={check.ok ? 'is-ok' : 'is-bad'}>
        <StatusPill tone={check.ok ? 'good' : 'warn'}>{check.ok ? '校验通过' : '需要处理'}</StatusPill>
        <div><strong>{check.label}</strong><p>{check.detail}</p></div>
      </li>)}
    </ul>
    {plan.crops.map(crop => <section className="ho-crop-plan" key={crop.crop}>
      <h4>{crop.crop} · 重算配袋明细</h4>
      <div className="table-scroll">
        <table className="ho-lines-table" aria-label={crop.crop + '重算明细'}>
          <thead><tr><th scope="col">类别</th><th scope="col">领袋户</th><th scope="col">完好批次</th>
            <th scope="col">袋数</th><th scope="col">说明</th></tr></thead>
          <tbody>{crop.lines.map(line => <tr key={line.key} data-testid={'plan-line-' + line.key}>
            <td><StatusPill tone={line.kind === 'replace' ? 'warn' : line.kind === 'reserve' ? 'neutral' : 'good'}>{lineKindLabel[line.kind]}</StatusPill></td>
            <td>{line.household ?? <strong>留种底量</strong>}</td>
            <td>{line.batchName}<small className="ho-cell-sub mono">{line.batchId}</small></td>
            <td><strong>{line.bags}</strong></td>
            <td>{line.detail}</td>
          </tr>)}</tbody>
        </table>
      </div>
    </section>)}
  </div>
}

export default function ReplanDesk() {
  const state = useWorkspace()
  const { items, extraBatches, issues, seals, jobs, role } = state
  const duty = role !== 'reader'
  const views = useMemo(() => buildBatchViews(items, extraBatches, seals, issues), [items, extraBatches, seals, issues])
  const sealedViews = views.filter(view => view.sealed)

  const [scenarioIndex, setScenarioIndex] = useState(0)
  const [values, setValues] = useState<Parameters>(() => ({ ...scenarios[0].values }))
  const [checked, setChecked] = useState<string[]>([])
  const [jobId, setJobId] = useState('')
  const [error, setError] = useState('')

  // 新封存的批次自动进入重算目标；已手动取消的选择保留
  useEffect(() => {
    setChecked(prev => {
      const ids = seals.map(seal => seal.batchId)
      const merged = [...new Set([...prev.filter(id => ids.includes(id) || seals.some(s => s.batchId === id)), ...ids])]
      return merged
    })
  }, [seals])

  const job: ReplanJob | null = jobs.find(item => item.id === jobId) ?? jobs[0] ?? null

  // 运行态每个检查点推进一次；提交后状态变化触发下一个检查点，中断/恢复都走持久化任务
  useEffect(() => {
    if (!job || job.status !== 'running') return
    const timer = window.setTimeout(() => workspace.advanceReplan(job.id), 260)
    return () => window.clearTimeout(timer)
  }, [job?.id, job?.cursor, job?.status])

  function chooseScenario(index: number) {
    setScenarioIndex(index)
    setValues({ ...scenarios[index].values })
    setError('')
  }

  function toggleTarget(id: string) {
    setChecked(prev => prev.includes(id) ? prev.filter(value => value !== id) : [...prev, id])
  }

  function start() {
    setError('')
    const result = workspace.startReplan({ parameters: values, scenario: scenarios[scenarioIndex].name, sealedBatchIds: checked })
    if (result.error) { setError(result.error); return }
    if (result.jobId) setJobId(result.jobId)
  }

  const progress = job ? Math.round((job.cursor / job.stageCount) * 100) : 0

  return <section className="panel ho-panel" aria-labelledby="replan-title" data-testid="replan-desk">
    <div className="ho-panel-head">
      <div><h2 id="replan-title">受潮批次重算 · 断点恢复</h2>
        <p>没领走的受潮袋用同品种完好批次重算；原已配好的完好袋与留种底量先行锁定。重算按品种分检查点保存，可中断、可恢复，封存批绝不参与新发。</p></div>
      {job && <StatusPill tone={job.status === 'done' ? 'good' : job.status === 'paused' || job.status === 'failed' ? 'warn' : 'neutral'}>
        {job.status === 'done' ? '重算完成' : job.status === 'paused' ? '已中断·可恢复' : job.status === 'failed' ? '重算失败' : '重算进行中'}
      </StatusPill>}
    </div>

    <div className="ho-replan-grid">
      <form className="ho-replan-form" noValidate onSubmit={event => { event.preventDefault(); start() }}>
        <h3>重算参数</h3>
        <ScenarioPicker active={scenarioIndex} onChoose={chooseScenario} />
        <div className="form-grid compact">
          {controls.map(field => <FieldInput key={field.key} field={field} value={values[field.key] ?? ''}
            onValue={value => setValues(prev => ({ ...prev, [field.key]: value }))} />)}
        </div>
        <fieldset className="ho-targets">
          <legend>重算目标（已封存批次）</legend>
          {sealedViews.length === 0 && <p className="ho-hint">尚未封存批次。请先在上方「批次台账」对受潮批次点击「封存该批」。</p>}
          {sealedViews.map(view => <label key={view.id}>
            <input type="checkbox" checked={checked.includes(view.id)} disabled={!duty} onChange={() => toggleTarget(view.id)}
              data-testid={'replan-target-' + view.id} />
            {view.name}（{view.crop} · 封存余量 {view.remaining} 袋）
          </label>)}
        </fieldset>
        <div className="actions">
          <Button primary type="submit" disabled={!duty || checked.length === 0} data-testid="replan-start">开始重算</Button>
          {job?.status === 'running' && <Button onClick={() => workspace.pauseReplan(job.id)} data-testid="replan-pause">中断重算</Button>}
          {job?.status === 'paused' && <Button primary onClick={() => workspace.resumeReplan(job.id)} data-testid="replan-resume">恢复重算</Button>}
        </div>
        {error && <p className="feedback" role="alert" data-testid="replan-error">{error}</p>}
        {!duty && <p className="ho-hint">访客身份不能发起重算。</p>}
      </form>

      <div className="ho-runner">
        {!job ? <div className="empty">发起重算后，这里会显示检查点进度、中断/恢复操作与重算结果。</div> : <>
          <div className="ho-progress" data-testid="replan-progress" data-cursor={job.cursor} data-stage={job.stageCount}>
            <div className="ho-progress-track"><div className="ho-progress-fill" style={{ width: progress + '%' }} /></div>
            <small>{job.cursor}/{job.stageCount} 个检查点 · {progress}%</small>
          </div>
          <ol className="ho-stages">
            {job.stageLabels.map((label, index) => {
              const state = index < job.cursor ? 'done' : index === job.cursor && job.status === 'running' ? 'current' : index === job.cursor ? 'waiting' : 'pending'
              return <li key={label} className={'ho-stage ' + state} data-testid={'replan-stage-' + index}>
                <span className="ho-stage-mark" aria-hidden="true">{state === 'done' ? '✓' : state === 'current' ? '…' : state === 'waiting' ? '❚❚' : index + 1}</span>
                <span>{label}</span>
              </li>
            })}
          </ol>
          <ul className="ho-logs" data-testid="replan-logs" aria-live="polite">
            {job.logs.slice(-7).map((log, index) => <li key={index}>{log}</li>)}
          </ul>
          {job.status === 'failed' && job.error && <p className="feedback" role="alert">{job.error}</p>}
          {jobs.length > 1 && <div className="ho-job-history" aria-label="历史重算任务">
            {jobs.slice(0, 5).map(item => <button type="button" key={item.id} className="run-choice" aria-pressed={job.id === item.id}
              onClick={() => setJobId(item.id)} data-testid={'replan-job-' + item.id}>
              <strong>{item.scenario}</strong><small>{item.id.slice(-6)} · {item.status}</small>
            </button>)}
          </div>}
          {job.plan && <ReplanPlanView plan={job.plan} />}
        </>}
      </div>
    </div>
  </section>
}
