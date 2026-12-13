// Data center actions: import (file or bundled sample), export, updates, backup.
import sampleUrl from '../../../fixtures/sample-plan.xlsx?url';
import { findPlanSheet, importWorkbookSheet, readWorkbook } from '@/data/import/parse';
import { buildPlanWorkbook, sortForExport } from '@/data/export/planSheet';
import { PLAN_SHEET_NAME } from '@/data/columns';
import { buildUpdatesFile, parseUpdatesFile, type UpdatesFile } from '@/data/merge/updates';
import { todayISO } from '@/domain/dates';
import type { Task, User } from '@/domain/types';
import { persistedSnapshot, useApp } from '@/store';
import type { PersistedState } from '@/store/types';
import { useUI } from '@/store/ui';
import { saveFile } from '@/lib/share';
import { toast } from '@/components/ui/toast';
import type { ImportResult } from '@/data/import/types';

function askSheet(fileName: string, sheetNames: string[]): Promise<string | null> {
  return new Promise((resolve) => useUI.getState().set({ sheetChoice: { fileName, sheetNames, resolve } }));
}

export async function importPlanFromBuffer(buf: ArrayBuffer, fileName: string, source: 'file' | 'sample'): Promise<ImportResult | null> {
  useUI.getState().set({ busy: 'Reading workbook…' });
  try {
    const wb = await readWorkbook(buf);
    let sheet = findPlanSheet(wb.SheetNames);
    if (!sheet) {
      useUI.getState().set({ busy: undefined });
      sheet = await askSheet(fileName, wb.SheetNames);
      if (!sheet) return null;
      useUI.getState().set({ busy: 'Cleaning data…' });
    }
    const result = await importWorkbookSheet(wb, sheet, { fileName });
    const { kept } = useApp.getState().loadImport(result, { source, fileName, importedBy: useApp.getState().user });
    const r = result.report;
    // Printed for anyone curious (DevTools): rows imported, auto-fixes, items to review.
    console.info(
      `[Labeling Hub] Imported ${r.rowsImported} tasks from "${sheet}" · ${r.autoFixes.reduce((s, f) => s + f.count, 0)} auto-fixes · ${r.review.length} items to review`,
    );
    toast.success(`Imported ${r.rowsImported} tasks`, {
      body: `${r.autoFixes.reduce((s, f) => s + f.count, 0)} auto-fixes · ${r.review.length} to review${kept ? ` · notes kept on ${kept} tasks` : ''}`,
    });
    return result;
  } catch (e) {
    console.error(e);
    toast.error("Couldn't read this file", { body: (e as Error).message });
    return null;
  } finally {
    useUI.getState().set({ busy: undefined });
  }
}

export async function importPlanFile(file: File) {
  if (!/\.(xlsx|xlsm|xls)$/i.test(file.name)) {
    toast.error('Please pick an Excel file (.xlsx)');
    return null;
  }
  return importPlanFromBuffer(await file.arrayBuffer(), file.name, 'file');
}

export async function loadSampleData() {
  useUI.getState().set({ busy: 'Loading sample data…' });
  const res = await fetch(sampleUrl);
  const buf = await res.arrayBuffer();
  return importPlanFromBuffer(buf, 'sample-plan.xlsx', 'sample');
}

function stamp() {
  return todayISO();
}

export async function exportPlan(tasks: Task[], fileLabel: string) {
  useUI.getState().set({ busy: 'Building Excel file…' });
  try {
    const XLSX = (await import('xlsx-js-style')).default as unknown as typeof import('xlsx');
    const sheetName = useApp.getState().meta.sheetName || PLAN_SHEET_NAME;
    const wb = buildPlanWorkbook(XLSX, sortForExport(tasks), sheetName);
    const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx', compression: true }) as ArrayBuffer;
    const blob = new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const how = await saveFile(blob, `${fileLabel}-${stamp()}.xlsx`);
    toast.success(how === 'shared' ? 'Shared' : 'Excel file downloaded', { body: `${tasks.length} tasks` });
  } catch (e) {
    toast.error('Export failed', { body: (e as Error).message });
  } finally {
    useUI.getState().set({ busy: undefined });
  }
}

export async function exportMyUpdates(user: User) {
  const s = useApp.getState();
  const since = s.prefs[user]?.lastSyncAt ?? null;
  const now = new Date().toISOString();
  const file = buildUpdatesFile(Object.values(s.tasks), user, since, now);
  if (!file.changes.length) {
    toast.info('No new changes since your last export');
    return;
  }
  const blob = new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' });
  const name = `labeling-hub-updates-${user.split(' ')[0].toLowerCase()}-${stamp()}.json`;
  await saveFile(blob, name);
  s.markSynced(user, now);
  toast.success(`Exported ${file.changes.length} changes`, { body: 'Send the file to Jomana to merge.' });
}

export async function readUpdatesFiles(files: File[]): Promise<{ files: UpdatesFile[]; errors: string[] }> {
  const out: UpdatesFile[] = [];
  const errors: string[] = [];
  for (const f of files) {
    try {
      out.push(parseUpdatesFile(await f.text()));
    } catch (e) {
      errors.push(`${f.name}: ${(e as Error).message}`);
    }
  }
  return { files: out, errors };
}

export const BACKUP_KIND = 'labeling-hub-backup';

export async function downloadBackup() {
  const data = { kind: BACKUP_KIND, version: 1, savedAt: new Date().toISOString(), state: persistedSnapshot() };
  const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
  await saveFile(blob, `labeling-hub-backup-${stamp()}.json`);
  toast.success('Backup saved');
}

export async function restoreBackupFile(file: File): Promise<boolean> {
  try {
    const data = JSON.parse(await file.text()) as { kind?: string; state?: PersistedState };
    if (data.kind !== BACKUP_KIND || !data.state?.tasks) throw new Error('Not a Labeling Hub backup');
    useApp.getState().restoreBackup(data.state);
    toast.success('Backup restored', { body: `${Object.keys(data.state.tasks).length} tasks` });
    return true;
  } catch (e) {
    toast.error("Couldn't restore", { body: (e as Error).message });
    return false;
  }
}
