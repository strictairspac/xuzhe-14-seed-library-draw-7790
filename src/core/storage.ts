import { meta } from './workspace'
import type { State } from './types'

const key = meta.slug + ':workspace:v2'

function normalize(data: any): State | undefined {
  if (!data || typeof data !== 'object') return undefined
  if (!Array.isArray(data.items) || !Array.isArray(data.runs) || !Array.isArray(data.handoffs)) return undefined
  if (!['operator', 'reviewer', 'reader'].includes(data.role)) return undefined
  // 新版本切片缺失时补空数组，旧版本状态可继续使用
  return {
    items: data.items,
    runs: data.runs,
    handoffs: data.handoffs,
    role: data.role,
    seals: Array.isArray(data.seals) ? data.seals : [],
    issues: Array.isArray(data.issues) ? data.issues : [],
    extraBatches: Array.isArray(data.extraBatches) ? data.extraBatches : [],
    jobs: Array.isArray(data.jobs) ? data.jobs : [],
  }
}

export function readState(): State | undefined {
  try {
    const raw = localStorage.getItem(key)
    if (raw) return normalize(JSON.parse(raw))
    // 兼容首版存储：迁移基础记录，交接台切片由初始演示数据补齐
    const legacy = localStorage.getItem(meta.slug + ':workspace:v1')
    if (legacy) {
      const migrated = normalize(JSON.parse(legacy))
      if (migrated) return { ...migrated, seals: [], issues: [], extraBatches: [], jobs: [] }
    }
    return undefined
  } catch {
    return undefined
  }
}

export function writeState(state: State) {
  try {
    localStorage.setItem(key, JSON.stringify(state))
    return ''
  } catch {
    return '浏览器无法保存本次更改，请释放存储空间后重试，或先导出交接凭证。'
  }
}
