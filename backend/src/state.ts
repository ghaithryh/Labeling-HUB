// Sync bookkeeping, stored in a private blob container of the Function App's storage account
// (managed identity, no keys). Holds no business data beyond App IDs and status text.
import { BlobServiceClient } from '@azure/storage-blob';
import { DefaultAzureCredential } from '@azure/identity';
import type { DeliverableStatus, DocKey } from '@/domain/types';

export interface SyncState {
  writtenVersion: Record<string, number>;
  lastWritten: Record<string, Record<number, unknown>>;
  lastStatuses: Record<string, Partial<Record<DocKey, DeliverableStatus>>>;
  excelSnapshot: Record<string, string>;
}

const empty = (): SyncState => ({ writtenVersion: {}, lastWritten: {}, lastStatuses: {}, excelSnapshot: {} });

function blob() {
  const account = process.env.STATE_STORAGE_ACCOUNT;
  if (!account) throw new Error('Missing app setting STATE_STORAGE_ACCOUNT');
  return new BlobServiceClient(`https://${account}.blob.core.windows.net`, new DefaultAzureCredential()).getContainerClient('sync-state').getBlockBlobClient('excel-sync.json');
}

export async function loadState(): Promise<SyncState> {
  try {
    const buf = await blob().downloadToBuffer();
    return { ...empty(), ...(JSON.parse(buf.toString('utf8')) as Partial<SyncState>) };
  } catch {
    return empty();
  }
}

export async function saveState(s: SyncState): Promise<void> {
  const body = JSON.stringify(s);
  await blob().upload(body, Buffer.byteLength(body), { blobHTTPHeaders: { blobContentType: 'application/json' } });
}
