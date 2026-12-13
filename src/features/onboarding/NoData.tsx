import { FileSpreadsheet } from 'lucide-react';
import { Card } from '@/components/ui/primitives';
import { useApp } from '@/store';
import { LoadDataActions, PrivacyNote } from './Welcome';

export function NoData() {
  const user = useApp((s) => s.user);
  return (
    <div className="mx-auto max-w-2xl px-4 py-10 sm:py-16">
      <div className="mb-6 text-center">
        <div className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-2xl bg-brand-500/10 text-brand-600">
          <FileSpreadsheet className="h-7 w-7" />
        </div>
        <h2 className="text-2xl font-semibold tracking-tight">Welcome, {user?.split(' ')[0]}</h2>
        <p className="mt-2 text-sm text-fg-muted">Load the labeling plan to get started. Download it from Excel Web (File → Save as → Download a copy), then import it here.</p>
      </div>
      <Card className="p-5">
        <LoadDataActions />
        <PrivacyNote className="mt-4" />
      </Card>
    </div>
  );
}
