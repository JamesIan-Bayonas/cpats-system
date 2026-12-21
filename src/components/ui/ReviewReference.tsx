'use client';

import { Copy } from 'lucide-react';
import { toast } from 'sonner';

export function ReviewReference({ requestId, full = false }: { requestId: string; full?: boolean }) {
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(requestId);
      toast.success('Request reference copied.', { position: 'bottom-center', duration: 2500 });
    } catch {
      toast.error('Could not copy the request reference.', { position: 'bottom-center' });
    }
  };
  return <div className="inline-flex min-w-0 flex-wrap items-center gap-2">
    <span className="min-w-0 text-xs text-slate-700">Reference {full
      ? <code className="select-all wrap-anywhere">{requestId}</code>
      : <span className="tabular-nums">{requestId.slice(-8)}</span>}</span>
    <button type="button" onClick={() => void copy()} aria-label={`Copy request reference ${requestId}`} title="Copy full request reference" className="review-reference-button inline-flex cursor-pointer items-center gap-1 rounded border border-slate-300 px-2 text-xs text-slate-700 hover:bg-slate-50">
      <Copy className="size-3.5" aria-hidden="true" /> Copy
    </button>
  </div>;
}
