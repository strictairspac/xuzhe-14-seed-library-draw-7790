export type InputValue = string | number
export type Field = { key: string; label: string; type: 'number' | 'text' | 'select'; unit?: string; min?: number; max?: number; step?: number; options?: string[] }
export type Item = { id: string; name: string; group: string; values: Record<string, InputValue>; note: string }
export type Scenario = { name: string; description: string; values: Record<string, InputValue> }
export type Tone = 'good' | 'warn' | 'neutral'
export type Finding = { id: string; title: string; detail: string; value: string; tone: Tone }
export type Metric = { label: string; value: string; detail: string }
export type Mark = { label: string; value: number; limit?: number; group?: string }
export type Plot = { title: string; unit: string; marks: Mark[]; variant: 'bars' | 'line' | 'range' | 'matrix' | 'stack' }
export type Result = { headline: string; summary: string; metrics: Metric[]; findings: Finding[]; plot: Plot }
export type Parameters = Record<string, InputValue>

export type Role = 'operator' | 'reviewer' | 'reader'
export type Snapshot = { id: string; at: string; scenario: string; parameters: Parameters; inputs: string[]; itemIds?: string[]; result: Result }
export type Handoff = { runId: string; at: string; note: string }
export type State = {
  items: Item[]
  runs: Snapshot[]
  handoffs: Handoff[]
  role: Role
  seals: BatchSeal[]
  issues: IssueRecord[]
  extraBatches: BatchStock[]
  jobs: ReplanJob[]
}

/** 交接台登记的批次库存（种袋批次记录 Item 之外的完好批次台账行） */
export type BatchStock = {
  id: string
  name: string
  crop: string
  packs: number
  note?: string
}

/** 批次封存记录：封存后该批不得再登记新发 */
export type BatchSeal = {
  batchId: string
  reason: string
  detail: string
  sealedAt: string
  sealedBy: Role
}

/** 发袋流水（实交记录）。batchId 为空且 state=pending_batch 即缺批次旧单，挂起待核 */
export type IssueState = 'confirmed' | 'pending_batch' | 'resolved'
export type IssueRecord = {
  id: string
  at: string
  batchId: string
  orderNo?: string
  applicationId: string
  household: string
  crop: string
  bags: number
  state: IssueState
  note?: string
  createdBy?: Role
  resolvedAt?: string
  resolvedBatchId?: string
}

export type ReplanLineKind = 'replace' | 'preserve' | 'reserve'
export type ReplanLine = {
  key: string
  kind: ReplanLineKind
  crop: string
  applicationId?: string
  household?: string
  batchId: string
  batchName: string
  bags: number
  detail: string
}

export type ReplanCheck = { id: string; label: string; ok: boolean; detail: string }

export type CropReplan = {
  crop: string
  sealed: { batchId: string; batchName: string; packs: number; issued: number; unissued: number; reason?: string }[]
  intact: { batchId: string; batchName: string; packs: number; issued: number; reserveLocked: number; preserved: number; replacementFree: number }[]
  reserveTarget: number
  reserveLocked: number
  shortfallBags: number
  replaceBags: number
  preserveBags: number
  reserveBags: number
  lines: ReplanLine[]
  checks: ReplanCheck[]
  note: string
}

export type ReplacementPlan = {
  at: string
  scenario: string
  parameters: Parameters
  sealedBatchIds: string[]
  crops: CropReplan[]
  totalShortfall: number
  totalReplace: number
  totalPreserve: number
  totalReserve: number
  pendingLegacy: number
  checks: ReplanCheck[]
  headline: string
  summary: string
}

export type ReplanJobStatus = 'running' | 'paused' | 'done' | 'failed'
export type ReplanJob = {
  id: string
  at: string
  updatedAt: string
  scenario: string
  parameters: Parameters
  sealedBatchIds: string[]
  status: ReplanJobStatus
  cursor: number
  stageCount: number
  stageLabels: string[]
  crops: CropReplan[]
  plan: ReplacementPlan | null
  logs: string[]
  error?: string
}

/** 批次台账的统一视图：种袋批次记录 + 交接台登记批次 */
export type BatchView = {
  id: string
  name: string
  crop: string
  packs: number
  origin: 'record' | 'handoff'
  note?: string
  sealed: boolean
  seal?: BatchSeal
  issued: number
  remaining: number
}

export type TraceGroup = {
  applicationId: string
  household: string
  rows: IssueRecord[]
  visits: number
  bags: number
}
export type BatchTrace = {
  batch: BatchView
  groups: TraceGroup[]
  totalBags: number
  totalVisits: number
}
