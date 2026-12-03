import type { BatchStock, IssueRecord } from '../core/types'

/**
 * 交接台预置演示资料：
 * - S11 窄叶茴香批次发到一半发现受潮（轮值人稍后在页面封存）；
 * - 已有 3 袋实交流水，其中里院木箱户分两次领取；
 * - S13/S14 是同品种完好批次，作为受潮未领袋的重算来源；
 * - OLD-2026-007/008 是缺批次旧单，先挂起待核。
 */
export const demoExtraBatches: BatchStock[] = [
  { id: 'S13', name: '茴香完好备袋 13', crop: '窄叶茴香', packs: 10, note: '同品种完好批次（库位 B-03），受潮批次的重算替换来源。' },
  { id: 'S14', name: '香豌豆完好备袋 14', crop: '薄壳香豌豆', packs: 6, note: '同品种完好批次（库位 B-04），轮转补配备用。' },
]

function minutesAgo(minutes: number): string {
  return new Date(Date.now() - minutes * 60_000).toISOString()
}

export const demoIssues: IssueRecord[] = [
  {
    id: 'I01', at: minutesAgo(96), batchId: 'S11', applicationId: 'D02', household: '里院木箱户',
    crop: '窄叶茴香', bags: 1, state: 'confirmed', createdBy: 'operator',
    note: '发袋桌当面签包，轮转签 1。',
  },
  {
    id: 'I02', at: minutesAgo(89), batchId: 'S11', applicationId: 'D01', household: '石榴窗共种户',
    crop: '窄叶茴香', bags: 1, state: 'confirmed', createdBy: 'operator',
    note: '首次领取 1 袋。',
  },
  {
    id: 'I03', at: minutesAgo(80), batchId: 'S11', applicationId: 'D02', household: '里院木箱户',
    crop: '窄叶茴香', bags: 1, state: 'confirmed', createdBy: 'operator',
    note: '同户第二次领取，分次签包续记。',
  },
  {
    id: 'I04', at: minutesAgo(71), batchId: 'S12', applicationId: 'D04', household: '三号花槽户',
    crop: '薄壳香豌豆', bags: 1, state: 'confirmed', createdBy: 'operator',
    note: '完好批次 S12 实交。',
  },
  {
    id: 'I05', at: minutesAgo(63), batchId: 'S12', applicationId: 'D05', household: '青巷折叠棚户',
    crop: '薄壳香豌豆', bags: 1, state: 'confirmed', createdBy: 'operator',
    note: '完好批次 S12 实交，申请 2 袋尚余 1 袋。',
  },
  {
    id: 'OLD-2026-007', at: minutesAgo(210), batchId: '', orderNo: 'OLD-2026-007', applicationId: 'D05',
    household: '青巷折叠棚户', crop: '薄壳香豌豆', bags: 2, state: 'pending_batch', createdBy: 'operator',
    note: '纸质旧单转录，实交批次签码缺失，先挂起待核。',
  },
  {
    id: 'OLD-2026-008', at: minutesAgo(190), batchId: '', orderNo: 'OLD-2026-008', applicationId: 'D06',
    household: '小麦天台户', crop: '薄壳香豌豆', bags: 1, state: 'pending_batch', createdBy: 'operator',
    note: '旧轮转补发单，批次栏空白，需查发袋签码后再办。',
  },
]

export const sealReasons = ['受潮', '破损', '数量异常', '其他'] as const
