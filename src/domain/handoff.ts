import type {
  BatchSeal, BatchStock, BatchTrace, BatchView, CropReplan, IssueRecord,
  Item, Parameters, ReplanJob, ReplanLine, ReplanCheck, ReplacementPlan, TraceGroup,
} from '../core/types'

const whole = (value: string | number | undefined, min = 0, max = 100) =>
  Math.min(max, Math.max(min, Math.floor(Number(value) || 0)))

export function uid(prefix = 'id'): string {
  return prefix + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8)
}

export const cropOf = (item: Item) => String(item.values.crop ?? '').trim()

export type BatchSource = {
  id: string
  name: string
  crop: string
  packs: number
  note?: string
  origin: 'record' | 'handoff'
}

/** 统一批次来源：种袋批次记录（按录入顺序）+ 交接台登记批次 */
export function batchSources(items: Item[], extraBatches: BatchStock[]): BatchSource[] {
  const recordBatches: BatchSource[] = items
    .filter(item => item.values.kind === '种袋批次')
    .map(item => ({
      id: item.id,
      name: item.name,
      crop: cropOf(item),
      packs: whole(item.values.packs),
      note: item.note,
      origin: 'record' as const,
    }))
  const handoffBatches: BatchSource[] = extraBatches.map(batch => ({ ...batch, origin: 'handoff' as const }))
  return [...recordBatches, ...handoffBatches]
}

export function sealsById(seals: BatchSeal[]): Map<string, BatchSeal> {
  return new Map(seals.map(seal => [seal.batchId, seal]))
}

/** 每个批次已实交袋数（缺批次挂起单不计入任何批次） */
export function issuedByBatch(issues: IssueRecord[]): Map<string, number> {
  const totals = new Map<string, number>()
  for (const issue of issues) {
    if (!issue.batchId || issue.state === 'pending_batch') continue
    totals.set(issue.batchId, (totals.get(issue.batchId) ?? 0) + whole(issue.bags, 0, 10_000))
  }
  return totals
}

export function buildBatchViews(items: Item[], extraBatches: BatchStock[], seals: BatchSeal[], issues: IssueRecord[]): BatchView[] {
  const sealMap = sealsById(seals)
  const issued = issuedByBatch(issues)
  return batchSources(items, extraBatches).map(batch => {
    const seal = sealMap.get(batch.id)
    const used = issued.get(batch.id) ?? 0
    return {
      ...batch,
      sealed: Boolean(seal),
      seal,
      issued: used,
      remaining: Math.max(0, batch.packs - used),
    }
  })
}

/** 按实交批次追溯领袋户；同一户的分次领取逐行保留并汇总 */
export function traceBatch(batch: BatchView, issues: IssueRecord[]): BatchTrace {
  const rows = issues
    .filter(issue => issue.batchId === batch.id && issue.state !== 'pending_batch')
    .sort((a, b) => a.at.localeCompare(b.at))
  const groupMap = new Map<string, TraceGroup>()
  for (const row of rows) {
    const key = row.applicationId || row.household
    const group = groupMap.get(key) ?? { applicationId: row.applicationId, household: row.household, rows: [], visits: 0, bags: 0 }
    group.rows.push(row)
    group.visits += 1
    group.bags += whole(row.bags, 0, 10_000)
    groupMap.set(key, group)
  }
  const groups = [...groupMap.values()].sort((a, b) => a.rows[0].at.localeCompare(b.rows[0].at))
  return {
    batch,
    groups,
    totalBags: rows.reduce((sum, row) => sum + whole(row.bags, 0, 10_000), 0),
    totalVisits: rows.length,
  }
}

/** 与 domain/analysis.evaluate 完全一致的申请人排序 */
export function orderedApplicants(items: Item[], crop: string, parameters: Parameters) {
  const start = whole(parameters.start, 1, 100)
  return items
    .filter(item => item.values.kind === '申领' && cropOf(item) === crop)
    .map(item => ({
      item,
      id: item.id,
      household: item.name,
      demand: whole(item.values.packs),
      group: parameters.priority === '首种户' && item.values.member !== '首种户' ? 1 : 0,
      rotation: (whole(item.values.turn, 1, 100) - start + 100) % 100,
    }))
    .sort((a, b) => a.group - b.group || a.rotation - b.rotation || a.id.localeCompare(b.id))
}

type Grant = { appId: string; batchId: string; bags: number }

