import { seedRecords } from '../domain/records'
import { scenarios } from '../domain/controls'
import { demoExtraBatches, demoIssues } from '../domain/handoff-demo'
import { createSnapshot } from './snapshots'
import type { State } from './types'

/** 首次打开时的样例工作区：基础记录 + 上午常规轮转演算 + 受潮事件演练台账 */
export function createInitialState(): State {
  const morning = createSnapshot(seedRecords, { ...scenarios[0].values }, scenarios[0].name)
  morning.id = 'run-demo-morning'
  morning.at = new Date(Date.now() - 150 * 60_000).toISOString()
  morning.itemIds = seedRecords.map(item => item.id)
  return {
    items: structuredClone(seedRecords),
    runs: [morning],
    handoffs: [],
    role: 'operator',
    seals: [],
    issues: structuredClone(demoIssues),
    extraBatches: structuredClone(demoExtraBatches),
    jobs: [],
  }
}
