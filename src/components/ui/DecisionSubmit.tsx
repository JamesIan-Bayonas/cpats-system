import React from 'react';
import { Check, LoaderCircle, Send, Undo2, X } from 'lucide-react';

const decisions = {
  forward: { label: 'Approve & Forward', saving: 'Forwarding...', icon: Check, color: 'bg-emerald-800 hover:bg-emerald-900' },
  approve: { label: 'Approve Request', saving: 'Approving...', icon: Check, color: 'bg-emerald-800 hover:bg-emerald-900' },
  revise: { label: 'Resubmit to Admin', saving: 'Resubmitting...', icon: Send, color: 'bg-emerald-800 hover:bg-emerald-900' },
  adminReturn: { label: 'Return to Business', saving: 'Returning...', icon: Undo2, color: 'bg-amber-800 hover:bg-amber-900' },
  relay: { label: 'Forward for Correction', saving: 'Forwarding...', icon: Undo2, color: 'bg-amber-800 hover:bg-amber-900' },
  return: { label: 'Return Request', saving: 'Returning...', icon: Undo2, color: 'bg-amber-800 hover:bg-amber-900' },
  decline: { label: 'Decline Request', saving: 'Declining...', icon: X, color: 'bg-rose-800 hover:bg-rose-900' },
};

type Choice = 'APPROVE' | 'RETURN_FOR_CORRECTION' | '';
type Props = (
  | { office: 'business'; action: Choice; revision?: boolean }
  | { office: 'admin'; action: Choice | 'DECLINE'; revision?: never }
) & { pending: boolean; disabled?: boolean; describedBy?: string };

export function DecisionSubmit({ office, action, revision, pending, disabled, describedBy }: Props) {
  const choice = action === 'RETURN_FOR_CORRECTION' ? (revision ? decisions.relay : office === 'admin' ? decisions.adminReturn : decisions.return)
    : action === 'DECLINE' ? decisions.decline
    : action === 'APPROVE' ? (revision ? decisions.revise : office === 'business' ? decisions.forward : decisions.approve)
    : undefined;
  const Icon = pending ? LoaderCircle : choice?.icon;
  return (
    <button type="submit" disabled={!choice || disabled || pending} aria-busy={pending} aria-describedby={describedBy}
      className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-5 py-3 text-sm font-semibold text-white transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-800 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-700 ${choice?.color ?? ''}`}>
      {Icon && <Icon aria-hidden="true" className={pending ? 'size-4 shrink-0 motion-safe:animate-spin' : 'size-4 shrink-0'} />}
      <span aria-live="polite">{choice ? pending ? choice.saving : choice.label : 'Select a decision'}</span>
    </button>
  );
}