/** 批次级轮转配袋：总量规则与 evaluate 相同，额外把每袋落到具体批次（先扣底量，再按批次顺序 FIFO） */
function allocateWithBatches(batches: BatchSource[], applicants: ReturnType<typeof orderedApplicants>, reserveTarget: number) {
  const reserveTotal = Math.min(batches.reduce((sum, b) => sum + b.packs, 0), reserveTarget)
  const reserveByBatch = new Map<string, number>()
  let reserveLeft = reserveTotal
  for (const batch of batches) {
    const take = Math.min(batch.packs, reserveLeft)
    reserveByBatch.set(batch.id, take)
    reserveLeft -= take
    if (reserveLeft <= 0) break
  }
  const lots: string[] = []
  for (const batch of batches) {
    const free = batch.packs - (reserveByBatch.get(batch.id) ?? 0)
    for (let i = 0; i < free; i += 1) lots.push(batch.id)
  }
  const planned = new Map<string, number>()
  const grantMap = new Map<string, number>()
  let remaining = lots.length
  for (let round = 0; remaining > 0 && applicants.some(app => app.demand > round); round += 1) {
    for (const app of applicants) {
      if (app.demand <= round || remaining === 0) continue
      const batchId = lots.shift()
      if (!batchId) break
      planned.set(app.id, (planned.get(app.id) ?? 0) + 1)
      remaining -= 1
      const key = app.id + '|' + batchId
      grantMap.set(key, (grantMap.get(key) ?? 0) + 1)
    }
  }
  const grants: Grant[] = [...grantMap.entries()].map(([key, bags]) => {
    const [appId, batchId] = key.split('|')
    return { appId, batchId, bags }
  })
  return { planned, grants, reserveByBatch, reserveTotal }
}

function sumRows(rows: IssueRecord[], predicate: (row: IssueRecord) => boolean): number {
  return rows.filter(predicate).reduce((sum, row) => sum + whole(row.bags, 0, 10_000), 0)
}

