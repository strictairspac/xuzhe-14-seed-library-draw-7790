import { fields } from '../domain/records'
import { controls } from '../domain/controls'
import {
  advanceReplanJob, buildBatchViews, createReplanJob,
} from '../domain/handoff'
import { readState, writeState } from './storage'
import { createInitialState } from './initial-state'
import { createSnapshot } from './snapshots'
import { validateFields } from './validation'
import type { BatchSeal, Item, Parameters, ReplanJob, State } from './types'

export type ActionResult = { error: string; jobId?: string }

export function createWorkspace() {
  let current: State = readState() ?? createInitialState()
  const observers = new Set<() => void>()

  function commit(next: State) {
    const error = writeState(next)
    if (!error) {
      current = next
      for (const refresh of observers) refresh()
    }
    return error
  }

  function context() {
    return {
      items: current.items,
      extraBatches: current.extraBatches,
      issues: current.issues,
      seals: current.seals,
      parameters: {} as Parameters,
    }
  }

  return {
    state: () => current,
    subscribe(refresh: () => void) {
      observers.add(refresh)
      return () => { observers.delete(refresh) }
    },
    role(role: State['role']) { return commit({ ...current, role }) },
    save(source: Item) {
      if (current.role !== 'operator') return '当前身份仅可查看原始记录。'
      const item = { ...source, name: source.name.trim(), group: source.group.trim(), values: { ...source.values } }
      if (!item.name || !item.group) return '请填写记录名称和分组。'
      const error = validateFields(fields, item.values)
      if (error) return error
      if (!item.id) return commit({ ...current, items: [...current.items, { ...item, id: crypto.randomUUID() }] })
      return commit({ ...current, items: current.items.map(existing => existing.id === item.id ? item : existing) })
    },
    remove(id: string) {
      if (current.role !== 'operator') return '当前身份仅可查看原始记录。'
      return commit({ ...current, items: current.items.filter(item => item.id !== id) })
    },
    run(parameters: Parameters, scenario: string, selected: string[]) {
      if (current.role === 'reader') return '访客仅可查看已有结论。'
      const items = current.items.filter(item => selected.includes(item.id))
      if (!items.length) return '请至少选择一条记录。'
      const error = validateFields(controls, parameters)
      if (error) return error
      try {
        const run = createSnapshot(items, parameters, scenario)
        run.itemIds = items.map(item => item.id)
        return commit({ ...current, runs: [run, ...current.runs] })
      } catch {
        return '演算未完成，请检查当前输入和参数。'
      }
    },
    sign(runId: string, note: string) {
      if (current.role !== 'reviewer') return '请切换到复核员后签发。'
      if (!note.trim()) return '请填写交接说明。'
      if (!current.runs.some(run => run.id === runId)) return '这份演算记录已经不存在。'
      if (current.handoffs.some(handoff => handoff.runId === runId)) return '这份记录已签发。'
      const handoffs = [{ runId, at: new Date().toISOString(), note: note.trim() }, ...current.handoffs]
      return commit({ ...current, handoffs })
    },

    // ---------- 发袋交接：批次封存 ----------
    sealBatch(batchId: string, reason: string, detail: string): string {
      if (current.role === 'reader') return '访客仅可查看交接台账。'
      const views = buildBatchViews(current.items, current.extraBatches, current.seals, current.issues)
      const batch = views.find(view => view.id === batchId)
      if (!batch) return '找不到该批次记录。'
      if (batch.sealed) return '该批次已经封存，不能重复封存。'
      if (!reason.trim()) return '请选择受潮/异常原因。'
      const seal: BatchSeal = {
        batchId, reason: reason.trim(), detail: detail.trim(),
        sealedAt: new Date().toISOString(), sealedBy: current.role,
      }
      const error = commit({ ...current, seals: [...current.seals, seal] })
      return error || ''
    },

    // ---------- 发袋交接：实交流水（含分次领取） ----------
    recordIssue(input: { batchId: string; applicationId: string; bags: number; note?: string }): string {
      if (current.role === 'reader') return '访客仅可查看交接台账。'
      const bags = Math.floor(Number(input.bags))
      if (!Number.isFinite(bags) || bags < 1) return '本次领取袋数至少为 1 袋。'
      const views = buildBatchViews(current.items, current.extraBatches, current.seals, current.issues)
      const batch = views.find(view => view.id === input.batchId)
      if (!batch) return '请选择实交批次。'
      if (batch.sealed) return `「${batch.name}」已封存，封存的袋不能再发。`
      if (bags > batch.remaining) return `该批次仅剩 ${batch.remaining} 袋可发，本次不能登记 ${bags} 袋。`
      const application = current.items.find(item => item.id === input.applicationId && item.values.kind === '申领')
      if (!application) return '请选择领袋户（申领记录）。'
      const crop = String(application.values.crop ?? '').trim()
      if (crop !== batch.crop) return '领袋户申请品种与实交批次品种不一致，不跨品种发放。'
      const issue = {
        id: crypto.randomUUID(),
        at: new Date().toISOString(),
        batchId: batch.id,
        applicationId: application.id,
        household: application.name,
        crop,
        bags,
        state: 'confirmed' as const,
        note: input.note?.trim() || undefined,
        createdBy: current.role,
      }
      return commit({ ...current, issues: [...current.issues, issue] }) || ''
    },

    // ---------- 旧单缺批次：挂起待核 → 查清补批次 ----------
    resolveLegacyIssue(issueId: string, batchId: string): string {
      if (current.role === 'reader') return '访客仅可查看交接台账。'
      const legacy = current.issues.find(issue => issue.id === issueId)
      if (!legacy) return '找不到这张旧单。'
      if (legacy.state !== 'pending_batch') return '该旧单已经核验补批。'
      const batch = buildBatchViews(current.items, current.extraBatches, current.seals, current.issues)
        .find(view => view.id === batchId)
      if (!batch) return '请选择查清后的实交批次。'
      if (batch.crop !== legacy.crop) return '补核批次与旧单品种不一致。'
      const issues = current.issues.map(issue => issue.id === issueId ? {
        ...issue,
        batchId: batch.id,
        state: 'resolved' as const,
        resolvedBatchId: batch.id,
        resolvedAt: new Date().toISOString(),
      } : issue)
      return commit({ ...current, issues }) || ''
    },

    // ---------- 受潮重算：检查点任务，可中断/恢复 ----------
    startReplan(input: { parameters: Parameters; scenario: string; sealedBatchIds: string[] }): ActionResult {
      if (current.role === 'reader') return { error: '访客仅可查看重算结果。' }
      const error = validateFields(controls, input.parameters)
      if (error) return { error }
      const sealed = new Set(current.seals.map(seal => seal.batchId))
      const ids = [...new Set(input.sealedBatchIds)].filter(id => sealed.has(id))
      if (!ids.length) return { error: '请先在发袋交接页面封存受潮批次，再发起重算。' }
      const job = createReplanJob(input.parameters, input.scenario, ids, context())
      const commitError = commit({ ...current, jobs: [job, ...current.jobs] })
      if (commitError) return { error: commitError }
      return { error: '', jobId: job.id }
    },
    advanceReplan(jobId: string) {
      const job = current.jobs.find(item => item.id === jobId)
      if (!job || job.status !== 'running') return
      const next = advanceReplanJob(job, { ...context(), parameters: job.parameters })
      commit({ ...current, jobs: current.jobs.map(item => item.id === jobId ? next : item) })
    },
    pauseReplan(jobId: string) {
      const job = current.jobs.find(item => item.id === jobId)
      if (!job || job.status !== 'running') return
      const next: ReplanJob = {
        ...job, status: 'paused', updatedAt: new Date().toISOString(),
        logs: [...job.logs, '重算已中断：检查点已保存，可随时恢复。'],
      }
      commit({ ...current, jobs: current.jobs.map(item => item.id === jobId ? next : item) })
    },
    resumeReplan(jobId: string): string {
      const job = current.jobs.find(item => item.id === jobId)
      if (!job) return '找不到重算任务。'
      if (job.status === 'done') return ''
      const next: ReplanJob = {
        ...job, status: 'running', updatedAt: new Date().toISOString(),
        logs: [...job.logs, `从检查点 ${job.cursor}/${job.stageCount} 恢复重算，已完成步骤不重复。`],
      }
      return commit({ ...current, jobs: current.jobs.map(item => item.id === jobId ? next : item) }) || ''
    },
  }
}

export const workspace = createWorkspace()
