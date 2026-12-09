import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fixtureReport, fixtureReportText } from '../scripts/system-fixture.mjs';

await writeFile(path.join(process.argv[2], 'snapshot.json'), JSON.stringify({
  report: fixtureReportText, record: fixtureReport,
}));