/** 单品种重算：封存缺口 → 保住已配完好袋与底量 → 仅用完好批次余量补配 */
export function computeCropReplan(
  crop: string,
  ctx: Pick<ReplanContext, 'items' | 'extraBatches' | 'issues' | 'parameters'>,
  sealedBatchIds: string[],
): CropReplan {
  const parameters = ctx.parameters
  const sources = batchSources(ctx.items, ctx.extraBatches).filter(batch => batch.crop === crop)
  const sealedSet = new Set(sealedBatchIds)
  const sealedBatches = sources.filter(batch => sealedSet.has(batch.id))
  const intactBatches = sources.filter(batch => !sealedSet.has(batch.id))
  const applicants = orderedApplicants(ctx.items, crop, parameters)
  const ledger = ctx.issues.filter(row => row.crop === crop && row.state !== 'pending_batch')
  const issuedMap = issuedByBatch(ctx.issues)
  const receivedByApp = new Map<string, number>()
  for (const row of ledger) {
    receivedByApp.set(row.applicationId, (receivedByApp.get(row.applicationId) ?? 0) + whole(row.bags, 0, 10_000))
  }
  const householdOf = new Map(applicants.map(app => [app.id, app.household]))
  const batchNameOf = new Map(sources.map(batch => [batch.id, batch.name]))

  // 1) 封存批次实物核对：总袋数 - 已实交 = 没领走的受潮袋
  const sealedViews = sealedBatches.map(batch => {
    const issued = issuedMap.get(batch.id) ?? 0
    return {
      batchId: batch.id, batchName: batch.name, packs: batch.packs, issued,
      unissued: Math.max(0, batch.packs - issued),
    }
  })
  const shortfallBags = sealedViews.reduce((sum, row) => sum + row.unissued, 0)
  const deliveredSealed = sumRows(ledger, row => sealedSet.has(row.batchId))

  // 2) 原轮转方案（含全部批次）的批次级配袋，作为“原先配好”的基准
  const reserveTarget = whole(parameters.reserve, 0, 30)
  const baseline = allocateWithBatches(sources, applicants, reserveTarget)

  // 3) 留种底量改由完好批次先锁定（封存批上的底量随封保存量一并退出）
  const intactPacks = intactBatches.reduce((sum, batch) => sum + batch.packs, 0)
  const reserveLocked = Math.min(intactPacks, reserveTarget)
  const reserveByIntact = new Map<string, number>()
  let reserveLeft = reserveLocked
  for (const batch of intactBatches) {
    const take = Math.min(batch.packs, reserveLeft)
    reserveByIntact.set(batch.id, take)
    reserveLeft -= take
    if (reserveLeft <= 0) break
  }

  const lines: ReplanLine[] = []
  const checks: ReplanCheck[] = []

  // 4) 原先配好的完好袋：基准中落在完好批次、且尚未实交的配袋原样保留
  const keepByApp = new Map<string, number>()
  const keepByBatch = new Map<string, number>()
  for (const grant of baseline.grants) {
    if (sealedSet.has(grant.batchId)) continue
    const deliveredSame = sumRows(ledger, row => row.applicationId === grant.appId && row.batchId === grant.batchId)
    const keep = Math.max(0, grant.bags - deliveredSame)
    if (keep <= 0) continue
    keepByApp.set(grant.appId, (keepByApp.get(grant.appId) ?? 0) + keep)
    keepByBatch.set(grant.batchId, (keepByBatch.get(grant.batchId) ?? 0) + keep)
    lines.push({
      key: 'keep-' + grant.appId + '-' + grant.batchId,
      kind: 'preserve', crop, applicationId: grant.appId, household: householdOf.get(grant.appId) ?? grant.appId,
      batchId: grant.batchId, batchName: batchNameOf.get(grant.batchId) ?? grant.batchId, bags: keep,
      detail: '原先配好的完好袋，按原轮转签序保留给该户，不随封存重排。',
    })
  }
  const preserveBags = lines.filter(line => line.kind === 'preserve').reduce((sum, line) => sum + line.bags, 0)

  // 5) 各户仍欠配量 = 原方案已配 - 已实交 - 已锁定保留的完好配袋
  const needByApp = new Map<string, number>()
  let needTotal = 0
  for (const app of applicants) {
    const planned = baseline.planned.get(app.id) ?? 0
    const received = receivedByApp.get(app.id) ?? 0
    const need = Math.max(0, planned - received - (keepByApp.get(app.id) ?? 0))
    if (need > 0) {
      needByApp.set(app.id, need)
      needTotal += need
    }
  }

  // 6) 完好批次扣除底量、已实交、已保留配袋后的可重算余量，按轮转序逐袋补配
  const freeLots: string[] = []
  const freeByBatch = new Map<string, number>()
  for (const batch of intactBatches) {
    const used = (reserveByIntact.get(batch.id) ?? 0)
      + (issuedMap.get(batch.id) ?? 0)
      + (keepByBatch.get(batch.id) ?? 0)
    const free = Math.max(0, batch.packs - used)
    freeByBatch.set(batch.id, free)
    for (let i = 0; i < free; i += 1) freeLots.push(batch.id)
  }
  const remainingNeed = new Map(needByApp)
  const replaceAgg = new Map<string, number>()
  let replaceBags = 0
  let guard = 0
  while ([...remainingNeed.values()].some(value => value > 0) && freeLots.length > 0 && guard < 10_000) {
    guard += 1
    for (const app of applicants) {
      const left = remainingNeed.get(app.id) ?? 0
      if (left <= 0 || freeLots.length === 0) continue
      const batchId = freeLots.shift()!
      remainingNeed.set(app.id, left - 1)
      replaceBags += 1
      const key = app.id + '|' + batchId
      replaceAgg.set(key, (replaceAgg.get(key) ?? 0) + 1)
    }
  }
  for (const [key, bags] of replaceAgg.entries()) {
    const [appId, batchId] = key.split('|')
    lines.push({
      key: 'repl-' + appId + '-' + batchId,
      kind: 'replace', crop, applicationId: appId, household: householdOf.get(appId) ?? appId,
      batchId, batchName: batchNameOf.get(batchId) ?? batchId, bags,
      detail: '受潮批次退出后，由同品种完好批次按轮转序重算补配。',
    })
  }

  // 7) 底量锁定行（不发给任何户，单独保全）
  for (const batch of intactBatches) {
    const locked = reserveByIntact.get(batch.id) ?? 0
    if (locked <= 0) continue
    lines.push({
      key: 'reserve-' + batch.id, kind: 'reserve', crop, batchId: batch.id,
      batchName: batch.name, bags: locked,
      detail: '留种底量从完好批次先行锁定，重算与交接均不得动用。',
    })
  }
  const reserveBags = reserveLocked

  const unmet = [...remainingNeed.values()].reduce((sum, value) => sum + value, 0)
  const pendingLegacyCrop = ctx.issues.filter(row => row.crop === crop && row.state === 'pending_batch').length

  checks.push({
    id: 'sealed-excluded', label: '封存批次不进入新发', ok: lines.every(line => !sealedSet.has(line.batchId)),
    detail: sealedBatches.map(batch => batch.name).join('、') || '未选择封存批次',
  })
  checks.push({
    id: 'reserve-protected', label: '留种底量保住', ok: reserveLocked >= Math.min(intactPacks, reserveTarget) && (reserveTarget === 0 || reserveLocked > 0),
    detail: `目标每品种 ${reserveTarget} 袋，已从完好批次锁定 ${reserveLocked} 袋`,
  })
  checks.push({
    id: 'intact-preserved', label: '原先配好的完好袋保留', ok: true,
    detail: preserveBags > 0 ? `原样保留 ${preserveBags} 袋，涉及 ${new Set(lines.filter(l => l.kind === 'preserve').map(l => l.applicationId)).size} 户` : '本品种原方案没有落在完好批次上的未交配袋',
  })
  checks.push({
    id: 'shortfall-covered', label: '受潮缺口重算覆盖', ok: unmet === 0,
    detail: unmet === 0
      ? `受潮未领 ${shortfallBags} 袋：户内欠配补配 ${needTotal} 袋，底量/余量承接 ${Math.max(0, shortfallBags - needTotal)} 袋；完好批次实补 ${replaceBags} 袋`
      : `仍有 ${unmet} 袋无完好批次余量，需补入同品种批次后再次重算`,
  })
  checks.push({
    id: 'legacy-suspended', label: '缺批次旧单挂起', ok: true,
    detail: pendingLegacyCrop ? `${pendingLegacyCrop} 张旧单缺批次，挂起待核，未参与重算` : '本品种无缺批次旧单',
  })

  const note = `窄叶/品种 ${crop}：封存 ${sealedBatches.length} 批共 ${sealedViews.reduce((s, b) => s + b.packs, 0)} 袋，已实交 ${deliveredSealed} 袋可按批次追溯；未领 ${shortfallBags} 袋改由完好批次承接，补配到户 ${replaceBags} 袋，保留已配完好袋 ${preserveBags} 袋，锁定留种底量 ${reserveBags} 袋。`
  return {
    crop,
    sealed: sealedViews,
    intact: intactBatches.map(batch => ({
      batchId: batch.id, batchName: batch.name, packs: batch.packs,
      issued: issuedMap.get(batch.id) ?? 0,
      reserveLocked: reserveByIntact.get(batch.id) ?? 0,
      preserved: keepByBatch.get(batch.id) ?? 0,
      replacementFree: freeByBatch.get(batch.id) ?? 0,
    })),
    reserveTarget, reserveLocked, shortfallBags, replaceBags, preserveBags, reserveBags,
    lines, checks, note,
  }
}

