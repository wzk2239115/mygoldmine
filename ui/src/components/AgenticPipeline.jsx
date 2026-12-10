import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, CircleDashed, Loader2, MinusCircle, RefreshCw, Workflow, Wrench } from 'lucide-react';
import { api } from '../api.js';
import { cx } from '../utils.js';
import AgenticTraceDrawer from './AgenticTraceDrawer.jsx';
import TeamAgentIcon from './TeamAgentIcon.jsx';
import RsiRewards from './RsiRewards.jsx';

const ROMAN=['I','II','III','IV','V','VI','VII','VIII'];
const CYCLE_LABELS={not_started:'未启动',running:'运行中',queued:'排队中',stopped:'已停止',completed:'已结束',no_improvement:'无发布改善，已停止',failed:'失败，已停止'};
const STATUS_LABELS = {
  completed: '已完成',
  degraded: '降级',
  blocked: '受阻',
  failed: '失败',
  running: '运行中',
  pending: '等待',
  stopped: '已中断',
  not_started: '未执行',
  skipped: '已跳过'
};
const RECEIPT_CHECK_LABELS = {
  matched: '摘要一致',
  mismatch: '不匹配',
  unavailable: '产物无法读取',
  invalid_digest: '缺少有效摘要',
  limit: '超出核验上限',
  read_error: '读取失败',
};
const RECEIPT_SIGNATURE_LABELS = {
  valid: '回执签名有效',
  invalid: '回执签名无效',
  unsigned: '回执未签名',
  no_key: '未配置有效的可信公钥',
};

function StatusIcon({ status }) {
  if (status === 'running') return <Loader2 size={14} className="is-spinning" aria-hidden="true" />;
  if (status === 'completed') return <CheckCircle2 size={14} aria-hidden="true" />;
  if (status === 'degraded' || status === 'blocked' || status === 'failed') return <AlertTriangle size={14} aria-hidden="true" />;
  if (status === 'stopped' || status === 'not_started' || status === 'skipped') return <MinusCircle size={14} aria-hidden="true" />;
  return <CircleDashed size={14} aria-hidden="true" />;
}

