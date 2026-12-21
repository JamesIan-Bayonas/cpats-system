import { Role } from '@prisma/client';

export interface GuideTask { title: string; description: string; href: string }
export interface GuideAnswer { question: string; answer: string }
export interface WorkflowGuide { roleLabel: string; purpose: string; tasks: GuideTask[]; answers: GuideAnswer[] }

const notifications: GuideTask = { title: 'Notifications', description: 'Read updates, open the referenced record, and manage your notification preferences.', href: '/dashboard/notifications' };
const assets: GuideTask = { title: 'Asset register', description: 'Find individual equipment labels, serial numbers and their linked purchase order.', href: '/dashboard/assets' };
const commonAnswers: GuideAnswer[] = [
  { question: 'Does archiving or deleting a notification change the request?', answer: 'No. These actions organize your alerts. They do not approve, decline, return or delete a procurement request, or change its audit history.' },
  { question: 'Why is an older notification no longer actionable?', answer: 'Another office may already have advanced the record. Open its available history or tracking view and check the current status. An old notification does not restore a previous action.' },
  { question: 'What should I do when a save or submission fails?', answer: 'Read the error and keep your current inputs. Check the latest record before trying again. A success message appears only after the operation is confirmed; reopening a stale form does not grant permission to act.' },
];

export const WORKFLOW_GUIDES: Record<Role, WorkflowGuide> = {
  [Role.Requesting_Office]: {
    roleLabel: 'Requesting Office', purpose: 'Prepare your department’s requests and follow their progress through the offices.',
    tasks: [
      { title: 'New request and saved drafts', description: 'Enter items and justification, save unfinished work, or resume and remove your own saved drafts.', href: '/dashboard/pr/new' },
      { title: 'Track requests', description: 'Check your department’s records, read evaluator feedback, and open correction or reuse actions.', href: '/dashboard/pr/track' }, notifications,
    ],
    answers: [
      { question: 'Does Save draft send my request for approval?', answer: 'No. It saves an unfinished copy private to your account. Submit request sends the request to Business Office review. After saving, look for the Draft saved toast and the last-saved time.' },
      { question: 'What happens when I remove a saved draft?', answer: 'Confirm Remove draft in your saved drafts list. This permanently removes the saved copy, not a submitted request. If that draft is currently open, the form contents stay available as unsaved work. Save again to keep a new copy.' },
      { question: 'How do I correct a returned request?', answer: 'During Business revision, wait for the evaluator. If changes are requested, review both offices’ instructions in Track Requests and use the returned record’s correction action. The form restores the saved fields and evaluator feedback. Resubmitting updates the same request and sends it to Business Office review, including older returns issued directly by Admin.' },
      { question: 'Can I reuse a declined request?', answer: 'Use the declined record’s reuse action in Track Requests. Review its saved items, justification, proof and feedback before submitting. This creates a new request; the original request remains declined.' },
    ],
  },
  [Role.Business_Office]: {
    roleLabel: 'Business Office', purpose: 'Evaluate requests, review recorded decisions and complete eligible financial clearances.',
    tasks: [
      { title: 'Fiscal evaluation and history', description: 'Review the current action queue or switch to recorded evaluation history.', href: '/dashboard/pr/evaluate-business' },
      { title: 'Financial clearance', description: 'Open eligible purchase orders and record the existing cash/check or credit-terms clearance.', href: '/dashboard/po/release-check' }, notifications,
    ],
    answers: [
      { question: 'What happens after my fiscal evaluation?', answer: 'An approval sends the request to Admin Office review. A return gives the Requesting Office feedback for correction. Explain what needs correction when returning a request. Only the Admin Office can decline a request.' },
      { question: 'Is my decision history the current request status?', answer: 'No. History shows your recorded evaluation. A request may have moved to another office since then. Check both the Business decision and current status; history entries do not authorize another decision.' },
      { question: 'What can happen after an Admin return?', answer: 'For new Admin returns, revise the fiscal evaluation or forward corrections to the Requesting Office. Older returns remain editable by the requesting department. Check the current status before saving; if it has changed, follow the stale-record message.' },
      { question: 'Does financial clearance reconcile an invoice automatically?', answer: 'No. This action records the current payment modality, clearance and billing information and advances the request to Ready for Purchase. The Receiving Custodian records the supplier invoice during receiving. Invoice visibility is not automatic PO, receipt and invoice matching.' },
      { question: 'Where can I review Purchasing’s supporting files?', answer: 'Select the PO in Financial clearance and open its PO supporting documents. Order confirmations, delivery evidence and a supplier Statement of Account (SOA) appear with their uploader and saved date. These attachments are supporting evidence for your review.' },
    ],
  },
  [Role.Admin_Office]: {
    roleLabel: 'Admin Office', purpose: 'Review requests awaiting administrative approval and inspect your recorded decisions.',
    tasks: [{ title: 'Executive review and history', description: 'Review eligible requests or switch to read-only decision history.', href: '/dashboard/pr/approve-admin' }, notifications],
    answers: [
      { question: 'Where does an approval send the request?', answer: 'Approval sends the request to Purchasing Office for purchase-order preparation. Review the request details and available evidence before recording your decision and remarks.' },
      { question: 'What is the difference between Return and Decline?', answer: 'Return to Business sends your feedback to the Business Office. It can revise its evaluation or forward instructions to the requester. Decline is final for the original request. The Requesting Office may reuse a declined record to prepare a separate new request.' },
      { question: 'Can I act on a record in decision history?', answer: 'History is read-only. It shows your recorded decision separately from the request’s current status. Use the active queue only when the record is eligible for administrative review.' },
    ],
  },
  [Role.Purchasing_Office]: {
    roleLabel: 'Purchasing Office', purpose: 'Prepare approved purchase orders and follow them through financial clearance and receiving.',
    tasks: [
      { title: 'Prepare purchase order', description: 'Select an approved request and record a unique PO reference.', href: '/dashboard/po/new' },
      { title: 'Track orders', description: 'Follow purchase-order progress and available receiving evidence.', href: '/dashboard/po/track' },
      { title: 'Monthly reports', description: 'Review the selected month’s transaction register and export CSV for Excel.', href: '/dashboard/po/reports' }, assets, notifications,
    ],
    answers: [
      { question: 'What happens after I create a purchase order?', answer: 'The request moves to Business Office financial clearance. Creating a PO does not record a delivery or close the request.' },
      { question: 'Is the order QR code an individual asset label?', answer: 'No. The order QR identifies the entire purchase order for receiving lookup. Individual equipment labels are registered separately by the Receiving Custodian after a receiving report is saved.' },
      { question: 'Can I register equipment from the Asset register?', answer: 'Purchasing can inspect permitted asset records and labels. Individual asset registration belongs to the Receiving Custodian.' },
      { question: 'Where do I keep order confirmations and delivery paperwork?', answer: 'Open Track orders, choose View details, and use PO supporting documents. Purchasing and Receiving can attach online order confirmations, delivery receipts, claim slips and supplier Statements of Account (SOA). Saved files retain their uploader and date. Financial and receiving decisions remain in their existing workspaces.' },
      { question: 'Does credit mean a credit card?', answer: 'Supplier credit means the supplier is paid later, commonly after issuing a Statement of Account (SOA). Online purchases funded through a purchaser check are cash/check purchases. The current payment controls use Cash / Check and Credit Terms. Confirm local cash and liquidation details with Business Office.' },
    ],
  },
  [Role.Receiving_Custodian]: {
    roleLabel: 'Receiving Custodian', purpose: 'Confirm deliveries using saved RR and MR revisions and register individual equipment labels.',
    tasks: [
      { title: 'Receive delivery', description: 'Select the PO, review the saved RR and applicable MR, and finalize receiving.', href: '/dashboard/receiving/new' },
      { title: 'Receiving history', description: 'Preview or export the revisions used at finalization and review registered assets.', href: '/dashboard/receiving/history' }, assets, notifications,
    ],
    answers: [
      { question: 'What do I need before finalizing a receiving report?', answer: 'Review the latest saved Receiving Report (RR) and Memorandum Receipt (MR), or mark the MR as not required when applicable. Verify that ordered, invoiced and received quantities match. Choose Finalize receiving to close the request. Excel export is optional.' },
      { question: 'What happens if the delivery is damaged?', answer: 'Leave the order pending and coordinate replacement outside CPATS. Finalize only when replacements arrive and the saved documents reflect the completed delivery.' },
      { question: 'Can I record a partial delivery separately?', answer: 'Finalizing closes the entire request. Record quantities in the RR and leave the order pending until all items arrive.' },
      { question: 'How do I label individual equipment?', answer: 'After finalizing receiving, use Asset register to select the order, item line and physical units. Enter known serial numbers and generate individual labels. Each unit label is separate from the order QR.' },
      { question: 'Can I attach a supplier statement after receiving?', answer: 'Yes. Open Receiving history, select the completed delivery, and use PO supporting documents to attach a Statement of Account (SOA), delivery receipt or claim slip. A supplier SOA may arrive after the goods. Uploading it records supporting evidence; payment processing remains with Business Office.' },
    ],
  },
  [Role.Global_Auditor]: {
    roleLabel: 'Global Auditor', purpose: 'Inspect procurement history and evidence through the existing read-only views.',
    tasks: [{ title: 'Audit ledger', description: 'Search records and inspect their workflow events, financial evidence and receiving reports.', href: '/dashboard/audit' }, assets, notifications],
    answers: [
      { question: 'Can the audit ledger approve or change a request?', answer: 'No. The ledger is read-only. Recorded events show who acted and what status was saved. They do not grant approval authority or certify the completeness of institutional procedures.' },
      { question: 'What should I check for a damaged delivery?', answer: 'Review any historical damage notes and evidence alongside the receiving documents and audit events. Closure alone does not establish how a replacement was resolved.' },
      { question: 'Why distinguish an office decision from current status?', answer: 'A historical approval, return or decline records that office’s action at that time. The record may have progressed afterward. Reconstruct the sequence using recorded events and timestamps.' },
    ],
  },
  [Role.System_Administrator]: {
    roleLabel: 'System Administrator', purpose: 'Maintain staff accounts and departments within the existing access-management rules.',
    tasks: [{ title: 'Staff accounts and departments', description: 'Manage departmental accounts, invitations, reset links and eligible access changes.', href: '/dashboard/system/accounts' }, notifications],
    answers: [
      { question: 'Does my account grant procurement approval authority?', answer: 'No. System Administrator manages account access. Fiscal review, administrative approval, purchasing and receiving remain with their respective roles.' },
      { question: 'How does staff account setup work?', answer: 'Create the account with its permitted role and department, then use the activation invitation. Pending accounts can receive another invitation. Eligible active accounts can receive a password-reset link.' },
      { question: 'What should I check when a staff member cannot sign in?', answer: 'Check the account’s department, assigned role and access status. Use the available invitation, reset or enable-access action as appropriate. The receiving staff member completes their own activation or password reset.' },
    ],
  },
};

export function getWorkflowGuide(role: Role): WorkflowGuide {
  const guide = WORKFLOW_GUIDES[role];
  return { ...guide, answers: [...guide.answers, ...commonAnswers] };
}

export function matchesGuideSearch(query: string, ...texts: string[]): boolean {
  const terms = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const content = texts.join(' ').toLocaleLowerCase();
  return terms.every((term) => content.includes(term));
}
