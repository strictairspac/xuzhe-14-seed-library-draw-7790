import type { Handoff, Snapshot, State } from './types'
import { meta } from './workspace'

function downloadJson(filename: string, payload: unknown) {
  const text = JSON.stringify(payload, null, 2)
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json;charset=utf-8' }))
  const anchor = Object.assign(document.createElement('a'), {
    href: url,
    download: filename,
  })
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function exportHandoff(run: Snapshot, handoff?: Handoff) {
  downloadJson(meta.slug + '-' + run.id.slice(0, 8) + '.json', { workspace: meta.title, run, handoff: handoff ?? null })
}

/** 导出批次封存、实交流水、旧单核验与重算任务/结果，供交接留档 */
export function exportHandoffLedger(state: State) {
  const doneJobs = state.jobs.filter(job => job.status === 'done')
  const payload = {
    workspace: meta.title,
    exportedAt: new Date().toISOString(),
    seals: state.seals,
    issues: state.issues,
    extraBatches: state.extraBatches,
    legacyPending: state.issues.filter(issue => issue.state === 'pending_batch'),
    replanJobs: state.jobs.map(job => ({
      id: job.id, at: job.at, scenario: job.scenario, parameters: job.parameters,
      sealedBatchIds: job.sealedBatchIds, status: job.status, cursor: job.cursor,
      stageCount: job.stageCount, logs: job.logs, plan: job.plan, error: job.error,
    })),
    latestPlan: doneJobs[0]?.plan ?? state.jobs.find(job => job.plan)?.plan ?? null,
  }
  downloadJson(meta.slug + '-handoff-ledger-' + new Date().toISOString().slice(0, 10) + '.json', payload)
}