function NodeDeliveryRecords({ data }) {
  const countText = (count) => count == null ? '未记录' : `${count} 个文件`;
  const [busyNode, setBusyNode] = useState('');
  const [checks, setChecks] = useState({});

  async function checkReceipt(nodeId, version) {
    setBusyNode(nodeId);
    setChecks(previous => ({...previous, [nodeId]: null}));
    try {
      const result = await api.checkNodeReceipt(data.project, data.runId, nodeId, data.workflow.id, version);
      setChecks(previous => ({...previous, [nodeId]: result}));
    } catch (error) {
      setChecks(previous => ({...previous, [nodeId]: {error: error.message, version}}));
    } finally {
      setBusyNode('');
    }
  }

  return (
    <details className="node-delivery-records">
      <summary>节点交付记录</summary>
      <p>{data.projectName || data.project} · 运行编号 <code>{data.runId}</code></p>
      <p>{data.recordedCommit ? <>运行记录中的提交 <code>{data.recordedCommit}</code></> : '未记录提交'}</p>
      <p>节点提交只读取该节点的回执。摘要核验只读取当前可预览的产物文件。</p>
      <div className="node-delivery-scroll">
        <table>
          <thead>
            <tr>
              <th scope="col">节点</th>
              <th scope="col">当前状态</th>
              <th scope="col">节点回执</th>
              <th scope="col">回执提交</th>
              <th scope="col">回执输入</th>
              <th scope="col">回执输出</th>
              <th scope="col">回执与产物核验</th>
            </tr>
          </thead>
          <tbody>
            {data.nodes.map((node, index) => {
              const receipt = node.receipt;
              const result = checks[node.id];
              const check = result?.version === receipt?.version ? result : null;
              return (
                <tr key={node.id} data-delivery-node={node.id}>
                  <th scope="row">{ROMAN[index]} {node.title}</th>
                  <td>{node.statusLabel || (Object.hasOwn(STATUS_LABELS, node.status) ? STATUS_LABELS[node.status] : '未记录')}</td>
                  <td>{receipt ? (Object.hasOwn(STATUS_LABELS, receipt.status) ? STATUS_LABELS[receipt.status] : '未记录状态') : '无回执'}</td>
                  <td>{receipt?.sourceCommit ? <code className="node-delivery-commit">{receipt.sourceCommit}</code> : '未记录'}</td>
                  <td>{receipt ? countText(receipt.inputCount) : '无回执'}</td>
                  <td>
                    {receipt ? countText(receipt.outputCount) : '无回执'}
                    {receipt?.status === 'skipped' && receipt.outputCount > 0 ? '（引用文件）' : null}
                    {receipt?.outputNames.length ? <div className="node-delivery-file-names">{receipt.outputNames.join('、')}</div> : null}
                  </td>
                  <td>
                    {receipt?.version && data.workflow?.id ?
                      <button type="button" className="traj-button" disabled={Boolean(busyNode)} onClick={() => checkReceipt(node.id, receipt.version)}>
                        {busyNode === node.id ? '正在核验' : '核验回执与产物'}
                      </button> : '无回执'}
                    {check ? <div aria-live="polite" className="node-receipt-result">
                      {check.error || (check.total
                        ? Object.entries(RECEIPT_CHECK_LABELS).filter(([key]) => check.counts[key])
                          .map(([key, label]) => `${label} ${check.counts[key]} 项`).join(' · ')
                        : '当前回执没有可核验的产物清单。')}
                      {check.signature ? <div>{RECEIPT_SIGNATURE_LABELS[check.signature]}</div> : null}
                      {check.checkedAt ? <div>核验时间 <time dateTime={check.checkedAt}>{new Date(check.checkedAt).toLocaleString()}</time></div> : null}
                      {check.results?.length ? <details>
                        <summary>按文件查看</summary>
                        <ul>
                          {check.results.map((item, index) => <li key={index}>
                            {item.name || `清单第 ${index + 1} 项`} · {RECEIPT_CHECK_LABELS[item.status]}
                          </li>)}
                        </ul>
                      </details> : null}
                    </div> : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </details>
  );
}

export default function AgenticPipeline({ project, runId: defaultRunId, reportRunId, projectName, live: projectLive = false, compact = false }) {
  const [viewRunId,setViewRunId]=useState('');
  const runId=viewRunId || defaultRunId;
  const live=projectLive && runId===defaultRunId;
  useEffect(()=>{setViewRunId('');},[project,defaultRunId]);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [cycleBusy,setCycleBusy]=useState(false);
  const [loading, setLoading] = useState(false);
  const [selectedNode, setSelectedNode] = useState(null);
  const [focusedNode, setFocusedNode] = useState(null);

  const load = useCallback(async (silent = false) => {
    if (!project || !runId) return;
    if (!silent) setLoading(true);
    try {
      const payload = await api.pipeline(project, runId);
      setData(payload);
      setError('');
    } catch (loadError) {
      if (!silent) setError(loadError.message);
    } finally {
      if (!silent) setLoading(false);
    }
  }, [project, runId]);

  useEffect(() => {
    setData(null);
    setError('');
    setSelectedNode(null);
    setFocusedNode(null);
    load(false);
  }, [load]);

  const cycleLive=Boolean(data?.cycle?.active);
  async function controlCycle() {
    setCycleBusy(true);setError('');
    try { await (cycleLive?api.stopCycle(project):api.startCycle(project));await load(true); }
    catch(error){setError(error.message);}
    finally{setCycleBusy(false);}
  }
  const retryLive = data?.workflow?.status==='running' || data?.nodes.some(node=>node.retryReason==='此节点正在重跑' || node.continuationPending) || false;
  useEffect(() => {
    if (!project || !runId) return undefined;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') load(true);
    }, live || retryLive || cycleLive ? 5000 : 15000);
    return () => window.clearInterval(timer);
  }, [live, retryLive, cycleLive, load]);


  return (
    <section className={cx('agentic-pipeline', compact && 'is-compact')} aria-label="正式执行链">
      <header className="agentic-pipeline-head">
        <div>
          <span className="agentic-pipeline-title"><Workflow size={16} aria-hidden="true" />正式执行链</span>
          <p>{projectName || project || '尚未选择项目'} · {data?.workflow ? `原生工作流 · 已完成 ${data.workflow.receiptCounts?.completed ?? 0} 个节点 · 已跳过 ${data.workflow.receiptCounts?.skipped ?? 0} 个节点${data.workflow.status==='failed'?' · 调度失败':''}` : data?.notice || (data?.activeNode ? `当前：${data.nodes.find(node => node.id === data.activeNode)?.title || '处理中'}` : '点击节点查看执行记录')}</p>
        </div>
        <div className="agentic-pipeline-summary">
          {data?.workflow?.traces?.length ? <button type="button" className="cycle-control" title="查看整条流程的调度会话，不计入节点轨迹" onClick={()=>setSelectedNode({id:'workflow',title:'工作流调度',agent:'pipeline-coordinator',workflowOnly:true,status:data.workflow.status,traces:data.workflow.traces,retrySupported:false})}>工作流调度</button> : null}
          <button type="button" className="cycle-control" onClick={controlCycle} disabled={cycleBusy || !project || (!cycleLive && (projectLive || retryLive)) || data?.cycle?.stopRequested}
            title={cycleLive?'当前轮结束后停止，不打断正在执行的阶段':'执行 8 轮 I—VIII，每轮间隔五分钟；无新奖励仍继续，工作流失败时停止'}>
            {data?.cycle?.stopRequested?'本轮结束后停止':cycleLive?'停止连续循环':'启动 8 轮 RSI'}
          </button>

          {data ? `${data.summary.completed}/${data.summary.total} 完成` : '等待运行状态'}
          <button type="button" className="icon-button" title="刷新执行链" aria-label="刷新执行链" onClick={() => load(false)} disabled={loading || !runId}>
            <RefreshCw size={14} className={cx(loading && 'is-spinning')} aria-hidden="true" />
          </button>
        </div>
      </header>
      <div className="pipeline-run-context">
        <span>当前执行链：<code>{runId || '尚无运行'}</code></span>
        {reportRunId && reportRunId!==runId ? <><span>候选问题来自另一轮：<code>{reportRunId}</code>；此处阶段状态属于当前执行链。</span><button type="button" className="cycle-control" onClick={()=>setViewRunId(reportRunId)}>查看候选对应执行链</button></>:null}
        {viewRunId && viewRunId!==defaultRunId?<button type="button" className="cycle-control" onClick={()=>setViewRunId('')}>返回最新运行</button>:null}
      </div>
      {data?.cycle ? <p className="cycle-progress" role="status">已完成 {data.cycle.completed_rounds || 0} 轮审计 · 循环{CYCLE_LABELS[data.cycle.status] || data.cycle.status}{data.cycle.active ? ` · 本次第 ${data.cycle.current_round || 0} 轮` : ''}{data.cycle.waiting_until?` · ${data.cycle.wait_reason || '等待下一轮'}`:null}{data.cycle.error ? ` · ${data.cycle.error}` : ''}{data.cycle.stopRequested?' · 本轮结束后停止':null}</p> : null}
      {data ? <RsiRewards data={data.rsiRewards} /> : null}
      {data?.workflow?.admission?.status==='queued' ? <p role="status">项目排队中 · 第 {data.workflow.admission.position} 位 · 同时最多运行 {data.workflow.admission.limit} 个项目</p> : null}
      {data?.workflow?.status==='failed' && data.workflow.error ? <div className="inline-error" role="alert">工作流已停止：{data.workflow.error}</div>:null}
      {error ? <div className="inline-error"  role="alert">{error}</div> : null}
      {data ? <NodeDeliveryRecords key={`${data.project}/${data.runId}/${data.workflow?.id ?? ''}`} data={data} /> : null}
      {data ? (
        <div className="agentic-cycle-scroll">
        <div className={cx('agentic-cycle-frame', data.nodes.some(node => node.status === 'running') && 'has-running-stage', cycleLive && 'has-active-cycle')}>
          <svg className="agentic-cycle-lines" viewBox="0 0 1000 330" preserveAspectRatio="none" aria-hidden="true">
            <path className="cycle-forward" d="M 62.5 24 H 937.5" />
            {[125,250,375,500,625,750,875].map(x => <path key={x} d={`M ${x-4} 20 L ${x+4} 24 L ${x-4} 28`} />)}
            <path className="cycle-return" d="M 937.5 24 H 965 Q 987 24 987 48 V 280 Q 987 306 961 306 H 39 Q 13 306 13 280 V 48 Q 13 24 39 24 H 62.5" />
            <path d="M 407 302 L 399 306 L 407 310 M 51 20 L 59 24 L 51 28" />
          </svg>
        <div className="agentic-pipeline-grid">
          {data.nodes.map((node, index) => (
            <button
              type="button"
              className={cx('agentic-node', `is-${node.status}`, node.repair?.active && 'is-repairing')}
              data-node-id={node.id}
              key={node.id}
              title={`${node.title}：${node.detail} · 点击查看执行轨迹`}
              aria-label={`查看${node.title}执行轨迹，${(node.verification || node.construction) ? `${(node.verification || node.construction).selectedCount} 条候选，` : ''}${node.traces?.length || 0} 份执行记录`}
              onPointerEnter={() => { setFocusedNode(node); }}
              onFocus={() => { setFocusedNode(node); }}
              onClick={() => { setFocusedNode(node); setSelectedNode({...node, openRepair: Boolean(node.repair)}); }}
            >
              <div className="agentic-node-top">
                <span className="agentic-node-index">{ROMAN[index]}</span>
                <span className={cx('agentic-node-status', `is-${node.status}`, node.repair?.active && 'is-repairing')}>
                  {node.repair?.active ? <Wrench size={14} className="runner-wrench" aria-hidden="true" /> : <StatusIcon status={node.status} />}
                  {node.repair?.active ? '修复中' : node.statusLabel || STATUS_LABELS[node.status] || node.status}
                </span>
              </div>
              <strong><span className="agentic-node-name"><TeamAgentIcon node={node.id} active={node.status==='running'} />{node.title}</span></strong>
              <code>{node.agent}</code>
              <p>{node.detail}</p>
              {node.triage ? <span className="agentic-node-scope">Jev 初筛 · {node.triage.processedUnits ?? '待统计'} / {node.triage.stats.units ?? '未知'} 个单元</span> : null}
              {node.environment?.status === 'partial' ? <span className="agentic-node-scope">{node.environment.scope} · 能力受限</span> : null}
              {node.repair ? <span className={cx('runner-repair-badge',node.repair.active && 'is-active')} role="status">
                <span><Wrench size={13} className={node.repair.active?'runner-wrench':''} aria-hidden="true" />{node.repair.active?'修复智能体已介入':node.repair.label}</span>
                {node.repair.missingModules.length ? <small>运行依赖：{node.repair.missingModules.join('、')}</small> : null}
              </span> : null}
              {node.flow?<span className="agentic-node-flow">总表 {node.flow.total} · 本阶段 {node.flow.recorded}<br/>未进入 {node.flow.pending}</span>:null}
              <span className="agentic-node-candidates">{node.candidateSummary}</span>
              <span className="agentic-node-trace">{node.status==='pending' && !node.traces?.length ? '尚未开始' : node.repair ? '查看修复轨迹 →' : (node.verification || node.construction) ? `查看 ${(node.verification || node.construction).selectedCount} 条候选` : node.traces?.length ? `查看 ${node.traces.length} 条轨迹` : '暂无轨迹'}</span>
            </button>
          ))}
        </div>
          <span className="agentic-cycle-caption">{cycleLive ? (data.cycle.stopRequested?'本轮结束后停止':'VIII 结束后进入下一轮 I；仅加载已发布技能') : (data.cycle?.status==='not_started'?'循环未启动 · 点击启动 8 轮 RSI':'循环已停止 · 可重新启动')}</span>
        </div>
        </div>
      ) : (
        <div className="agentic-pipeline-empty">
          {loading ? '正在读取八个节点的真实状态…' : '当前项目还没有可展示的执行链。'}
        </div>
      )}
      {data ? <div className="agentic-cycle-context" aria-live="polite">
        {cycleLive ? <><strong>RSI 循环已启动</strong><span>{`共 ${data.cycle.max_rounds || 8} 轮，已结束 ${data.cycle.rounds?.length || 0} 轮；无新奖励仍继续，工作流失败时停止`}</span></> : focusedNode ? <><strong>{focusedNode.title}</strong><span>{focusedNode.statusLabel || STATUS_LABELS[focusedNode.status]}</span><span>{focusedNode.detail || '点击节点查看执行记录'}</span></> : <><strong>I → VIII → I</strong><span>经验学习与独立评估后进入下一轮</span><span>连续执行需启动循环任务</span></>}
      </div> : null}
      {selectedNode ? (
        <AgenticTraceDrawer
          key={`${project}/${runId}/${selectedNode.id}`}
          project={project}
          runId={runId}
          node={selectedNode}
          traces={selectedNode.traces || []}
          live={live}
          onStarted={() => load(true)}
          onClose={() => { setSelectedNode(null); load(true); }}
        />
      ) : null}
    </section>
  );
}
