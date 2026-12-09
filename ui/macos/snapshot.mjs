import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { cp, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { prepareSystemFixture } from '../scripts/system-fixture.mjs';

const output = path.resolve(process.argv[2]);
const root = await mkdtemp(path.join(await realpath(tmpdir()), 'goldmine-snapshot-'));
let server;
try {
  const fixture = await prepareSystemFixture(root, { desktop: true });
  const listener = createServer();
  listener.listen(0, '127.0.0.1');
  await once(listener, 'listening');
  const port = listener.address().port;
  await new Promise(resolve => listener.close(resolve));
  const origin = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, ['server/index.mjs'], {
    cwd: fixture.ui,
    env: { HOME: root, PATH: process.env.PATH, PORT: String(port), HOST: '127.0.0.1' },
    stdio: 'ignore',
  });
  for (let attempt = 0; ; attempt++) {
    try {
      const health = await fetch(origin + '/api/health', { signal: AbortSignal.timeout(1000) });
      if ((await health.json()).repoRoot !== root) throw Error('快照服务不在固定数据目录');
      break;
    } catch (error) {
      if (error.message === '快照服务不在固定数据目录' || attempt === 79 || server.exitCode !== null) throw error;
      await sleep(100);
    }
  }

  const routes = { '/api/health': { ok: true } };
  const run = `/api/runs/${fixture.project}/${fixture.runId}`;
  async function capture(route) {
    const response = await fetch(origin + route, { signal: AbortSignal.timeout(5000) });
    if (!response.ok) throw Error(`快照接口失败（${response.status}）：${route}`);
    routes[route] = await response.json();
  }
  await Promise.all([
    '/api/board', '/api/language', '/api/live', '/api/verified-reports', run + '/pipeline',
    run + '/nodes/orchestrator/artifacts',
  ].map(capture));
  for (const item of routes[run + '/nodes/orchestrator/artifacts'].items) {
    await capture(run + '/nodes/orchestrator/artifacts/' + item.id);
  }
  // Exclude build host paths that are unnecessary for the packaged presentation.
  const data = JSON.stringify(routes, (key, value) => typeof value === 'string'
    ? value.replaceAll(root, '') : value);
  if (data.includes(root)) throw Error('快照含临时路径');
  await writeFile(path.join(output, 'snapshot.json'), data);
  const site = path.join(output, 'site');
  await cp(path.join(fixture.ui, 'dist'), site, { recursive: true });
  const index = path.join(site, 'index.html');
  const html = await readFile(index, 'utf8');
  await writeFile(index, html.replace('</head>', '<link rel="stylesheet" href="/readonly.css"></head>'));
  await cp(new URL('./readonly.css', import.meta.url), path.join(site, 'readonly.css'));
} finally {
  if (server?.pid && server.exitCode === null && server.signalCode === null) {
    const exited = once(server, 'exit');
    server.kill();
    await exited;
  }
  await rm(root, { recursive: true, force: true });
}
