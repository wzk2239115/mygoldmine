import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, readdir, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { buildAgenticPipeline } from '../server/agentic-pipeline.mjs';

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
  const contents = path.join(bundle, 'Contents');
  assert.deepEqual(await readdir(path.join(contents, 'MacOS')), ['GoldMine']);
  assert.deepEqual(await readdir(path.join(contents, 'Resources')), ['snapshot.json']);
  const libraries = spawnSync('otool', ['-L', path.join(contents, 'MacOS/GoldMine')], { encoding: 'utf8' });
  assert.equal(libraries.status, 0);
  assert.doesNotMatch(libraries.stdout, /WebKit|JavaScriptCore/);
  const report = path.join(root, 'report.md');
  const expected = '# 本地报告\n\n固定验证文字。\n';
  await writeFile(report, expected);
  const project = path.join(root, 'project');
  await mkdir(project);
  function git(...args) {
    run('/usr/bin/git', ['-C', project, '-c', 'core.hooksPath=/dev/null', '-c', 'user.name=Fixture',
      '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgSign=false', ...args]);
  }
  git('init', '-q');
  await writeFile(path.join(project, 'main.txt'), '初始项目文件');
  git('add', '--', 'main.txt');
  git('commit', '-q', '-m', 'initial fixture');
  git('branch', 'older-history');
  await writeFile(path.join(project, 'main.txt'), '固定项目文件');
  git('add', '--', 'main.txt');
  git('commit', '-q', '-m', 'updated fixture');
  const checkout = spawnSync('/usr/bin/git', ['-C', project, 'branch', '--show-current'], { encoding: 'utf8' });
  assert.equal(checkout.status, 0);
  git('switch', '-qc', 'source-review');
  await writeFile(path.join(project, 'calculator.py'), 'def total():\n    return 42\n');
  await symlink('main.txt', path.join(project, 'linked.py'));
  git('add', '--', 'calculator.py', 'linked.py');
  git('commit', '-qm', 'Add branch source');
  git('switch', '-qc', 'other-source', checkout.stdout.trim());
  await writeFile(path.join(project, 'other.py'), 'def unrelated():\n    return 17\n');
  git('add', '--', 'other.py');
  git('commit', '-qm', 'Add unrelated source');
  git('switch', '-q', checkout.stdout.trim());
  await writeFile(path.join(project, '.uncommitted.py'), 'def uncommitted():\n    return 27\n');
  await writeFile(path.join(project, '.ignored'), '隐藏文件');
  await symlink(report, path.join(project, 'external-report.md'));
  const runDir = path.join(root, 'runs', 'fixture-project', 'fixture-run');
  await mkdir(runDir, { recursive: true });
  await mkdir(runDir + '.meta');
  await writeFile(path.join(runDir + '.meta', 'status.json'), '{"env_status":"ready"}');
  await writeFile(path.join(root, 'pipeline.json'), JSON.stringify(buildAgenticPipeline({
    runDir, project: 'fixture-project', projectName: '固定项目', runId: 'fixture-run',
    state: 'completed', isLive: false,
  })));
  app = spawn(path.join(bundle, 'Contents/MacOS/GoldMine'), ['--self-test', report], {
    env: { HOME: root, PATH: process.env.PATH }, stdio: ['ignore', 'pipe', 'inherit'],
  });
  const exited = once(app, 'exit');
  deadline = setTimeout(() => app.kill('SIGKILL'), 55000);
  let reportChecked = false;
  let projectChecked = false;
  let changesChecked = false;
  let reviewChecked = false;
  let stagesChecked = false;
  let branchChecked = false;
  for await (const line of createInterface({ input: app.stdout })) {
    console.log(line);
    reportChecked ||= line === '原生窗口、示例报告和本地报告检查通过。';
    projectChecked ||= line === '项目导入、文件清点、报告关联和备注保存检查通过。';
    changesChecked ||= line === '提交、版本比较及文件差异检查通过。';
    reviewChecked ||= line === '提交选择、发送确认和原生审阅报告检查通过（固定模型响应）。';
    stagesChecked ||= line === '项目阶段空状态、导入和持久化检查通过。';
    branchChecked ||= line === '单分支源码预览、发送确认和报告范围检查通过。';
  }
  assert.deepEqual(await exited, [0, null], '应用自检未正常退出');
  assert.ok(reportChecked && projectChecked && changesChecked && reviewChecked && stagesChecked && branchChecked,
    '缺少项目、阶段状态、报告或代码变更验证记录');
  assert.equal(await readFile(report, 'utf8'), expected);
  assert.equal(await readFile(path.join(project, 'main.txt'), 'utf8'), '固定项目文件');
  const finalCheckout = spawnSync('/usr/bin/git', ['-C', project, 'branch', '--show-current'], { encoding: 'utf8' });
  assert.equal(finalCheckout.status, 0);
  assert.equal(finalCheckout.stdout, checkout.stdout);
  console.log('安装镜像验证通过，原生应用已退出。');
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
