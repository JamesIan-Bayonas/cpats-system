export const requestSorts = {
  updated: 'Recently updated',
  newest: 'Newest filed',
  oldest: 'Oldest filed',
};
export type RequestSort = keyof typeof requestSorts;

type TrackingRecord = {
  id: string;
  createdAt: string;
  updatedAt: string;
  justification: string;
  itemsPayload?: unknown;
};

export function orderRequests<T extends TrackingRecord>(records: readonly T[], sort: RequestSort): T[] {
  const field = sort === 'updated' ? 'updatedAt' : 'createdAt';
  const direction = sort === 'oldest' ? 1 : -1;
  return [...records].sort((a, b) => {
    const difference = Date.parse(a[field]) - Date.parse(b[field]);
    return difference * direction || a.id.localeCompare(b.id);
  });
}

// Match notification references, disambiguating against the whole department before paging.
function shortReference(id: string) {
  return 'PR-' + id.slice(0, 8).toUpperCase();
}

export function requestReferences(records: readonly { id: string }[]) {
  const seen = new Set<string>();
  const repeated = new Set<string>();
  for (const { id } of records) {
    const label = shortReference(id);
    if (seen.has(label)) repeated.add(label);
    seen.add(label);
  }
  return (id: string) => {
    const label = shortReference(id);
    return repeated.has(label) ? id : label;
  };
}

export function matchesRequest(request: TrackingRecord, search: string): boolean {
  const query = search.trim().toLowerCase();
  if (!query || request.id.toLowerCase().includes(query) || request.justification.toLowerCase().includes(query)) return true;
  if (query.startsWith('pr-') && shortReference(request.id).toLowerCase().includes(query)) return true;
  let items = request.itemsPayload;
  if (typeof items === 'string') {
    try { items = JSON.parse(items); } catch { return false; }
  }
  if (!Array.isArray(items)) return false;
  return items.some(item => {
    if (!item || typeof item !== 'object') return false;
    const name = item.itemName || item.name;
    if (typeof name !== 'string') return false;
    const quantity = item.quantity || item.qty || 1;
    return `${name} (x${quantity})`.toLowerCase().includes(query);
  });
}
