// Keep raw states available for audit exports and existing history filters.
export function revisionLabel(event: { previousState: string | null; newState: string }) {
  if (event.newState === 'Pending_Business_Revision') return 'Admin returned to Business Office';
  if (event.previousState === 'Pending_Business_Revision') {
    if (event.newState === 'Returned_for_Correction') return 'Business forwarded for requester correction';
    if (event.newState === 'Pending_Admin_Approval') return 'Business resubmitted to Admin';
  }
  if (event.previousState === 'Returned_for_Correction' && event.newState === 'Pending_Business_Approval') {
    return 'Requester corrected and resubmitted';
  }
}