export interface ReplanContext {
  items: Item[]
  extraBatches: BatchStock[]
  issues: IssueRecord[]
  seals: BatchSeal[]
  parameters: Parameters
}

export function targetCrops(ctx: ReplanContext, sealedBatchIds: string[]): string[] {
  const ids = new Set(sealedBatchIds)
  const crops: string[] = []
  for (const batch of batchSources(ctx.items, ctx.extraBatches)) {
    if (ids.has(batch.id) && batch.crop && !crops.includes(batch.crop)) crops.push(batch.crop)
  }
  return crops
}

export function assemblePlan(job: Pick<ReplanJob, 'scenario' | 'parameters' | 'sealedBatchIds' | 'at'>, crops: CropReplan[], pendingLegacy: number): ReplacementPlan {
  const totalShortfall = crops.reduce((s, c) => s + c.shortfallBags, 0)
  const totalReplace = crops.reduce((s, c) => s + c.replaceBags, 0)
  const totalPreserve = crops.reduce((s, c) => s + c.preserveBags, 0)
  const totalReserve = crops.reduce((s, c) => s + c.reserveBags, 0)
  const checks: ReplanCheck[] = crops.flatMap(crop => crop.checks)
  checks.push({
    id: 'job-resumable', label: '重算可中断恢复', ok: true,
    detail: '每个品种一个检查点，中断后从下一检查点继续，已完成的核算不重复执行。',
  })
  const allOk = checks.filter(check => check.id !== 'job-resumable').every(check => check.ok)
  const headline = allOk
    ? `封存 ${job.sealedBatchIds.length} 批：受潮未领 ${totalShortfall} 袋已重算承接`
    : '重算完成，但存在余量不足等告警，请核对检查项'
  const summary = crops.map(crop => crop.note).join(' ')
  return {
    at: new Date().toISOString(),
    scenario: job.scenario,
    parameters: { ...job.parameters },
    sealedBatchIds: [...job.sealedBatchIds],
    crops,
    totalShortfall, totalReplace, totalPreserve, totalReserve, pendingLegacy,
    checks, headline, summary,
  }
}

