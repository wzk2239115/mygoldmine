import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';

if (process.platform !== 'darwin' || !process.argv[2]) throw Error('请指定要验证的安装镜像。');
const root = await mkdtemp(path.join(await realpath(tmpdir()), 'goldmine-smoke-'));
const volume = path.join(root, 'image');
let attached = false;
let app;
let deadline;
function run(command, args) {
  const result = spawnSync(command, args, { stdio: 'inherit' });
  assert.equal(result.status, 0, `${command} 未成功完成`);
}
try {
  await mkdir(volume);
  run('hdiutil', ['verify', path.resolve(process.argv[2])]);
  run('hdiutil', ['attach', path.resolve(process.argv[2]), '-readonly', '-nobrowse', '-mountpoint', volume]);
  attached = true;
  const bundle = path.join(root, 'Applications Test', 'GoldMine.app');
  await mkdir(path.dirname(bundle));
  run('ditto', [path.join(volume, 'GoldMine.app'), bundle]);
  run('codesign', ['--verify', '--deep', '--strict', bundle]);
  const report = path.join(root, 'report.md');
  const expected = '# 本地报告\n\n固定验证文字。\n';
  await writeFile(report, expected);
  app = spawn(path.join(bundle, 'Contents/MacOS/GoldMine'), ['--self-test', report], {
    env: { HOME: root, PATH: process.env.PATH }, stdio: ['ignore', 'pipe', 'inherit'],
  });
  const exited = once(app, 'exit');
  deadline = setTimeout(() => app.kill('SIGKILL'), 55000);
  let address;
  let readOnly;
  let reportChecked = false;
  for await (const line of createInterface({ input: app.stdout })) {
    if (/^http:\/\/127\.0\.0\.1:\d+$/.test(line)) {
      address = line;
      readOnly = Promise.all([
        fetch(address + '/api/health', { signal: AbortSignal.timeout(3000) }),
        fetch(address + '/api/targets/import', { method: 'POST', signal: AbortSignal.timeout(3000) }),
        fetch(address + '/api/stage-models', { signal: AbortSignal.timeout(3000) }),
      ]).then(responses => responses.map(response => response.status)).catch(error => error);
    } else {
      console.log(line);
      reportChecked ||= line === '浏览器报告预览和本地文件查看通过。';
    }
  }
  assert.deepEqual(await exited, [0, null], '应用自检未正常退出');
  assert.ok(address && reportChecked, '缺少启动或报告验证记录');
  assert.deepEqual(await readOnly, [200, 405, 404]);
  await assert.rejects(fetch(address + '/api/health', { signal: AbortSignal.timeout(2000) }),
    error => error.cause?.code === 'ECONNREFUSED');
  console.log('安装镜像验证通过，退出后本机服务已关闭。');
} finally {
  clearTimeout(deadline);
  if (app?.pid && app.exitCode === null && app.signalCode === null) {
    const exited = once(app, 'exit');
    app.kill('SIGKILL');
    await exited;
  }
  if (attached) run('hdiutil', ['detach', volume]);
  await rm(root, { recursive: true, force: true });
}
