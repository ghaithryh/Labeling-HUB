import { it } from 'vitest';
import { importFixture } from './helpers';
it.skipIf(!process.env.PRINT)('prints the fixture import report', () => {
  const r = importFixture();
  console.log('imported', r.report.rowsImported, 'skipped', r.report.skippedRows);
  for (const f of r.report.autoFixes) console.log('FIX', f.category, '|', f.column, '|', f.from, '→', f.to, 'x' + f.count);
  for (const i of r.report.review) console.log('REV', i.kind, i.row, i.column, '|', i.original, '→', i.suggestionLabel ?? '-', '|', i.message);
  console.log(r.report.byAssignee, r.report.byStatus, r.report.unknownColumns, r.report.missingColumns);
});