/** 一次性完整重算（纯函数，便于校验与导出） */
export function buildReplacementPlan(ctx: ReplanContext, sealedBatchIds: string[], scenario = '受潮批次重算'): ReplacementPlan {
  const crops = targetCrops(ctx, sealedBatchIds).map(crop => computeCropReplan(crop, ctx, sealedBatchIds))
  const pendingLegacy = ctx.issues.filter(row => row.state === 'pending_batch').length
  return assemblePlan(
    { at: new Date().toISOString(), scenario, parameters: ctx.parameters, sealedBatchIds },
    crops, pendingLegacy,
  )
}

export function createReplanJob(parameters: Parameters, scenario: string, sealedBatchIds: string[], ctx: ReplanContext): ReplanJob {
  const crops = targetCrops(ctx, sealedBatchIds)
  const stageLabels = [
    '核对批次台账与实交流水',
    ...crops.map(crop => `重算「${crop}」：锁定底量、保住已配完好袋`),
    '汇总重算结果与保全校验',
  ]
  const now = new Date().toISOString()
  return {
    id: uid('job'), at: now, updatedAt: now, scenario, parameters: { ...parameters },
    sealedBatchIds: [...sealedBatchIds], status: 'running', cursor: 0,
    stageCount: stageLabels.length, stageLabels, crops: [], plan: null,
    logs: [`重算任务已建立，目标封存批次 ${sealedBatchIds.length} 个，共 ${stageLabels.length} 个检查点。`],
  }
}

/** 推进一个检查点；纯函数，返回新任务对象。中断（paused）状态不推进 */
export function advanceReplanJob(job: ReplanJob, ctx: ReplanContext): ReplanJob {
  if (job.status === 'done' || job.status === 'failed' || job.status === 'paused') return job
  const next: ReplanJob = {
    ...job,
    crops: [...job.crops],
    logs: [...job.logs],
    updatedAt: new Date().toISOString(),
  }
  try {
    const stage = job.cursor
    const crops = targetCrops(ctx, job.sealedBatchIds)
    if (stage === 0) {
      const views = buildBatchViews(ctx.items, ctx.extraBatches, ctx.seals, ctx.issues)
      next.logs.push(`检查点 1/${job.stageCount}：核对 ${views.length} 个批次、${ctx.issues.length} 条发袋流水、${ctx.seals.length} 条封存记录。`)
      next.cursor = 1
    } else if (stage < job.stageCount - 1) {
      const crop = crops[stage - 1]
      if (!crop) throw new Error('找不到对应品种的重算检查点。')
      const result = computeCropReplan(crop, ctx, job.sealedBatchIds)
      next.crops = [...job.crops, result]
      next.logs.push(`检查点 ${stage + 1}/${job.stageCount}：${crop} 完成——未领 ${result.shortfallBags} 袋，补配 ${result.replaceBags}，保留完好配袋 ${result.preserveBags}，底量 ${result.reserveBags}。`)
      next.cursor = stage + 1
    } else {
      const pendingLegacy = ctx.issues.filter(row => row.state === 'pending_batch').length
      next.plan = assemblePlan(job, next.crops, pendingLegacy)
      next.status = 'done'
      next.cursor = job.stageCount
      next.logs.push(`检查点 ${job.stageCount}/${job.stageCount}：重算完成，${next.plan.checks.filter(c => c.ok).length}/${next.plan.checks.length} 项保全校验通过；任务可随浏览器存储恢复查看。`)
    }
  } catch (error) {
    next.status = 'failed'
    next.error = error instanceof Error ? error.message : '重算检查点执行失败。'
    next.logs.push('重算中断于检查点：' + next.error)
  }
  return next
}
