type Order = {
  id: string;
  isCheckIssued: boolean;
  purchaseMethod?: string | null;
  onlinePurchase?: { stage: string; revision: number } | null;
};

// Ignore unrelated timestamps, document downloads and view-only online purchases.
export function clearanceVersion(order: Order): string | null {
  if (order.isCheckIssued) return null;
  const plan = order.onlinePurchase;
  if (!plan) return order.purchaseMethod === 'ONLINE_CASH' ? null : order.id + ':release';
  if (plan.stage !== 'AWAITING_BO' && plan.stage !== 'AUTHORIZED') return null;
  return [order.id, plan.stage, plan.revision].join(':');
}

export function clearanceTarget<T extends Order>(orders: T[]) {
  return orders.find(order => clearanceVersion(order) !== null)
    ?? orders.find(order => !order.isCheckIssued || order.onlinePurchase);
}

export function clearanceVersions(rows: { id: string; purchaseOrders: Order[] }[]) {
  const versions = new Map<string, string>();
  for (const row of rows) {
    const target = clearanceTarget(row.purchaseOrders);
    const version = target && clearanceVersion(target);
    if (version) versions.set(row.id, version);
  }
  return versions;
}

export function unreadClearances(versions: Map<string, string>, reads: { requestId: string; version: string }[]) {
  const unread = new Map(versions);
  for (const read of reads) {
    if (read.version === unread.get(read.requestId)) unread.delete(read.requestId);
  }
  return unread;
}
