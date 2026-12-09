import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fixtureReport, fixtureReportText } from '../scripts/system-fixture.mjs';

const stages = [
  '环境构建', '安全审计编排', '攻击场景设计', '蓝队验证',
  '红队场景构建', '红队执行', '独立审核', '经验学习',
].map((name, index) => ({
  name, status: index === 0 ? '受阻' : '未开始',
}));

await writeFile(path.join(process.argv[2], 'snapshot.json'), JSON.stringify({
  overview: stages, report: fixtureReportText, record: fixtureReport,
}));
