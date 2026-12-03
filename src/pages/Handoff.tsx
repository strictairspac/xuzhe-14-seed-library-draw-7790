import { useState } from 'react'
import { meta } from '../core/workspace'
import { exportHandoffLedger } from '../core/exports'
import { useWorkspace } from '../store'
import { Button } from '../library'
import SectionHead from '../components/SectionHead'
import BatchRegistry from '../components/handoff/BatchRegistry'
import TracePanel from '../components/handoff/TracePanel'
import IssueDesk from '../components/handoff/IssueDesk'
import LegacyQueue from '../components/handoff/LegacyQueue'
import ReplanDesk from '../components/handoff/ReplanDesk'
import VoucherDesk from '../components/handoff/VoucherDesk'

export default function Handoff() {
  const state = useWorkspace()
  const [traceId, setTraceId] = useState('S11')

  function showTrace(batchId: string) {
    setTraceId(batchId)
    requestAnimationFrame(() => document.getElementById('batch-trace')?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
  }

  return <main>
    <SectionHead title={meta.modules[3]}
      hint="发袋交接台：封存受潮批次、按实交批次追溯领袋户、登记分次领取、断点恢复重算，并处理缺批次旧单。">
      <Button onClick={() => exportHandoffLedger(state)} disabled={state.role === 'reader'} data-testid="export-ledger">
        导出台账与重算凭证
      </Button>
    </SectionHead>
    <div className="ho-stack">
      <BatchRegistry onTrace={showTrace} />
      <TracePanel traceId={traceId} onSelect={setTraceId} />
      <IssueDesk />
      <LegacyQueue />
      <ReplanDesk />
      <VoucherDesk />
    </div>
  </main>
}
