import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { prepareSystemFixture } from './system-fixture.mjs';
import { setTimeout as sleep } from 'node:timers/promises';

const PORT = Number(process.env.SYSTEM_TEST_PORT || 18987);
const BASE = `http://127.0.0.1:${PORT}`;
const CHROME = process.env.CHROME_BIN || `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1169/chrome-linux/headless_shell`;

async function waitFor(url, attempts = 60) {
  for (let i = 0; i < attempts; i += 1) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(1500) });
      if (response.ok) return response;
    } catch {}
    await sleep(250);
  }
  throw new Error(`timed out waiting for ${url}`);
}

class Cdp {
  constructor(url) {
    this.url = url;
    this.id = 0;
    this.pending = new Map();
  }

  async connect() {
    this.ws = new WebSocket(this.url);
    await new Promise((resolve, reject) => {
      const opened = () => { clearTimeout(timer); resolve(); };
      const failed = () => { clearTimeout(timer); reject(new Error('无法连接测试浏览器')); };
      const timer = setTimeout(failed, 10000);
      this.ws.addEventListener('open', opened, { once: true });
      this.ws.addEventListener('error', failed, { once: true });
      this.ws.addEventListener('close', failed, { once: true });
    });
    this.ws.addEventListener('message', (event) => {
      const message = JSON.parse(String(event.data));
      if (!message.id) return;
      const waiter = this.pending.get(message.id);
      if (!waiter) return;
      this.pending.delete(message.id);
      clearTimeout(waiter.timer);
      if (message.error) waiter.reject(new Error(message.error.message));
      else waiter.resolve(message.result);
    });
  }

  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      if (this.ws.readyState !== WebSocket.OPEN) {
        reject(new Error('测试浏览器调试连接已关闭'));
        return;
      }
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`测试浏览器操作超时（${method}）`));
      }, 10000);
      this.pending.set(id, { resolve, reject, timer });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async evaluate(expression) {
    const result = await this.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true
    });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text || 'evaluate failed');
    return result.result.value;
  }

  close() {
    for (const waiter of this.pending.values()) clearTimeout(waiter.timer);
    this.pending.clear();
    this.ws?.close();
  }
}

function startServer(root, ui) {
  const child = spawn(process.execPath, ['server/index.mjs'], {
    cwd: ui,
    env: {
      HOME: root,
      PATH: process.env.PATH,
      PORT: String(PORT),
      HOST: '127.0.0.1',
      CCUI_URL: 'http://127.0.0.1:1',
      GOLDMINE_RECEIPT_PUBLIC_KEY_FILE: path.join(root, 'receipt-test-public.pem'),
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  child.stdout.on('data', () => {});
  child.stderr.on('data', () => {});
  return child;
}

function startBrowser(profile) {
  if (!existsSync(CHROME)) throw new Error(`chrome not found: ${CHROME}`);
  const child = spawn(CHROME, [
    '--headless',
    '--no-sandbox',
    '--disable-background-networking',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--use-mock-keychain',
    '--password-store=basic',
    '--disable-gpu',
    '--disable-dev-shm-usage',
    '--window-size=1440,1000',
    '--remote-debugging-port=0',
    `--user-data-dir=${profile}`,
    'about:blank'
  ], {
    env: { HOME: path.dirname(profile), PATH: process.env.PATH },
    stdio: ['ignore', 'ignore', 'ignore'],
  });
  return child;
}

async function browserEndpoint(profile, browser) {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    if (browser.exitCode !== null) throw Error('测试浏览器提前退出');
    try {
      const [port] = (await readFile(path.join(profile, 'DevToolsActivePort'), 'utf8')).split('\n');
      if (/^\d+$/.test(port)) return `http://127.0.0.1:${port}`;
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    await sleep(100);
  }
  throw Error('未取得测试浏览器调试端口');
}

async function stop(child) {
  if (!child?.pid || child.exitCode !== null || child.signalCode !== null) return;
  const exited = once(child, 'exit');
  child.kill('SIGKILL');
  await exited;
}

async function openPage(endpoint) {
  const response = await fetch(`${endpoint}/json/new?about:blank`, {
    method: 'PUT', signal: AbortSignal.timeout(10000),
  });
  const target = await response.json();
  const cdp = new Cdp(target.webSocketDebuggerUrl);
  try {
    await cdp.connect();
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: true });
    await cdp.send('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-reduced-motion', value: 'reduce' }],
    });
    return cdp;
  } catch (error) {
    cdp.close();
    throw error;
  }
}

