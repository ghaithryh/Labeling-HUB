// Deliverable colour report for the supervisor (CSV). Lists every cell that needs a human look:
// unknown colours, close shades, unreadable status-column parts and conditional formatting.
import type { DeliverableImportReport } from './types';

const q = (v: unknown) => {
  const s = String(v ?? '');
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function deliverableReportCSV(r: DeliverableImportReport, fileName?: string): string {
  const lines: string[] = [];
  lines.push(['Section', 'Cell', 'Row', 'Product', 'Deliverable', 'Colour', 'Colour family', 'Status applied', 'Action needed'].join(','));
  for (const f of r.unknown)
    lines.push(['Unknown colour', f.cell, f.row, f.productName, f.type, f.color ? `#${f.color}` : '', f.family ?? '', '(none)', 'Choose the status this colour means'].map(q).join(','));
  for (const f of r.approximate)
    lines.push(['Close shade', f.cell, f.row, f.productName, f.type, f.color ? `#${f.color}` : '', f.family ?? '', f.status ?? '', 'Confirm the mapped status'].map(q).join(','));
  for (const f of r.statusColumnProblems)
    lines.push(['Status column', f.cell, f.row, f.productName, f.type, '', '', '(ignored)', 'Correct the text in the status column'].map(q).join(','));
  for (const c of r.uncolored) lines.push(['No colour', c, '', '', '', '', '', '(implied from task)', 'Colour the cell or set the status in the app'].map(q).join(','));
  if (r.uncoloredCount > r.uncolored.length) lines.push(['No colour', `…and ${r.uncoloredCount - r.uncolored.length} more`, '', '', '', '', '', '', ''].map(q).join(','));
  for (const range of r.conditionalFormatting)
    lines.push(['Conditional formatting', range, '', '', '', '', '', '(not read)', 'Colours from rules are not read; use fills or the status column'].map(q).join(','));
  lines.push('');
  lines.push(['Summary', fileName ?? '', '', '', '', '', '', '', ''].map(q).join(','));
  lines.push(['Cells read', r.cellsRead].map(q).join(','));
  lines.push(['From status column', r.explicit].map(q).join(','));
  for (const [s, n] of Object.entries(r.byStatus)) lines.push([`Status: ${s}`, n].map(q).join(','));
  return lines.join('\r\n');
}
