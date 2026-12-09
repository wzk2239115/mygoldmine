import { cp, mkdir, symlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const uiSource = fileURLToPath(new URL('../', import.meta.url));

export const fixtureReportText = '# 界面测试报告\n\n固定展示记录。\n';
export const fixtureReport = {
  project: 'system-fixture',
  generated_at: '2026-01-01T00:00:00Z',
  findings: [{ id: 'F-1', title: '固定展示记录', severity: 'low', description: '仅用于界面测试' }],
};

export async function prepareSystemFixture(root) {
  const ui = path.join(root, 'ui');
  const project = fixtureReport.project;
  const runId = '20260101-000000';
  const run = `runs/${project}/${runId}`;
  async function write(relative, content) {
    const destination = path.join(root, relative);
    await mkdir(path.dirname(destination), { recursive: true });
    await writeFile(destination, typeof content === 'string' ? content : JSON.stringify(content));
  }
  await mkdir(ui);
  await Promise.all([
    cp(path.join(uiSource, 'server'), path.join(ui, 'server'), { recursive: true }),
    cp(path.join(uiSource, 'dist'), path.join(ui, 'dist'), { recursive: true }),
    symlink(path.join(uiSource, 'node_modules'), path.join(ui, 'node_modules'), 'dir'),
    cp(new URL('../../scripts/platform', import.meta.url), path.join(root, 'scripts/platform'), { recursive: true }),
    write('config/system.json', { language: 'zh' }),
    write('ui/data/projects.json', { projects: { [project]: { name: '界面测试项目' } } }),
    write(`${run}/audit-report.json`, fixtureReport),
    write(`${run}/audit-report.md`, fixtureReportText),
    write(`${run}.meta/env-phase.json`, {
      final: { status: 'blocked', capabilities: { limitations: ['固定数据未启动沙箱'] } },
    }),
    write(`${run}.meta/env-build-agent-1.log`, '固定环境检查日志。\n'),
    write(`${run}/visual/agentic/F-1/task.json`, { finding_id: 'F-1' }),
    write(`${run}/visual/agentic/F-1/agent.log`, '固定展示日志。\n'),
    write(`runs/.learning-cycle-${project}.lock/claim.json`, { id: 'fixed-cycle' }),
    write('rsi/stage-skills/cycles/fixed-cycle/status.json', {
      id: 'fixed-cycle', project, status: 'running', max_rounds: 8, rounds: [],
    }),
    write(`${run}/rsi/skillopt/fixture.json`, { summary: '固定学习记录' }),
  ]);
  return { ui, project, runId };
}