async function main(root, fixture, receiptTestKey) {
  await waitFor(`${BASE}/api/health`);
  const health = await fetch(`${BASE}/api/health`).then(response => response.json());
  assert.equal(health.repoRoot, root, '界面测试必须连接到隔离的服务');
  const board = await fetch(`${BASE}/api/board`).then(response => response.json());
  const inbox = board.stats.status.inbox;
  const triage = board.stats.status.triage;
  const latestProject = [...board.projects].sort((a, b) => String(b.startedAt || '').localeCompare(String(a.startedAt || '')))[0];
  const pipelineTarget = board.projects.find((project) => project.id === board.liveRuns?.[0]?.project) || latestProject;
  const pipelineRunId = pipelineTarget?.liveRunId || pipelineTarget?.latestRunId;
  let pipeline;
  if (!process.env.SKILL_CI_TEST_ONLY) {
    assert.ok(pipelineTarget, '完整界面系统测试需要已登记的项目与审计批次；固定项目没有出现在看板中。');
    assert.equal(pipelineTarget.id, fixture.project);
    assert.equal(pipelineRunId, fixture.runId);
    pipeline = await fetch(`${BASE}/api/runs/${pipelineTarget.id}/${pipelineRunId}/pipeline`).then((response) => response.json());
    assert.deepEqual(pipeline.nodes.map((node) => node.id), [
      'environment', 'orchestrator', 'visual', 'verify', 'redteam-lab', 'redteam-agent', 'judge', 'learner'
    ]);
    assert.deepEqual(pipeline.nodes.map(node => node.status), [
      'blocked', 'pending', 'pending', 'pending', 'pending', 'pending', 'pending', 'pending',
    ]);
    assert.deepEqual(pipeline.nodes[0].environment.limitations, ['固定数据未启动沙箱']);
    assert.equal(pipeline.cycle.active, true);
    const artifactBase = `${BASE}/api/runs/${fixture.project}/${fixture.runId}/nodes/orchestrator/artifacts`;
    const artifacts = await fetch(artifactBase).then(response => response.json());
    const report = artifacts.items.find(item => item.name === 'audit-report.md');
    assert.ok(report);
    const preview = await fetch(`${artifactBase}/${report.id}`).then(response => response.json());
    assert.equal(preview.text, '# 界面测试报告\n\n固定展示记录。\n');

  }
  const profile = path.join(root, 'browser');
  const browser = startBrowser(profile);
  let cdp;
  try {
    cdp = await openPage(await browserEndpoint(profile, browser));
    console.log('已连接测试浏览器。');
    // Keep this browser fixture in Chinese without changing the server's user setting.
    await cdp.send('Page.addScriptToEvaluateOnNewDocument', {source: `
      window.__MYGOLDMINE_LANGUAGE__ = 'zh';
      const languageFetch = window.fetch.bind(window);
      window.fetch = (input, init) => String(input).endsWith('/api/language') && (!init?.method || init.method === 'GET')
        ? Promise.resolve(new Response('{"language":"zh"}', {status: 200, headers: {'Content-Type': 'application/json'}}))
        : languageFetch(input, init);
    `});
    if (process.env.RSI_REWARDS_TEST_ONLY) {
      await cdp.send('Page.addScriptToEvaluateOnNewDocument', {source: `
        const originalFetch = window.fetch.bind(window);
        window.fetch = async (...args) => {
          const response = await originalFetch(...args);
          if (!String(args[0]).endsWith('/pipeline')) return response;
          const payload = await response.clone().json();
          const row = {formula_version:'rsi-two-signal-v1',run_id:'synthetic-ui-check',
            source_version:'test-source',alpha:0.01,beta:10,delta_risk_coverage:150,
            new_lines:100,new_verified:1,coverage_reward:1.5,vulnerability_reward:10,
            total:11.5,status:'complete',updated_at:'2026-11-08T08:00:00Z',
            notes:[],verified_ids:['test-verified-id'],
            coverage_details:[{file:'src/auth.py',ranges:[[1,100]],new_lines:100,weighted_lines:150}]};
          payload.rsiRewards = {current:row,history:[row],coverageTokens:{series:[{source_version:'test-source',incomplete:false,runs:[{run_id:'r1',tokens:100,seconds:10},{run_id:'r2',tokens:200,seconds:20}],points:[{run_id:'r1',run_tokens:100,tokens:100,lines:10,weighted_lines:15},{run_id:'r2',run_tokens:100,tokens:200,lines:20,weighted_lines:30}]}]}};
          return new Response(JSON.stringify(payload), {status:200,headers:{'Content-Type':'application/json'}});
        };
      `});
    }
    await cdp.send('Page.navigate', { url: BASE });
    if (process.env.SKILL_CI_TEST_ONLY) {
      for (let i = 0; i < 80; i += 1) {
        if (await cdp.evaluate("Boolean(document.querySelector('[aria-describedby=\"nav-architecture-tooltip\"]'))")) break;
        await sleep(250);
      }
      await cdp.evaluate("document.querySelector('[aria-describedby=\"nav-architecture-tooltip\"]').click()");
      await sleep(150);
      await cdp.evaluate("document.querySelectorAll('.arch-zone-card')[4].click()");
      await sleep(150);
      const text = await cdp.evaluate("document.querySelector('.arch-rsi-why').innerText");
      assert.match(text, /仓库技能检查覆盖元数据、引用资源和脚本语法/);
      assert.match(text, /运行时发布与读取核对版本正文、清单和候选内容/);
      assert.match(text, /拉取请求和发布检查都拒绝缺失引用/);
      assert.match(text, /不代表在线更新已通过真实用例/);
      console.log('技能持续集成与运行时更新边界的架构页浏览器检查通过。');
      return;
    }
    // The live board can be large; wait for its rendered pipeline instead of
    // assuming that a fixed delay is enough for the network and React render.
    for (let i = 0; i < 80; i += 1) {
      if (await cdp.evaluate("document.querySelectorAll('.agentic-pipeline .agentic-node').length") === 8) break;
      await sleep(250);
    }
    if (process.env.RUNTIME_PATHS_TEST_ONLY) {
      await cdp.evaluate("document.querySelector('[aria-describedby=\"nav-architecture-tooltip\"]').click()");
      await sleep(150);
      assert.ok(await cdp.evaluate("document.body.innerText.includes('.runtime/state/') && document.body.innerText.includes('.runtime/work/')"));
      console.log('运行状态目录与验证独立工作区的架构页浏览器检查通过。');
      return;
    }


    assert.equal(await cdp.evaluate("document.querySelectorAll('.agentic-pipeline .agentic-node').length"), 8);
    assert.deepEqual(await cdp.evaluate("[...document.querySelectorAll('.agentic-pipeline .agentic-node > strong')].map((node) => node.innerText)"), [
      '环境构建', '安全审计编排', '攻击场景设计', 'POC 验证', 'DEEP-POC 场景构建', 'DEEP-POC 执行', '独立审核', '经验学习'
    ]);
    assert.ok(pipeline.rsiRewards && Array.isArray(pipeline.rsiRewards.history));
    assert.equal(await cdp.evaluate("document.querySelectorAll('.rsi-rewards').length"), 1);
    await cdp.evaluate("document.querySelector('.rsi-rewards button').click()");
    assert.match(await cdp.evaluate("document.querySelector('.rsi-rewards').innerText"), /新增风险加权覆盖/);
    if (process.env.RSI_REWARDS_TEST_ONLY) {
      const text = await cdp.evaluate("document.querySelector('.rsi-rewards').innerText");
      assert.equal(await cdp.evaluate("document.querySelectorAll('.coverage-token-chart svg').length"),2);
      assert.match(await cdp.evaluate("document.querySelector('.coverage-token-chart').innerHTML"), /Run 2/);
      assert.ok(await cdp.evaluate("document.querySelectorAll('.coverage-run-boundary line[stroke-dasharray]').length >= 1"));
      assert.match(await cdp.evaluate("document.querySelector('.coverage-token-chart').innerHTML"), /Cumulative stage-II tokens/);
      assert.match(text, /11.5/);
      assert.match(text, /1.5/);
      await cdp.evaluate("document.querySelector('.rsi-rewards summary').click()");
      assert.match(await cdp.evaluate("document.querySelector('.rsi-rewards').innerText"), /src\/auth.py/);
      assert.match(await cdp.evaluate("document.querySelector('.rsi-rewards').innerText"), /test-verified-id/);
      assert.match(await cdp.evaluate("document.querySelector('.rsi-rewards').innerText"), /rsi-two-signal-v1/);
      console.log('RSI 奖励总分、两项贡献、历史记录与计算依据的浏览器检查通过（合成展示数据）。');
      return;
    }
    await cdp.evaluate("document.querySelector('.rsi-rewards button').click()");
    await cdp.evaluate("document.querySelector('.agentic-node[data-node-id=\"redteam-agent\"]').click()");
    await sleep(250);
    assert.match(await cdp.evaluate("document.querySelector('.agentic-trace-drawer').innerText"), /DEEP-POC 执行 · 队员/);
    assert.equal(await cdp.evaluate("document.querySelectorAll('.agentic-trace-drawer .ccui-frame').length"), 0);
    const executionTasks = pipeline.nodes.find(node=>node.id==='redteam-agent').execution?.tasks || [];
    assert.equal(await cdp.evaluate("document.querySelectorAll('[aria-label=\"DEEP-POC 执行队员\"] .verify-task').length"), executionTasks.length);
    if(executionTasks.length) {
      await cdp.evaluate("document.querySelector('[aria-label=\"DEEP-POC 执行队员\"] .verify-task button').click()");
      await sleep(300);
      assert.ok((await cdp.evaluate("document.querySelector('.agentic-current-task').innerText")).includes(executionTasks[0].id));
      const ownTrace = pipeline.nodes.find(node=>node.id==='redteam-agent').traces.find(trace=>trace.id===executionTasks[0].traceId);
      if(ownTrace && ['claude','execution'].includes(ownTrace.kind)) {
        for(let i=0;i<40;i++) {
          if(await cdp.evaluate("document.querySelectorAll('.agentic-trace-drawer .ccui-frame').length"))break;
          await sleep(250);
        }
        assert.equal(await cdp.evaluate("document.querySelectorAll('.agentic-trace-drawer .ccui-frame').length"),1);
        assert.equal(await cdp.evaluate("document.querySelectorAll('.agentic-text-trace').length"),0);
      }
      await cdp.evaluate("document.querySelector('.member-back').click()");
      assert.equal(await cdp.evaluate("document.querySelectorAll('[aria-label=\"DEEP-POC 执行队员\"] .verify-task').length"), executionTasks.length);
    }
    console.log('DEEP-POC 执行队员列表检查通过');
    await cdp.evaluate("document.querySelector('.agentic-trace-drawer button[aria-label=\"关闭轨迹\"]').click()");
    await cdp.evaluate("document.querySelector('.agentic-node[data-node-id=\"visual\"]').click()");
    await sleep(200);
    assert.match(await cdp.evaluate("document.querySelector('.agentic-trace-drawer').innerText"), /攻击场景设计 · 队员/);
    const sceneTasks = pipeline.nodes.find(node=>node.id==='visual').scenes?.tasks || [];
    assert.deepEqual(sceneTasks.map(task => task.id), ['F-1']);
    assert.equal(await cdp.evaluate("document.querySelectorAll('[aria-label=\"攻击场景设计队员\"] .verify-task').length"),sceneTasks.length);
    assert.equal(await cdp.evaluate("document.querySelectorAll('.agentic-trace-drawer .ccui-frame').length"),0);
    if(sceneTasks.length) {
      await cdp.evaluate("document.querySelector('[aria-label=\"攻击场景设计队员\"] .verify-task button').click()");
      await sleep(200);
      assert.ok((await cdp.evaluate("document.querySelector('.agentic-current-task').innerText")).includes(sceneTasks[0].id));
      await cdp.evaluate("document.querySelector('.member-back').click()");
    }
    console.log('场景设计队员列表、个人会话入口和返回列表检查通过');
    await cdp.evaluate("document.querySelector('.agentic-trace-drawer button[aria-label=\"关闭轨迹\"]').click()");
    await cdp.evaluate("document.querySelector('.agentic-node[data-node-id=\"judge\"]').click()");
    await sleep(200);
    assert.match(await cdp.evaluate("document.querySelector('.agentic-trace-drawer').innerText"), /独立审核 · 队员/);
    const reviewTasks = pipeline.nodes.find(node=>node.id==='judge').review?.tasks || [];
    assert.equal(await cdp.evaluate("document.querySelectorAll('[aria-label=\"独立审核队员\"] .verify-task').length"),reviewTasks.length);
    assert.equal(await cdp.evaluate("document.querySelectorAll('.agentic-trace-drawer .ccui-frame').length"),0);
    if(reviewTasks.length) {
      await cdp.evaluate("document.querySelector('[aria-label=\"独立审核队员\"] .verify-task button').click()");
      await sleep(200);
      assert.ok((await cdp.evaluate("document.querySelector('.agentic-current-task').innerText")).includes(reviewTasks[0].id));
      if(!reviewTasks[0].traceId)assert.equal(await cdp.evaluate("document.querySelectorAll('.agentic-trace-drawer .ccui-frame').length"),0);
      await cdp.evaluate("document.querySelector('.member-back').click()");
    }
    console.log('独立审核队员列表检查通过');
    await cdp.evaluate("document.querySelector('.agentic-trace-drawer button[aria-label=\"关闭轨迹\"]').click()");
    await cdp.evaluate("document.querySelector('.agentic-node[data-node-id=\"orchestrator\"]').click()");
    await sleep(200);
    assert.equal(await cdp.evaluate("document.querySelectorAll('.agentic-trace-drawer .ccui-frame').length"),0);
    assert.ok(await cdp.evaluate("[...document.querySelectorAll('.node-detail-actions button')].some(b=>b.textContent==='查看产物')"));
    const candidateFlow=pipeline.nodes.find(node=>node.id==='orchestrator').flow;
    assert.equal(await cdp.evaluate("document.querySelectorAll('.candidate-flow').length"),candidateFlow?1:0);
    if(candidateFlow)assert.match(await cdp.evaluate("document.querySelector('.candidate-flow summary').innerText"),/候选交接/);
    const triageInfo = pipeline.nodes.find(node=>node.id==='orchestrator').triage;
    assert.equal(await cdp.evaluate("document.querySelectorAll('.jev-panel').length"),triageInfo?1:0);
    if(triageInfo) {
      assert.equal(await cdp.evaluate("document.querySelector('.jev-panel').open"),false);
      await cdp.evaluate("document.querySelector('.jev-panel summary').click()");
      assert.match(await cdp.evaluate("document.querySelector('.jev-panel').innerText"),/不是漏洞概率/);
    }
    await cdp.evaluate("document.querySelector('.agentic-trace-drawer button[aria-label=\"关闭轨迹\"]').click()");
    await cdp.evaluate("document.querySelector('.agentic-node[data-node-id=\"learner\"]').click()");
    assert.equal(await cdp.evaluate("document.querySelectorAll('.agentic-trace-drawer .ccui-frame').length"),0);
    const learnerNode=pipeline.nodes.find(node=>node.id==='learner');
    if(learnerNode.traces[0]?.kind==='claude') {
    await cdp.evaluate("[...document.querySelectorAll('.node-detail-actions button')].find(b=>b.textContent==='查看执行轨迹').click()");

    for (let i = 0; i < 40; i += 1) {
      if (await cdp.evaluate("document.querySelectorAll('.agentic-trace-drawer .ccui-frame').length")) break;
      await sleep(250);
    }
    assert.equal(await cdp.evaluate("document.querySelectorAll('.agentic-trace-drawer').length"), 1);
    assert.match(await cdp.evaluate("document.querySelector('.agentic-trace-drawer').innerText"), /经验学习 · 执行轨迹/);
    assert.equal(await cdp.evaluate("document.querySelectorAll('.agentic-trace-drawer .ccui-frame').length"), 1);
    assert.match(await cdp.evaluate("document.querySelector('.agentic-trace-drawer .ccui-frame').getAttribute('src')"), /\/ccui\/session\//);
    assert.equal(pipeline.nodes.find(node=>node.id==='learner').retrySupported,true);
    const learnerSession = await fetch(`${BASE}/api/runs/${pipelineTarget.id}/${pipelineRunId}/ccui?node=learner`).then((response) => response.json());
    assert.equal(learnerSession.available, true);
    assert.equal(learnerSession.traceKind, 'claude');
    } else if(!learnerNode.traces.length) {
      assert.equal(await cdp.evaluate("[...document.querySelectorAll('.node-detail-actions button')].find(b=>b.textContent==='查看执行轨迹').disabled"),true);
      assert.equal(await cdp.evaluate("document.querySelectorAll('.agentic-trace-drawer .ccui-frame').length"),0);
    }
    await cdp.evaluate("document.querySelector('.agentic-trace-drawer button[aria-label=\"关闭轨迹\"]').click()");
    await cdp.evaluate("document.querySelector('.agentic-node[data-node-id=\"environment\"]').click()");
    assert.equal(await cdp.evaluate("document.querySelectorAll('.agentic-trace-drawer .ccui-frame').length"),0);
    await cdp.evaluate("[...document.querySelectorAll('.node-detail-actions button')].find(b=>b.textContent==='查看执行轨迹').click()");
    const environmentNode = pipeline.nodes.find(node => node.id === 'environment');
    assert.equal(await cdp.evaluate(`document.querySelector('.agentic-node[data-node-id="environment"]').classList.contains('is-${environmentNode.status}')`), true);
    if (environmentNode.environment) {
      assert.match(await cdp.evaluate("document.querySelector('.agentic-environment-info summary').innerText"), /环境能力/);
      await cdp.evaluate("document.querySelector('.agentic-environment-info summary').click()");
      const details = await cdp.evaluate("document.querySelector('.agentic-environment-info').innerText");
      assert.ok(details.includes(environmentNode.environment.scope));
      for (const limitation of environmentNode.environment.limitations) assert.ok(details.includes(limitation));
    }
    const traceSelector = environmentNode.traces[0]?.kind === 'claude' ? '.agentic-trace-drawer .ccui-frame' : '.agentic-text-trace';
    for (let i = 0; i < 40; i += 1) {
      if (await cdp.evaluate(`document.querySelectorAll('${traceSelector}').length`)) break;
      await sleep(250);
    }
    assert.equal(await cdp.evaluate(`document.querySelectorAll('${traceSelector}').length`), 1);
    await cdp.evaluate("document.querySelector('.agentic-trace-drawer button[aria-label=\"关闭轨迹\"]').click()");
    assert.equal(await cdp.evaluate("document.querySelectorAll('.refinery-strip.is-landing .refinery-stage').length"), 0);
    assert.equal(await cdp.evaluate("document.querySelectorAll('.refinery-distribution .severity-critical').length"), 1);
    assert.equal(await cdp.evaluate("document.querySelectorAll('.refinery-dist-row').length"), 2);
    assert.equal(await cdp.evaluate("document.querySelectorAll('.refinery-distribution .refinery-dist-chip').length"), 9);
    assert.equal(await cdp.evaluate("document.querySelectorAll('.eyebrow').length"), 0);
    assert.equal(await cdp.evaluate("getComputedStyle(document.body).backgroundColor"), 'rgb(255, 255, 255)');
    assert.equal(await cdp.evaluate("getComputedStyle(document.querySelector('.rail')).backgroundColor"), 'rgb(247, 247, 248)');
    assert.equal(await cdp.evaluate("getComputedStyle(document.querySelector('.refinery-art')).display"), 'none');
    assert.equal(await cdp.evaluate("getComputedStyle(document.querySelector('.refinery-shade')).display"), 'none');
    assert.equal(await cdp.evaluate("getComputedStyle(document.querySelector('.refinery-strip.is-landing')).backgroundColor"), 'rgb(27, 29, 32)');
    await cdp.evaluate("document.querySelector('[aria-describedby=\"nav-settings-tooltip\"]').click()");
    for (let i = 0; i < 20; i += 1) {
      if (await cdp.evaluate("document.querySelectorAll('.settings-segment button').length") === 2) break;
      await sleep(50);
    }
    await cdp.evaluate("document.querySelectorAll('.settings-segment button')[1].click()");
    const railBackground = "getComputedStyle(document.querySelector('.rail')).backgroundColor";
    for (let i = 0; i < 40; i += 1) {
      if (await cdp.evaluate(railBackground) === 'rgb(23, 23, 23)') break;
      await sleep(100);
    }
    assert.equal(await cdp.evaluate("document.documentElement.dataset.theme"), 'dark');
    assert.equal(await cdp.evaluate(railBackground), 'rgb(23, 23, 23)');
    assert.equal(await cdp.evaluate("getComputedStyle(document.querySelector('.refinery-strip')).backgroundColor"), 'rgb(27, 29, 32)');
    await cdp.evaluate("document.querySelectorAll('.settings-segment button')[0].click()");
    await cdp.evaluate("document.querySelector('[aria-describedby=\"nav-settings-tooltip\"]').click()");
    await sleep(150);
    assert.equal(await cdp.evaluate("document.querySelectorAll('.rail-tooltip').length"), 9);
    assert.equal(await cdp.evaluate("document.querySelector('.rail-brand img').getAttribute('src')"), '/golden-shovel.webp');
    assert.ok(await cdp.evaluate("document.querySelector('.rail-brand img').naturalWidth > 0"));
    assert.equal(await cdp.evaluate("document.querySelector('.rail-button[aria-label=\"看板\"]').getAttribute('title')"), null);
    assert.match(await cdp.evaluate("document.querySelector('.rail-button[aria-label=\"看板\"] .rail-tooltip').textContent"), /按审计流程/);
    await cdp.evaluate("document.querySelector('.rail-button[aria-label=\"看板\"]').focus()");
    await sleep(180);
    assert.equal(await cdp.evaluate("getComputedStyle(document.querySelector('.rail-button[aria-label=\"看板\"] .rail-tooltip')).visibility"), 'visible');
    assert.equal(await cdp.evaluate("document.querySelectorAll('.rail-button[aria-current=\"page\"]').length"), 1);

    const localGit = path.join(root, 'local-git');
    await mkdir(localGit, { recursive: true });
    await writeFile(path.join(localGit, 'app.py'), 'print(1)\n');
    const gitEnv = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null' };
    execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: localGit, env: gitEnv });
    execFileSync('git', ['-c', 'user.name=system', '-c', 'user.email=system@example.com', 'add', '-A'], { cwd: localGit, env: gitEnv });
    execFileSync('git', ['-c', 'user.name=system', '-c', 'user.email=system@example.com', 'commit', '-q', '-m', 'init'], { cwd: localGit, env: gitEnv });

    await cdp.evaluate("document.querySelector('.project-import-trigger').click()");
    await sleep(150);
    assert.equal(await cdp.evaluate("document.querySelectorAll('.project-import-dialog').length"), 1);
    assert.equal(await cdp.evaluate("document.querySelectorAll('.project-import-types button').length"), 2);
    assert.equal(await cdp.evaluate("document.querySelectorAll('.project-import-scope button').length"), 3);
    assert.equal(await cdp.evaluate("document.querySelector('.project-import-scope button[aria-pressed=\"true\"]').innerText"), '此提交');
    await cdp.evaluate("document.querySelectorAll('.project-import-types button')[1].click()");
    assert.equal(await cdp.evaluate("document.querySelectorAll('.project-import-scope button').length"), 3);
    assert.equal(await cdp.evaluate("document.querySelector('.project-import-scope button[aria-pressed=\"true\"]').innerText"), '此提交');
    await cdp.evaluate("document.querySelector('input[aria-label=\"本地目录路径\"]').focus()");
    await cdp.send('Input.insertText', { text: localGit });
    for (let index = 0; index < 60; index += 1) {
      if (await cdp.evaluate("document.querySelectorAll('#project-import-local-ref option').length > 1")) break;
      await sleep(100);
    }
    assert.ok(await cdp.evaluate("[...document.querySelectorAll('#project-import-local-ref option')].some((option) => option.value === 'branch:main')"));
    assert.equal(await cdp.evaluate("document.querySelector('#project-import-local-ref').value.startsWith('commit:')"), true);
    assert.equal(await cdp.evaluate("Boolean(document.querySelector('input[aria-label=\"指定提交编号\"]'))"), true);
    await cdp.evaluate("document.querySelector('input[aria-label=\"本地目录路径\"]').select()");
    await cdp.evaluate("document.querySelector('.project-directory-picker-trigger').click()");
    for (let index = 0; index < 30; index += 1) {
      if (await cdp.evaluate("document.querySelector('.directory-selection-path')?.innerText.startsWith('/')")) break;
      await sleep(100);
    }
    assert.equal(await cdp.evaluate("document.querySelectorAll('.directory-browser').length"), 1);
    assert.ok(await cdp.evaluate("document.querySelector('.directory-selection-path').innerText.startsWith('/')"));
    await cdp.evaluate("document.querySelector('button[aria-label=\"关闭目录选择器\"]').click()");
    assert.equal(await cdp.evaluate("document.querySelectorAll('.directory-browser').length"), 0);
    await cdp.evaluate("document.querySelector('input[aria-label=\"本地目录路径\"]').focus()");
    await cdp.send('Input.insertText', { text: path.join(root, 'missing-import') });
    await cdp.evaluate("document.querySelector('.project-import-dialog form').requestSubmit()");
    for (let index = 0; index < 30; index += 1) {
      if (await cdp.evaluate("document.querySelectorAll('.project-import-error').length")) break;
      await sleep(100);
    }
    assert.match(await cdp.evaluate("document.querySelector('.project-import-error').innerText"), /本地目录不存在或不可读取/);
    await cdp.evaluate("document.querySelector('.project-import-head button').click()");
    await sleep(150);
    assert.equal(await cdp.evaluate("document.querySelectorAll('.project-import-dialog').length"), 0);

    await cdp.evaluate("document.querySelector('.rail-button[aria-label=\"表格\"]').click()");
    await sleep(150);
    assert.equal(await cdp.evaluate("document.querySelector('.page-title h1').innerText"), '表格');
    assert.equal(await cdp.evaluate("document.querySelectorAll('.search-box').length"), 1);
    assert.equal(await cdp.evaluate("document.querySelectorAll('.content-head').length"), 1);
    await cdp.evaluate("document.querySelector('.rail-button[aria-label=\"自动审计\"]').click()");
    await sleep(150);
    assert.equal(await cdp.evaluate("document.querySelector('.page-title h1').innerText"), '自动审计');
    assert.equal(await cdp.evaluate("document.querySelectorAll('.search-box').length"), 0);
    assert.equal(await cdp.evaluate("document.querySelectorAll('.content-head').length"), 0);
    await cdp.evaluate("document.querySelector('[aria-describedby=\"nav-architecture-tooltip\"]').click()");
    await sleep(150);
    assert.equal(await cdp.evaluate("document.querySelector('.page-title h1').innerText"), '系统架构');
    assert.match(await cdp.evaluate("document.querySelector('.arch-view').innerText"), /用户确认后，应用将选定范围的文本差异发送给模型/);
    assert.match(await cdp.evaluate("document.querySelector('.arch-view').innerText"), /将选定的本地分支固定到一个提交，预览该提交中的源码。用户确认发送后生成只读审阅报告，记录分支名和完整提交编号/);
    assert.match(await cdp.evaluate("document.querySelector('.arch-view').innerText"), /“项目审计流程”按顺序展示实际审计的八个节点。导入服务器的运行记录后可查看各节点状态；没有导入运行记录时，各节点显示“无记录”/);
    assert.match(await cdp.evaluate("document.querySelector('.arch-view').innerText"), /完成与跳过按本次工作流的节点回执分别统计/);
    assert.match(await cdp.evaluate("document.querySelector('.arch-view').innerText"), /回执提交只显示该回执明确记录的编号。点击“核验回执与产物”可核验签名和可预览产物的摘要/);
    assert.ok(await cdp.evaluate("document.body.innerText.includes('.runtime/state/') && document.body.innerText.includes('.runtime/work/')"));
    assert.equal(await cdp.evaluate("document.querySelectorAll('.arch-zone-card').length"), 5);
    assert.equal(await cdp.evaluate("document.querySelectorAll('.arch-stage, .arch-component').length"), 0);
    assert.equal(await cdp.evaluate("document.querySelectorAll('.arch-overview img').length"), 6);
    for (let i = 0; i < 40; i += 1) {
      if (await cdp.evaluate("[...document.querySelectorAll('.arch-overview img')].every(img => img.complete && img.naturalWidth > 0)")) break;
      await sleep(100);
    }
    assert.ok(await cdp.evaluate("[...document.querySelectorAll('.arch-overview img')].every(img => img.complete && img.naturalWidth > 0)"));
    assert.equal(await cdp.evaluate("document.querySelectorAll('.arch-zone-card')[4].querySelector('img').getAttribute('src')"), '/architecture/rsi-flywheel.webp');
    assert.equal(await cdp.evaluate("document.querySelectorAll('.arch-zone-card')[4].querySelector('img').naturalWidth"), 1536);
    assert.match(await cdp.evaluate("document.querySelector('.arch-overview').innerText"), /从目标源码到可信证据/);
    for (const [zoneIndex, stageCount, componentCount] of [
      [0, 6, 0],
      [1, 4, 0],
      [2, 2, 3],
      [3, 0, 7]
    ]) {
      await cdp.evaluate(`document.querySelectorAll('.arch-zone-card')[${zoneIndex}].click()`);
      await sleep(150);
      assert.equal(await cdp.evaluate("document.querySelectorAll('.arch-zone').length"), 1);
      assert.ok(await cdp.evaluate("document.querySelector('.arch-zone-hero img').naturalWidth > 0"));
      for (const [selector, count] of [
        ['.arch-zone-stages .arch-stage', stageCount],
        ['.arch-zone-components .arch-component', componentCount]
      ]) {
        for (let index = 0; index < count; index += 1) {
          await cdp.evaluate(`document.querySelectorAll('${selector}')[${index}].click()`);
          await sleep(100);
          assert.equal(await cdp.evaluate("document.querySelectorAll('.arch-detail-card').length"), 4, `zone ${zoneIndex} ${selector}[${index}]`);
          const detailText = await cdp.evaluate("document.querySelector('.arch-detail').innerText");
          assert.match(detailText, /输入/);
          assert.match(detailText, /输出/);
          assert.match(detailText, /失败时如何处理/);
          assert.match(detailText, /优化时重点检查/);
          assert.doesNotMatch(detailText, /undefined/);
          if (await cdp.evaluate("document.querySelector('#arch-detail-title').innerText") === '在隔离环境验证漏洞') {
            assert.match(detailText, /blue_handoff\.py/);
            assert.match(detailText, /不传给独立攻击执行者/);
          }
          if (zoneIndex === 0 && index === 0) {
            assert.equal(await cdp.evaluate("document.querySelector('#arch-detail-title').innerText"), '选择项目并批量审计');
            assert.match(detailText, /项目清单/);
            assert.match(detailText, /parallel_mine\.sh/);
            assert.match(detailText, /控制同时运行的项目数和失败重试/);
            assert.match(detailText, /overnight\.sh/);
            assert.match(detailText, /后台启动、查看进度、停止和恢复未完成项目/);
            assert.match(detailText, /独立目录/);
          }
          if (zoneIndex === 0 && index === 2) {
            assert.equal(await cdp.evaluate("document.querySelector('#arch-detail-title').innerText"), '整理审计线索并拆分任务');
            assert.match(detailText, /0 到 1 的优先检查分数/);
            assert.match(detailText, /flags/);
            assert.match(detailText, /认证边界、子进程执行或危险反序列化/);
            assert.match(detailText, /只用于安排检查/);
            assert.match(detailText, /读过文件不等同于覆盖完成/);
            assert.match(detailText, /假设追踪/);
            assert.match(detailText, /复审只在源码、调用方、视角、假设、技能版本或验证条件变化时创建新尝试/);
            assert.match(detailText, /原生检索和技能加载工具（Grep、Glob、Skill）/);
            assert.match(detailText, /第 1 波固定启动 6 个基础设施分析智能体（infra-analyst）/);
            assert.match(detailText, /第 2、3 波最多各启动 6 个技能执行智能体（audit-skill-worker）/);
            assert.match(detailText, /最多执行 3 波、共 18 个分析任务/);
            assert.match(detailText, /不用任务数量推算召回率/);
            assert.match(detailText, /skill-runner 只作为兼容入口/);
          }
          if (zoneIndex === 0 && index === 3) {
            assert.equal(await cdp.evaluate("document.querySelector('#arch-detail-title').innerText"), '持续更新报告与完整性检查');
            assert.match(detailText, /数据结构、必填字段和系统语言全部通过检查才完整/);
            assert.doesNotMatch(detailText, /质量门/);
          }
          if (zoneIndex === 0 && index === 4) {
            assert.equal(await cdp.evaluate("document.querySelector('#arch-detail-title').innerText"), '时限与恢复');
            assert.match(detailText, /所有尝试共享实际运行时间/);
            assert.match(detailText, /按真实事件判断是否仍在推进/);
            assert.match(detailText, /工具调用连续 30 分钟无新事件也会超时/);
            assert.match(detailText, /校验和匹配才复用成果/);
            assert.match(detailText, /原始事件、任务产物和历史恢复检查点/);
            assert.match(detailText, /每次尝试的健康状态/);
            assert.match(detailText, /实际运行时间耗尽后不再启动新尝试/);
            assert.match(detailText, /产物校验和/);
          }
          if (zoneIndex === 3 && selector === '.arch-zone-components .arch-component' && index === 0) {
            assert.equal(await cdp.evaluate("document.querySelector('#arch-detail-title').innerText"), '发现记录表');
            assert.match(detailText, /为每次发现的候选问题保留单独编号/);
            assert.match(detailText, /编号相同但含义不同的问题不共用状态/);
            assert.doesNotMatch(detailText, /同 ID 异义不串状态/);
          }
          if (zoneIndex === 0 && index === 1) {
            assert.match(detailText, /默认直接启动 environment-builder 智能体/);
            assert.match(detailText, /确定性脚本不再抢先执行/);
            assert.match(detailText, /没有产出可用环境时才执行确定性备用方案/);
            assert.match(detailText, /sandbox\.sh shell/);
            assert.match(detailText, /sandbox\.sh isolate/);
            assert.match(detailText, /复用同一工作副本/);
          }
          if (zoneIndex === 2 && index === 0) {
            const expectedTitle = selector === '.arch-zone-stages .arch-stage' ? '在隔离环境验证漏洞' : '隔离场景构建器';
            assert.equal(await cdp.evaluate("document.querySelector('#arch-detail-title').innerText"), expectedTitle);
            assert.match(detailText, /只能在攻击容器中执行命令/);
            assert.match(detailText, /不能读取宿主机文件、直接读取随机标记文件或操作 Docker/);
            assert.match(detailText, /执行器支持 HTTP、固定命令行和进程内库调用三种原语/);
            assert.match(detailText, /结构化受阻文件（blocked\.json）/);
          }
          await cdp.evaluate("document.querySelector('.arch-detail-back').click()");
          await sleep(100);
          assert.equal(await cdp.evaluate("document.querySelectorAll('.arch-zone').length"), 1);
        }
      }
      await cdp.evaluate("document.querySelector('.arch-detail-back').click()");
      await sleep(100);
      assert.equal(await cdp.evaluate("document.querySelectorAll('.arch-zone-card').length"), 5);
    }

    await cdp.evaluate("document.querySelectorAll('.arch-zone-card')[4].click()");
    await sleep(150);
    assert.equal(await cdp.evaluate("document.querySelector('.arch-zone-hero h2').innerText"), 'RSI 学习流程');
    assert.match(await cdp.evaluate("document.querySelector('.arch-rsi-why').innerText"), /为什么能形成 RSI 学习流程/);
    const boundaryText = await cdp.evaluate("document.querySelector('.arch-rsi-boundary').innerText");
    assert.match(await cdp.evaluate("document.querySelector('.arch-rsi-why').innerText"), /仓库技能检查覆盖元数据、引用资源和脚本语法/);
    assert.match(await cdp.evaluate("document.querySelector('.arch-rsi-why').innerText"), /不代表在线更新已通过真实用例/);
    assert.match(boundaryText, /审计技能下一轮直接采用/);
    assert.match(boundaryText, /可用于动作训练的可信样本：0/);
    assert.match(boundaryText, /不证明因果/);
    assert.match(boundaryText, /未参与训练的留出项目/);
    assert.equal(await cdp.evaluate("getComputedStyle(document.querySelector('.arch-rsi-step .arch-stage p')).fontSize"), '15px');
    assert.equal(await cdp.evaluate("document.querySelectorAll('.arch-rsi-loop .arch-stage').length"), 6);
    assert.deepEqual(await cdp.evaluate("[...document.querySelectorAll('.arch-rsi-loop .arch-stage h3')].map((node) => node.innerText)"), [
      '真实轨迹', '可信标签', '成本与收益评估', '跨项目验证与前后结果对比', '只读建议（shadow）', '挖掘修复发布'
    ]);
    const rsiStageText = await cdp.evaluate("document.querySelector('.arch-rsi-loop').innerText");
    assert.match(rsiStageText, /比较每种处理方式的成本与收益/);
    assert.match(rsiStageText, /在未参与训练的项目上检查效果，逐项比较前后结果/);
    assert.equal(await cdp.evaluate("[...document.querySelectorAll('.arch-rsi-loop .arch-stage')].every((node) => node.tagName === 'BUTTON' && node.getAttribute('aria-label').includes('实现细节'))"), true);
    assert.equal(await cdp.evaluate("document.querySelectorAll('.arch-rsi-step > svg').length"), 4);
    assert.equal(await cdp.evaluate("document.querySelectorAll('.arch-rsi-loop-links span').length"), 2);
    assert.match(await cdp.evaluate("document.querySelector('.arch-rsi-loop-links').innerText"), /发布后的新结果/);
    assert.equal(await cdp.evaluate("document.querySelectorAll('.arch-rsi-branch-node').length"), 3);
    assert.equal(await cdp.evaluate("document.querySelectorAll('.arch-rsi-branch-track > svg').length"), 2);
    assert.equal(await cdp.evaluate("document.querySelectorAll('.arch-rsi-branch-node > svg').length"), 2);

    for (let index = 0; index < 6; index += 1) {
      await cdp.evaluate(`document.querySelectorAll('.arch-rsi-loop .arch-stage')[${index}].click()`);
      await sleep(100);
      assert.equal(await cdp.evaluate("document.querySelectorAll('.arch-detail-card').length"), 4);
      const detailText = await cdp.evaluate("document.querySelector('.arch-detail').innerText");
      assert.match(detailText, /输入/);
      assert.match(detailText, /输出/);
      assert.match(detailText, /失败时如何处理/);
      assert.doesNotMatch(detailText, /undefined/);
      if (index === 2) {
        assert.match(detailText, /ridge/);
        assert.match(detailText, /verify、deep_read、human_review、duplicate_candidate、defer/);
      }
      if (index === 3) {
        assert.match(detailText, /不是因果离线策略评估/);
        assert.match(detailText, /不构造反事实/);
      }
      if (index === 4) {
        assert.match(detailText, /trusted_support=0/);
        assert.match(detailText, /static-only/);
        assert.match(detailText, /不发布为生产策略/);
      }
      await cdp.evaluate("document.querySelector('.arch-detail-back').click()");
      await sleep(100);
    }

    for (let index = 0; index < 2; index += 1) {
      await cdp.evaluate(`document.querySelectorAll('.arch-rsi-branch-node .arch-component')[${index}].click()`);
      await sleep(100);
      const detailText = await cdp.evaluate("document.querySelector('.arch-detail').innerText");
      assert.match(detailText, /mutation=none/);
      assert.doesNotMatch(detailText, /undefined/);
      if (index === 0) {
        assert.match(detailText, /找出反复出现的执行失败/);
        assert.match(detailText, /只统计真实执行记录/);
        assert.doesNotMatch(await cdp.evaluate("document.querySelector('.arch-detail-group').innerText"), /audit_rsi/);
        assert.equal(await cdp.evaluate("document.querySelectorAll('.arch-detail-card')[1].querySelectorAll('code').length"), 1);
      }
      if (index === 1) assert.match(detailText, /不自动修改验证程序/);
      await cdp.evaluate("document.querySelector('.arch-detail-back').click()");
      await sleep(100);
    }
    await cdp.evaluate("document.querySelector('.arch-detail-back').click()");
    await sleep(100);
    assert.equal(await cdp.evaluate("document.querySelectorAll('.arch-zone-card').length"), 5);
    await cdp.evaluate("document.querySelector('.rail-button[aria-label=\"待验收\"]').click()");
    await sleep(150);
    assert.equal(await cdp.evaluate("document.querySelector('.page-title h1').innerText"), '待验收');
    assert.equal(await cdp.evaluate("document.querySelectorAll('.rail-button.is-active').length"), 1);
    assert.equal(await cdp.evaluate("document.querySelector('.rail-button[aria-current=\"page\"]').getAttribute('aria-label')"), '待验收');
    await cdp.evaluate("document.querySelector('.rail-button[aria-label=\"看板\"]').click()");
    await sleep(150);

    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 1, mobile: true });
    await sleep(350);
    assert.equal(await cdp.evaluate("getComputedStyle(document.querySelector('.sidebar')).visibility"), 'hidden');
    await cdp.evaluate("document.querySelector('.topbar-menu').click()");
    await sleep(150);
    assert.equal(await cdp.evaluate("document.querySelector('.topbar-menu').getAttribute('aria-expanded')"), 'true');
    assert.equal(await cdp.evaluate("getComputedStyle(document.querySelector('.sidebar')).visibility"), 'visible');
    await cdp.evaluate("document.querySelector('.topbar-menu').click()");
    await cdp.evaluate("document.querySelector('.rail-button[aria-label=\"项目地图\"]').click()");
    await sleep(800);
    if (await cdp.evaluate("document.querySelectorAll('.map-detail').length")) {
      assert.notEqual(await cdp.evaluate("getComputedStyle(document.querySelector('.map-detail')).display"), 'none');
    }
    await cdp.send('Emulation.clearDeviceMetricsOverride');
    await cdp.evaluate("document.querySelector('[aria-describedby=\"nav-board-tooltip\"]').click()");
    for (let i = 0; i < 80; i += 1) {
      if (await cdp.evaluate("document.querySelectorAll('.refinery-execution .agentic-node').length") === 8) break;
      await sleep(100);
    }

    if (board.liveRuns.length) {
      assert.equal(await cdp.evaluate("document.querySelectorAll('.live-strip').length"), 0);
      assert.ok(await cdp.evaluate("Boolean(document.querySelector('[aria-describedby=\"nav-board-tooltip\"] .rail-badge'))"));
    }

    assert.equal(await cdp.evaluate("document.querySelectorAll('.refinery-strip.is-landing .refinery-stage').length"), 0);
    assert.equal(await cdp.evaluate("document.querySelectorAll('.refinery-execution .agentic-node').length"), 8);
    assert.equal(await cdp.evaluate("document.querySelectorAll('.pipeline-landing > .agentic-pipeline').length"), 0);
    assert.equal(await cdp.evaluate("document.querySelectorAll('.agentic-cycle-lines .cycle-return').length"), 1);
    assert.match(await cdp.evaluate("document.querySelector('.agentic-cycle-caption').innerText"), /VIII 结束后进入下一轮/);
    assert.match(await cdp.evaluate("document.querySelector('.agentic-cycle-context').innerText"), /RSI 循环已启动|连续执行需启动循环任务/);
    assert.ok(await cdp.evaluate("[...document.querySelectorAll('.refinery-execution .cycle-control')].some(button => button.innerText.includes('循环'))"));
    const tops = await cdp.evaluate("[...document.querySelectorAll('.refinery-execution .agentic-node-index')].map(e=>e.getBoundingClientRect().top)");
    assert.ok(Math.abs(tops[0] - tops[1]) < 1, '同一行节点编号应对齐');

    const workflowDirectory = path.join(root, 'runs', fixture.project, `${fixture.runId}.meta`, 'workflows', 'receipt-check');
    await mkdir(workflowDirectory, { recursive: true });
    await writeFile(path.join(workflowDirectory, 'state.json'), JSON.stringify({
      id: 'receipt-check', status: 'failed', current: 'verify',
      steps: ['orchestrator', 'visual', 'verify', 'redteam-lab', 'redteam-agent', 'judge', 'learner'],
      receipts: [
        { node: 'orchestrator', status: 'completed' },
        { node: 'visual', status: 'skipped', reason: '固定跳过原因' },
      ],
    }));
    await cdp.evaluate("document.querySelector('.refinery-execution button[aria-label=\"刷新执行链\"]').click()");
    for (let i = 0; i < 40; i += 1) {
      if (await cdp.evaluate("document.querySelector('.refinery-execution [data-node-id=visual]').classList.contains('is-skipped')")) break;
      await sleep(100);
    }
    const execution = '.refinery-execution';
    assert.match(await cdp.evaluate(`document.querySelector('${execution} .agentic-pipeline-head p').innerText`), /已完成 1 个节点 · 已跳过 1 个节点 · 调度失败/);
    for (const [node, status] of [
      ['environment', 'blocked'], ['orchestrator', 'completed'], ['visual', 'skipped'],
      ['verify', 'failed'], ['redteam-lab', 'not_started'],
    ]) {
      assert.ok(await cdp.evaluate(`document.querySelector('${execution} [data-node-id=${node}]').classList.contains('is-${status}')`));
    }
    assert.match(await cdp.evaluate(`document.querySelector('${execution} [data-node-id=redteam-lab]').title`), /工作流已停止，此节点未执行/);
    await cdp.evaluate(`document.querySelector('${execution} .node-delivery-records summary').click()`);
    assert.equal(await cdp.evaluate(`document.querySelectorAll('${execution} [data-delivery-node]').length`), 8);
    assert.match(await cdp.evaluate(`document.querySelector('${execution} .node-delivery-records').innerText`), /未记录提交/);
    assert.match(await cdp.evaluate(`document.querySelector('${execution} [data-delivery-node=verify]').innerText`), /失败\s+无回执/);
    assert.match(await cdp.evaluate(`document.querySelector('${execution} [data-delivery-node=redteam-lab]').innerText`), /未执行\s+无回执/);
    assert.match(await cdp.evaluate(`document.querySelector('${execution} [data-delivery-node=learner]').innerText`), /未执行\s+无回执/);

    const commit = 'ab'.repeat(20);
    await writeFile(path.join(path.dirname(path.dirname(workflowDirectory)), 'status.json'), JSON.stringify({ commit }));
    const runDirectory = path.join(root, 'runs', fixture.project, fixture.runId);
    const sourceCommit = 'cd'.repeat(20);
    const writeArtifact = async (relative) => {
      const file = path.join(runDirectory, relative);
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file, '{"source":"fixture"}\n');
      return file;
    };
    const artifact = async (file) => ({ file, sha256: createHash('sha256').update(await readFile(file)).digest('hex') });
    const buildRecord = await artifact(path.join(runDirectory + '.meta', 'env-phase.json'));
    const auditRecord = await artifact(path.join(runDirectory, 'audit-report.md'));
    const sceneRecord = await artifact(await writeArtifact('visual-rendered/visual-summary.json'));
    const verifyRecord = await artifact(await writeArtifact('verify/agent/summary.json'));
    const executionRecord = await artifact(await writeArtifact('redteam/agent-runs/receipt-fixture.json'));
    const judgeRecord = await artifact(await writeArtifact('judge/receipt-fixture.json'));
    const learningRecord = await artifact(await writeArtifact('rsi/stage-feedback/receipt-fixture.json'));
    const receipts = [
      { node: 'environment', status: 'completed', inputs: [], outputs: [buildRecord] },
      { node: 'orchestrator', status: 'degraded', inputs: [buildRecord], outputs: [auditRecord] },
      { node: 'visual', status: 'completed', inputs: [auditRecord], outputs: [{...sceneRecord, sha256: '0'.repeat(64)}] },
      { node: 'verify', status: 'blocked', inputs: [auditRecord], outputs: [{file: verifyRecord.file}] },
      { node: 'redteam-lab', status: 'skipped', inputs: [verifyRecord], outputs: [auditRecord] },
      { node: 'redteam-agent', status: 'completed', inputs: [verifyRecord], outputs: [executionRecord] },
      { node: 'judge', status: 'completed', inputs: [executionRecord], outputs: [judgeRecord] },
      { node: 'learner', status: 'completed', inputs: [judgeRecord], outputs: [learningRecord], source_commit: sourceCommit },
    ];
    for (const receipt of receipts) {
      if (receipt.node === 'redteam-lab') continue;
      const message = Buffer.from(JSON.stringify(['goldmine-node-receipt-v1', fixture.project, fixture.runId, 'receipt-check', receipt]));
      receipt.signature = sign(null, message, receiptTestKey).toString('base64');
    }
    receipts[1].source_commit = 'ef'.repeat(20);
    await writeFile(path.join(workflowDirectory, 'state.json'), JSON.stringify({
      id: 'receipt-check', status: 'completed', steps: receipts.map(receipt => receipt.node), receipts,
    }));
    await cdp.evaluate("document.querySelector('.refinery-execution button[aria-label=\"刷新执行链\"]').click()");
    for (let i = 0; i < 40; i += 1) {
      if (await cdp.evaluate(`document.querySelector('${execution} .node-delivery-records').innerText.includes('${commit}')`)) break;
      await sleep(100);
    }
    const delivery = await cdp.evaluate(`document.querySelector('${execution} .node-delivery-records').innerText`);
    assert.ok(delivery.includes(commit));
    assert.doesNotMatch(delivery, /mygoldmine-system-/);
    assert.match(delivery, /环境构建\s+已完成\s+已完成\s+未记录\s+0 个文件\s+1 个文件\s+env-phase\.json/);
    assert.match(delivery, /场景构建\s+已跳过\s+已跳过\s+未记录\s+1 个文件\s+1 个文件（引用文件）/);
    assert.ok((await cdp.evaluate(`document.querySelector('${execution} [data-delivery-node=learner]').innerText`)).includes(sourceCommit));
    assert.equal((await fetch(`${BASE}/api/runs/${fixture.project}/${fixture.runId}/nodes/learner/receipt-check?workflow=outdated`)).status, 409);
    for (const [node, expected] of [
      ['environment', '摘要一致'], ['orchestrator', '摘要一致'], ['visual', '不匹配'],
      ['verify', '缺少有效摘要'], ['redteam-lab', '产物无法读取'], ['redteam-agent', '摘要一致'],
      ['judge', '摘要一致'], ['learner', '摘要一致'],
    ]) {
      const row = `${execution} [data-delivery-node=${node}]`;
      await cdp.evaluate(`document.querySelector('${row} button').click()`);
      for (let i = 0; i < 40; i += 1) {
        if (await cdp.evaluate(`Boolean(document.querySelector('${row} .node-receipt-result'))`)) break;
        await sleep(100);
      }
      assert.match(await cdp.evaluate(`document.querySelector('${row} .node-receipt-result').innerText`), new RegExp('^' + expected + ' 1 项'));
      const signature = node === 'orchestrator' ? '回执签名无效' : node === 'redteam-lab' ? '回执未签名' : '回执签名有效';
      assert.match(await cdp.evaluate(`document.querySelector('${row} .node-receipt-result').innerText`), new RegExp(signature));
    }
    const visualResult = `${execution} [data-delivery-node=visual] .node-receipt-result`;
    await cdp.evaluate(`document.querySelector('${visualResult} summary').click()`);
    assert.match(await cdp.evaluate(`document.querySelector('${visualResult} li').innerText`), /visual-summary\.json · 不匹配/);
    const pipelineUrl = `${BASE}/api/runs/${fixture.project}/${fixture.runId}/pipeline`;
    const beforeUpdate = await fetch(pipelineUrl).then(response => response.json());
    const oldVersion = beforeUpdate.nodes.find(node => node.id === 'learner').receipt.version;
    receipts.at(-1).outputs[0].sha256 = '0'.repeat(64);
    await writeFile(path.join(workflowDirectory, 'state.json'), JSON.stringify({
      id: 'receipt-check', status: 'completed', steps: receipts.map(receipt => receipt.node), receipts,
    }));
    const oldQuery = new URLSearchParams({ workflow: 'receipt-check', version: oldVersion });
    assert.equal((await fetch(`${BASE}/api/runs/${fixture.project}/${fixture.runId}/nodes/learner/receipt-check?${oldQuery}`)).status, 409);
    await cdp.evaluate("document.querySelector('.refinery-execution button[aria-label=\"刷新执行链\"]').click()");
    const learnerRow = `${execution} [data-delivery-node=learner]`;
    for (let i = 0; i < 40; i += 1) {
      if (await cdp.evaluate(`!document.querySelector('${learnerRow} .node-receipt-result')`)) break;
      await sleep(100);
    }
    assert.ok(await cdp.evaluate(`!document.querySelector('${learnerRow} .node-receipt-result')`));
    assert.match(await cdp.evaluate(`document.querySelector('${visualResult} li').innerText`), /visual-summary\.json · 不匹配/);

  } finally {
    cdp?.close();
    await stop(browser);
  }
  assert.equal(inbox, 1);
  assert.equal(triage, 0);
  console.log('完整界面系统测试通过。');
}

const root = await mkdtemp(path.join(await realpath(tmpdir()), 'mygoldmine-system-'));
let server;
try {
  const fixture = await prepareSystemFixture(root);
  const {publicKey, privateKey} = generateKeyPairSync('ed25519');
  await writeFile(path.join(root, 'receipt-test-public.pem'), publicKey.export({type: 'spki', format: 'pem'}));
  server = startServer(root, fixture.ui);
  await main(root, fixture, privateKey);
} finally {
  await stop(server);
  await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}
