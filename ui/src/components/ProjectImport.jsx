import { createPortal } from 'react-dom';
import { useEffect, useRef, useState } from 'react';
import { ArrowUp, ChevronRight, Search, FolderOpen, Github, Home, Info, Plus, RefreshCw, X } from 'lucide-react';
import { api } from '../api.js';
import { cx } from '../utils.js';

export default function ProjectImport({ onImported }) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState('github');
  const [source, setSource] = useState('');
  const [project, setProject] = useState('');
  const [commit, setCommit] = useState('');
  const [auditScope, setAuditScope] = useState('commit');
  const [scopeBase, setScopeBase] = useState('');
  const [commits, setCommits] = useState([]);
  const [commitsLoading, setCommitsLoading] = useState(false);
  const [commitsLoadingMore, setCommitsLoadingMore] = useState(false);
  const [commitsError, setCommitsError] = useState('');
  const [commitsHasMore, setCommitsHasMore] = useState(false);
  const [commitReload, setCommitReload] = useState(0);
  const [localRepo, setLocalRepo] = useState(null);
  const [localRepoLoading, setLocalRepoLoading] = useState(false);
  const [localRepoError, setLocalRepoError] = useState('');
  const [localRefs, setLocalRefs] = useState(null);
  const [localRefsLoading, setLocalRefsLoading] = useState(false);
  const [localRefsError, setLocalRefsError] = useState('');
  const [localRef, setLocalRef] = useState('');
  const [localCommit, setLocalCommit] = useState('');
  const [localRefsReload, setLocalRefsReload] = useState(0);
  const sourceByKind = useRef({ github: '', local: '' });
  const [pickerQuery, setPickerQuery] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerPath, setPickerPath] = useState('');
  const [pickerParent, setPickerParent] = useState('');
  const [pickerEntries, setPickerEntries] = useState([]);
  const [pickerLoading, setPickerLoading] = useState(false);
  const [pickerError, setPickerError] = useState('');
  const [pickerHasMore, setPickerHasMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [importInfo, setImportInfo] = useState([]);
  const [elapsed, setElapsed] = useState(0);
  const infoEnd = useRef(null);
  useEffect(() => {
    if (!busy) return undefined;
    const started = Date.now();
    const timer = window.setInterval(() => setElapsed(Math.floor((Date.now() - started) / 1000)), 1000);
    return () => window.clearInterval(timer);
  }, [busy]);
  useEffect(() => {
    const log = infoEnd.current?.parentElement;
    if (log) log.scrollTop = log.scrollHeight;
  }, [importInfo]);
  const importController = useRef(null);
  const commitRequest = useRef(0);
  const directoryRequest = useRef(0);
  const localRepoRequest = useRef(0);
  const localRefsRequest = useRef(0);

  useEffect(() => {
    const requestId = ++localRepoRequest.current;
    setLocalRepo(null);
    setLocalRepoError('');
    setLocalRepoLoading(false);
    setLocalRef('');
    setLocalCommit('');
    const target = source.trim();
    if (!open || kind !== 'local' || !target.startsWith('/')) return undefined;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setLocalRepoLoading(true);
      try {
        const payload = await api.localRepo(target);
        if (cancelled || requestId !== localRepoRequest.current) return;
        setLocalRepo(payload);
        setLocalRef(payload.isGit && payload.head ? `commit:${payload.head}` : '');
        if (!payload.isGit || !payload.head) setAuditScope('full');
      } catch (loadError) {
        if (!cancelled && requestId === localRepoRequest.current) setLocalRepoError(loadError.message);
      } finally {
        if (!cancelled && requestId === localRepoRequest.current) setLocalRepoLoading(false);
      }
    }, 300);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, kind, source]);

  useEffect(() => {
    const requestId = ++localRefsRequest.current;
    setLocalRefs(null);
    setLocalRefsError('');
    setLocalRefsLoading(false);
    if (!open || kind !== 'local' || !localRepo?.isGit || !localRepo.head) return undefined;
    const target = source.trim();
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setLocalRefsLoading(true);
      try {
        const payload = await api.localRefs(target);
        if (cancelled || requestId !== localRefsRequest.current) return;
        setLocalRefs(payload);
      } catch (loadError) {
        if (!cancelled && requestId === localRefsRequest.current) setLocalRefsError(loadError.message);
      } finally {
        if (!cancelled && requestId === localRefsRequest.current) setLocalRefsLoading(false);
      }
    }, 200);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, kind, source, localRepo?.head, localRefsReload]);

  useEffect(() => {
    const requestId = ++commitRequest.current;
    setCommits([]);
    setCommit('');
    setCommitsHasMore(false);
    setCommitsError('');
    setCommitsLoading(false);
    setCommitsLoadingMore(false);
    const validGithub = /^https:\/\/github\.com\/[^/\s]+\/[^/\s]+(?:\.git)?\/?$/.test(source.trim());
    if (!open || kind !== 'github' || !validGithub) return undefined;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setCommitsLoading(true);
      try {
        const payload = await api.githubCommits(source.trim(), { page: 1, limit: 10 });
        if (cancelled || requestId !== commitRequest.current) return;
        setCommits(payload.commits || []);
            setCommitsHasMore(Boolean(payload.hasMore));
        setCommit(payload.commits?.[0]?.sha || '');
      } catch (loadError) {
        if (!cancelled && requestId === commitRequest.current) setCommitsError(loadError.message);
      } finally {
        if (!cancelled && requestId === commitRequest.current) setCommitsLoading(false);
      }
    }, commitReload ? 0 : 150);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, kind, source, commitReload]);

  const loadMoreCommits = async () => {
    const requestId = commitRequest.current;
    const offset = commits.length;
    setCommitsLoadingMore(true);
    setCommitsError('');
    try {
      const payload = await api.githubCommits(source.trim(), { page: Math.floor(offset / 10) + 1, limit: 10 });
      if (requestId !== commitRequest.current) return;
      setCommits((current) => {
        const existing = new Set(current.map((item) => item.sha));
        return [...current, ...(payload.commits || []).filter((item) => !existing.has(item.sha))];
      });
        setCommitsHasMore(Boolean(payload.hasMore));
    } catch (loadError) {
      if (requestId === commitRequest.current) setCommitsError(loadError.message);
    } finally {
      if (requestId === commitRequest.current) setCommitsLoadingMore(false);
    }
  };

  const loadDirectory = async (directory = '') => {
    const requestId = ++directoryRequest.current;
    setPickerOpen(true);
    setPickerQuery('');
    setPickerLoading(true);
    setPickerError('');
    setPickerEntries([]);
    try {
      const payload = await api.serverDirectories(directory);
      if (requestId !== directoryRequest.current) return;
      setPickerPath(payload.path);
      setPickerParent(payload.parent || '');
      setPickerEntries(payload.directories || []);
      setPickerHasMore(Boolean(payload.hasMore));
    } catch (loadError) {
      if (requestId === directoryRequest.current) setPickerError(loadError.message);
    } finally {
      if (requestId === directoryRequest.current) setPickerLoading(false);
    }
  };

  const changeKind = (nextKind) => {
    if (nextKind === kind) return;
    sourceByKind.current[kind] = source;
    const nextSource = sourceByKind.current[nextKind];
    setKind(nextKind);
    setSource(nextSource);
    setAuditScope('commit');
    setLocalRef('');
    setLocalCommit('');
    setError('');
    setImportInfo([]);
    directoryRequest.current += 1;
    setPickerOpen(false);
    if (nextKind === 'local') loadDirectory(nextSource.startsWith('/') ? nextSource : '');
  };
  const visibleDirectories = pickerEntries.filter((entry) => entry.name.toLocaleLowerCase().includes(pickerQuery.trim().toLocaleLowerCase()));
  const localNotGit = kind === 'local' && Boolean(localRepo) && (!localRepo.isGit || !localRepo.head);
  const localBranches = localRefs?.branches || [];
  const localTags = localRefs?.tags || [];
  const localCommits = (localRefs?.commits || []).filter((item) => item.sha !== localRepo?.head);
  const localCommitInvalid = Boolean(localCommit.trim()) && !/^[a-f0-9]{7,40}$/i.test(localCommit.trim());

  const close = () => {
    if (busy) { importController.current?.abort(); return; }
    directoryRequest.current += 1;
    setPickerOpen(false);
    setOpen(false);
    setError('');
  };

  const submit = async (event) => {
    event.preventDefault();
    importController.current = new AbortController();
    setBusy(true);
    setElapsed(0);
    setImportInfo([]);
    setError('');
    try {
      const scope = { auditScope, scopeBase: auditScope === 'branch' ? scopeBase : '' };
      const customCommit = localCommit.trim().toLowerCase();
      const refPayload = (() => {
        if (kind !== 'local') return {};
        if (customCommit) {
          if (!/^[a-f0-9]{7,40}$/.test(customCommit)) throw new Error('提交编号必须是 7 到 40 位十六进制字符');
          if (localRepo?.head === customCommit) return {};
          return { ref: customCommit, refKind: 'commit' };
        }
        if (!localRef) return {};
        const index = localRef.indexOf(':');
        const refKind = localRef.slice(0, index);
        const ref = localRef.slice(index + 1);
        if (!ref || !['branch', 'tag', 'commit'].includes(refKind)) return {};
        if (refKind === 'commit' && localRepo?.head === ref) return {};
        return { ref, refKind };
      })();
      const result = await api.importWithProgress({ kind, source, project, commit: kind === 'github' ? commit : '', ...scope, ...refPayload }, (item) => {
        setImportInfo((current) => [...current, item].slice(-150));
      }, importController.current.signal);
      setOpen(false);
      setSource('');
      setProject('');
      setCommit('');
      setScopeBase('');
      setLocalRef('');
      setLocalCommit('');
      await onImported(result);
    } catch (submitError) {
      setError(importController.current?.signal.aborted ? '已请求取消导入，服务器正在停止任务并清理本次新建内容。' : submitError.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button
        type="button"
        className="icon-button is-small project-import-trigger"
        title="导入项目并启动完整审计"
        aria-label="导入项目并启动完整审计"
        onClick={() => setOpen(true)}
      >
        <Plus size={15} aria-hidden="true" />
      </button>
      {open ? createPortal(
        <>
          <button type="button" className="project-import-backdrop" aria-label="关闭项目导入" onClick={close} />
          <section className="project-import-dialog" role="dialog" aria-modal="true" aria-labelledby="project-import-title">
            <header className="project-import-head">
              <div>
                <h2 id="project-import-title">导入审计项目</h2>
                <p>导入后立即启动环境构建、安全审计、POC 验证、DEEP-POC 验证和经验学习。</p>
              </div>
              <button type="button" className="icon-button is-small" aria-label="关闭项目导入" onClick={close}>
                <X size={16} aria-hidden="true" />
              </button>
            </header>
            <form onSubmit={submit}>
              <div className="project-import-body">
              <div className="project-import-types" role="group" aria-label="项目来源">
                <button type="button" className={cx(kind === 'github' && 'is-active')} aria-pressed={kind === 'github'} disabled={busy} onClick={() => changeKind('github')}>
                  <Github size={16} aria-hidden="true" />GitHub 仓库
                </button>
                <button type="button" className={cx(kind === 'local' && 'is-active')} aria-pressed={kind === 'local'} disabled={busy} onClick={() => changeKind('local')}>
                  <FolderOpen size={16} aria-hidden="true" />本地目录
                </button>
              </div>
              <div className="project-import-field">
                <label htmlFor="project-import-source">{kind === 'github' ? '公开仓库地址' : '服务器上的绝对目录路径'}</label>
                <div className="project-import-source-row">
                  <input
                    id="project-import-source"
                    required
                    pattern={kind === 'local' ? '/.*' : undefined}
                    title={kind === 'local' ? '请输入服务器上的绝对路径，例如 /home/wzk/project' : undefined}
                    autoFocus
                    disabled={busy}
                    value={source}
                    onChange={(event) => setSource(event.target.value)}
                    placeholder={kind === 'github' ? 'https://github.com/所有者/仓库' : '/home/user/project'}
                    aria-label={kind === 'github' ? '公开仓库地址' : '本地目录路径'}
                  />
                  {kind === 'local' ? (
                    <button type="button" className="button is-small project-directory-picker-trigger" disabled={busy} onClick={() => loadDirectory(source.startsWith('/') ? source : '')}>
                      <FolderOpen size={14} aria-hidden="true" />选择目录
                    </button>
                  ) : null}
                </div>
              </div>
              {kind === 'local' ? <p className="directory-server-hint">浏览的是服务器上的目录，可直接填写路径或在下方选择。</p> : null}
              {kind === 'local' && source.trim().startsWith('/') ? (
                <p className="project-import-repo-state" aria-live="polite">
                  {localRepoLoading ? '正在读取本地仓库版本…'
                    : localRepoError ? `无法读取仓库信息：${localRepoError}`
                      : localRepo?.isGit
                        ? (localRepo.head
                          ? <>当前提交 <code>{localRepo.head.slice(0, 8)}</code> · 分支 <code>{localRepo.branch}</code>{localRepo.shallow ? ' · 浅克隆，启动时会自动补取父提交' : ''}</>
                          : '仓库还没有有效提交，只能按整仓审计。')
                        : localRepo ? '非 Git 目录，只能按整仓审计。' : null}
                </p>
              ) : null}
              {kind === 'local' && pickerOpen ? (
                <section className="directory-browser" aria-label="服务器目录选择器">
                  <header className="directory-browser-head">
                    <strong>选择服务器目录</strong>
                    <button type="button" className="icon-button is-small" aria-label="关闭目录选择器" onClick={() => { directoryRequest.current += 1; setPickerOpen(false); }}>
                      <X size={14} aria-hidden="true" />
                    </button>
                  </header>
                  <nav className="directory-breadcrumbs" aria-label="当前目录路径" title={pickerPath}>
                    <button type="button" disabled={pickerLoading} onClick={() => loadDirectory('/')}>/</button>
                    {pickerPath.split('/').filter(Boolean).map((part, index, parts) => <span key={index}>
                      <ChevronRight size={11} aria-hidden="true" />
                      <button type="button" disabled={pickerLoading} onClick={() => loadDirectory('/' + parts.slice(0, index + 1).join('/'))}>{part}</button>
                    </span>)}
                  </nav>
                  <div className="directory-browser-nav">
                    <button type="button" className="button is-small" disabled={pickerLoading || !pickerParent} onClick={() => loadDirectory(pickerParent)}>
                      <ArrowUp size={13} aria-hidden="true" />上一级
                    </button>
                    <button type="button" className="button is-small" disabled={pickerLoading} onClick={() => loadDirectory('')}>
                      <Home size={13} aria-hidden="true" />主目录
                    </button>
                  </div>
                  <label className="directory-search"><Search size={14} aria-hidden="true" /><input aria-label="筛选当前目录中的子目录" placeholder="筛选当前目录中的子目录…" value={pickerQuery} disabled={pickerLoading} onChange={(event) => setPickerQuery(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') event.preventDefault(); }} /></label>
                  <div className="directory-browser-list" aria-busy={pickerLoading}>
                    {pickerLoading ? <p className="directory-browser-empty">正在读取目录…</p> : null}
                    {pickerError ? <p className="directory-browser-error" role="alert">{pickerError}</p> : null}
                    {!pickerLoading && !pickerError && !visibleDirectories.length ? <p className="directory-browser-empty">{pickerQuery ? '没有匹配的子目录，请调整筛选。' : '没有可见子目录，可以选择当前目录。'}</p> : null}
                    {!pickerLoading && !pickerError ? visibleDirectories.map((entry) => (
                      <button type="button" className="directory-browser-entry" title={entry.path} key={entry.path} onClick={() => loadDirectory(entry.path)}>
                        <FolderOpen size={15} aria-hidden="true" /><span>{entry.name}</span><ChevronRight size={13} aria-hidden="true" />
                      </button>
                    )) : null}
                  </div>
                  {pickerHasMore ? <p className="directory-browser-more">仅显示前 300 个子目录，其他目录可在路径输入框中直接填写。</p> : null}
                  <footer className="directory-browser-actions">
                    <span className="directory-selection-path" title={pickerPath}>{pickerPath || '尚未选择目录'}</span>
                    <button type="button" className="button is-primary is-small" disabled={pickerLoading || !pickerPath} onClick={() => { setSource(pickerPath); setPickerOpen(false); }}>
                      使用此目录
                    </button>
                  </footer>
                </section>
              ) : null}
              <label className="project-import-field">
                <span>项目标识（可选）</span>
                <input
                  disabled={busy}
                  value={project}
                  onChange={(event) => setProject(event.target.value)}
                  placeholder="默认使用目录或仓库名称"
                  aria-label="项目标识"
                />
                <small>小写字母、数字、点、下划线和连字符；用于隔离报告与仓库专属经验。</small>
              </label>
              {kind === 'github' ? (
                <div className="project-import-field">
                  <label htmlFor="project-import-commit">提交版本</label>
                  <div className="project-import-branch-row">
                    <select id="project-import-commit" aria-label="提交版本" disabled={busy || commitsLoading || !commits.length} value={commit} onChange={(event) => setCommit(event.target.value)}>
                      {!commits.length ? <option value="">{commitsLoading ? '正在读取提交版本…' : '输入仓库地址后读取提交版本'}</option> : null}
                      {commits.map((item, index) => <option key={item.sha} value={item.sha}>
                        {item.sha.slice(0, 8)} · {item.committedAt ? new Date(item.committedAt).toLocaleString('zh-CN', { hour12: false }) : ''} · {item.message}{index === 0 ? '（最新）' : ''}
                      </option>)}
                    </select>
                    <button type="button" className="icon-button is-small" title="刷新提交版本" aria-label="刷新提交版本" disabled={busy || commitsLoading || !source.trim()} onClick={() => setCommitReload((value) => value + 1)}>
                      <RefreshCw size={14} className={cx(commitsLoading && 'is-spinning')} aria-hidden="true" />
                    </button>
                  </div>
                  {commits.length ? <div className="project-branch-pagination">
                    <small>已显示 {commits.length} 条提交，按提交历史分页；默认选择最新版本。</small>
                    {commitsHasMore ? <button type="button" className="button is-small" disabled={busy || commitsLoadingMore} onClick={loadMoreCommits}>{commitsLoadingMore ? '正在加载…' : '加载更多提交'}</button> : null}
                  </div> : null}
                  {commitsError ? <small className="project-import-branch-error" role="alert">读取提交版本失败：{commitsError}，请重试。</small> : null}
                </div>
              ) : null}
              {kind === 'local' && localRepo?.isGit && localRepo.head ? (
                <div className="project-import-field">
                  <label htmlFor="project-import-local-ref">审计版本</label>
                  <div className="project-import-branch-row">
                    <select id="project-import-local-ref" aria-label="审计版本" disabled={busy || localRefsLoading} value={localRef} onChange={(event) => { setLocalRef(event.target.value); setLocalCommit(''); }}>
                      <option value={`commit:${localRepo.head}`}>当前提交 {localRepo.head.slice(0, 8)}</option>
                      {localBranches.length ? <optgroup label="分支">
                        {localBranches.map((item) => <option key={`branch:${item.name}`} value={`branch:${item.name}`}>
                          分支 {item.name}{item.local ? '' : '（远端）'} · {item.sha.slice(0, 8)}
                        </option>)}
                      </optgroup> : null}
                      {localTags.length ? <optgroup label="标签">
                        {localTags.map((item) => <option key={`tag:${item.name}`} value={`tag:${item.name}`}>
                          标签 {item.name} · {item.sha.slice(0, 8)}{item.date ? ` · ${new Date(item.date).toLocaleDateString('zh-CN')}` : ''}
                        </option>)}
                      </optgroup> : null}
                      {localCommits.length ? <optgroup label="最近提交">
                        {localCommits.map((item) => <option key={`commit:${item.sha}`} value={`commit:${item.sha}`}>
                          {item.short} · {item.committedAt ? new Date(item.committedAt).toLocaleString('zh-CN', { hour12: false }) : ''} · {item.message}
                        </option>)}
                      </optgroup> : null}
                    </select>
                    <button type="button" className="icon-button is-small" title="刷新版本列表" aria-label="刷新版本列表" disabled={busy || localRefsLoading || !source.trim()} onClick={() => setLocalRefsReload((value) => value + 1)}>
                      <RefreshCw size={14} className={cx(localRefsLoading && 'is-spinning')} aria-hidden="true" />
                    </button>
                  </div>
                  <input
                    id="project-import-local-commit"
                    aria-label="指定提交编号"
                    disabled={busy}
                    value={localCommit}
                    onChange={(event) => setLocalCommit(event.target.value)}
                    placeholder="或粘贴提交编号（7-40 位十六进制），优先于上方版本"
                    autoComplete="off"
                    spellCheck={false}
                  />
                  {localCommitInvalid ? <small className="project-import-branch-error" role="alert">提交编号必须是 7 到 40 位十六进制字符。</small> : null}
                  <small>导入时会切换到所选版本，要求工作区干净；默认审计当前检出的提交。{localRepo.shallow && !localRefsLoading ? ' 当前是浅克隆，分支和标签可能不全。' : ''}</small>
                  {localRefsError ? <small className="project-import-branch-error" role="alert">读取版本列表失败：{localRefsError}，仍可按当前提交导入。</small> : null}
                </div>
              ) : null}
              <div className="project-import-field">
                <span id="project-import-scope-label">审计范围</span>
                <div className="project-import-scope" role="group" aria-labelledby="project-import-scope-label">
                  <button type="button" className={cx(auditScope === 'commit' && 'is-active')} aria-pressed={auditScope === 'commit'} disabled={busy || localNotGit} onClick={() => setAuditScope('commit')}>此提交</button>
                  <button type="button" className={cx(auditScope === 'branch' && 'is-active')} aria-pressed={auditScope === 'branch'} disabled={busy || localNotGit} onClick={() => setAuditScope('branch')}>此分支</button>
                  <button type="button" className={cx(auditScope === 'full' && 'is-active')} aria-pressed={auditScope === 'full'} disabled={busy} onClick={() => setAuditScope('full')}>整仓</button>
                </div>
                {auditScope === 'branch' ? (
                  <input
                    disabled={busy}
                    value={scopeBase}
                    onChange={(event) => setScopeBase(event.target.value)}
                    placeholder="基础分支，例如 main；留空则使用默认分支"
                    aria-label="基础分支"
                  />
                ) : null}
                <small>
                  {auditScope === 'commit'
                    ? (kind === 'github'
                      ? '只深入检查所选提交相对父提交的变更；未变更区域仅作上下文，不写成已覆盖。'
                      : '只深入检查本地目录当前 HEAD 相对父提交的变更；未变更区域仅作上下文。')
                    : auditScope === 'branch'
                      ? '以基础分支与当前提交的合并基点为基线，审计累计改动。'
                      : '审计当前提交快照的整个仓库，不做差异归属。'}
                </small>
              </div>
              <p className="project-import-note">
                {kind === 'github'
                  ? '仅下载所选公开提交版本，不收集访问令牌。已有完整源码不会被覆盖，未完成下载会备份后重试。'
                  : '直接审计服务器当前目录的检出内容，不复制源码；选择其他版本后会先在原目录切换（要求工作区干净）。非 Git 目录请选择整仓。'}
              </p>
              {error ? <div className="project-import-error" role="alert">{error}</div> : null}

              {busy || importInfo.length ? (
                <section className="project-import-progress" aria-label="导入进度" aria-busy={busy}>
                  <header><Info size={15} aria-hidden="true" /><strong>{error ? '导入未完成' : busy ? '正在导入' : '导入状态'}</strong><span>已用时 {elapsed} 秒</span></header>
                  <div className="project-import-log" role="log" aria-live="polite" aria-relevant="additions">
                    {importInfo.map((item, index) => <div key={index}><time>{new Date(item.at).toLocaleTimeString('zh-CN', { hour12: false })}</time><pre>{item.message.replace(/\x1b\[[0-9;]*m/g, '').replace(/\r/g, '\n')}</pre></div>)}
                    {error ? <p role="alert">{error}</p> : null}
                    <div ref={infoEnd} />
                  </div>
                </section>
              ) : null}
              </div>
              <footer className="project-import-actions">
                <button type="button" className="button" onClick={close}>取消</button>
                <button type="submit" className="button is-primary" disabled={busy || pickerLoading || (kind === 'github' ? (commitsLoading || !commit) : (!source.startsWith('/') || localCommitInvalid))} aria-busy={busy}>
                  <RefreshCw size={14} className={cx(busy && 'is-spinning')} aria-hidden="true" />
                  {busy ? '正在导入并启动…' : '导入并启动完整审计'}
                </button>
              </footer>
            </form>
          </section>
        </>, document.body
      ) : null}
    </>
  );
}
