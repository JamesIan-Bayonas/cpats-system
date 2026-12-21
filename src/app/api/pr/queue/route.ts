// src/app/api/pr/queue/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { Role, PRStatus, type Prisma } from '@prisma/client';
import { prisma } from '@/shared/prisma';
import { QueueFetchSchema } from '@/validation/queue.schema';
import { authorizeRequest } from '@/shared/rbac';

import { clearanceVersions, unreadClearances } from '@/shared/clearance-read';
import { receiptChoices } from '@/shared/receiving-forms';

const retiredFiscalFields = { businessNecessityVerified: true, businessBudgetAvailable: true } as const;

const financialClearanceOrders = {
  OR: [
    { purchaseMethod: null },
    { purchaseMethod: { not: 'ONLINE_CASH' } },
    { onlinePurchase: { isNot: null } },
  ],
} satisfies Prisma.PurchaseOrderWhereInput;

async function unreadFor(userId: string, versions: Map<string, string>) {
  if (!versions.size) return versions;
  const reads = await prisma.clearanceRead.findMany({
    where: { userId, requestId: { in: [...versions.keys()] } },
    select: { requestId: true, version: true },
  });
  return unreadClearances(versions, reads);
}

export async function POST(request: NextRequest) {
  try {
    const auth = await authorizeRequest(request, Object.values(Role));
    if (!auth.success) return auth.response;
    const activeUser = auth.user;

    const rawBody = await request.json();
    const validation = QueueFetchSchema.safeParse(rawBody);

    if (!validation.success) {
      return NextResponse.json(
        { success: false, errors: validation.error.format() },
        { status: 422 }
      );
    }

    const { role, departmentId } = validation.data;
    const trackReads = validation.data.clearanceUnread;
    if (trackReads && (activeUser.role !== Role.Business_Office || role !== Role.Business_Office)) {
      return NextResponse.json({ success: false, error: 'Business Office only.' }, { status: 403 });
    }
    if (validation.data.clearanceCountOnly) {
      if (activeUser.role !== Role.Business_Office || role !== Role.Business_Office) {
        return NextResponse.json({ success: false, error: 'Business Office only.' }, { status: 403 });
      }
      if (trackReads) {
        const rows = await prisma.purchaseRequest.findMany({
          where: { status: PRStatus.Awaiting_Check_Issuance, purchaseOrders: { some: financialClearanceOrders } },
          select: { id: true, purchaseOrders: {
            where: financialClearanceOrders, orderBy: { id: 'asc' },
            select: { id: true, isCheckIssued: true, purchaseMethod: true, onlinePurchase: { select: { stage: true, revision: true } } },
          } },
        });
        const unread = await unreadFor(activeUser.id, clearanceVersions(rows));
        return NextResponse.json({ success: true, count: unread.size }, { status: 200 });
      }
      // Count requests once. View-only online orders remain accessible in the full queue.
      const count = await prisma.purchaseRequest.count({
        where: {
          status: PRStatus.Awaiting_Check_Issuance,
          purchaseOrders: { some: {
            isCheckIssued: false,
            OR: [
              { onlinePurchase: { is: null }, OR: [{ purchaseMethod: null }, { purchaseMethod: { not: 'ONLINE_CASH' } }] },
              { onlinePurchase: { is: { stage: { in: ['AWAITING_BO', 'AUTHORIZED'] } } } },
            ],
          } },
        },
      });
      return NextResponse.json({ success: true, count }, { status: 200 });
    }

    if (activeUser.role !== Role.Global_Auditor && activeUser.role !== role) {
      return NextResponse.json(
        { success: false, error: `FORBIDDEN: User role '${activeUser.role}' cannot access queue for '${role}'.` },
        { status: 403 }
      );
    }

    if (role === Role.Requesting_Office &&
        activeUser.role === Role.Requesting_Office &&
        departmentId && departmentId !== activeUser.departmentId) {
      return NextResponse.json(
        { success: false, error: 'FORBIDDEN: Requesting Office records are limited to your own department.' },
        { status: 403 }
      );
    }

    const targetedDepartmentId = activeUser.role === Role.Global_Auditor
      ? departmentId || activeUser.departmentId
      : activeUser.departmentId;

    switch (role) {
      case Role.Requesting_Office:
        const regionalRequests = await prisma.purchaseRequest.findMany({
          where: { departmentId: targetedDepartmentId },
          orderBy: { updatedAt: 'desc' },
          include: {
            department: { select: { code: true, name: true } },
            auditLogs: {
              omit: retiredFiscalFields,
              orderBy: { createdAt: 'desc' },
              include: {
                actor: { select: { email: true, role: true } }
              }
            }
          }
        });
        return NextResponse.json({ success: true, data: regionalRequests }, { status: 200 });

      case Role.Business_Office:
        const businessQueue = await prisma.purchaseRequest.findMany({
          where: {
            OR: [
              { status: { in: [PRStatus.Pending_Business_Approval, PRStatus.Returned_for_Correction, PRStatus.Pending_Business_Revision] } },
              { status: PRStatus.Awaiting_Check_Issuance, purchaseOrders: { some: financialClearanceOrders } },
            ],
          },
          orderBy: { createdAt: 'asc' },
          include: {
            department: { select: { code: true, name: true } },
            purchaseOrders: {
              where: financialClearanceOrders,
              ...(trackReads ? { orderBy: { id: 'asc' as const } } : {}),
              select: { id: true, poNumber: true, isCheckIssued: true, paymentType: true, purchaseMethod: true, onlinePurchase: { select: { stage: true, updatedAt: true, revision: true } } },
            },
            auditLogs: {
              omit: retiredFiscalFields,
              orderBy: { createdAt: 'desc' },
              include: {
                actor: { select: { email: true, role: true } }
              }
            }
          }
        });
        if (trackReads) {
          const versions = clearanceVersions(businessQueue.filter(row => row.status === PRStatus.Awaiting_Check_Issuance));
          try {
            const unread = await unreadFor(activeUser.id, versions);
            return NextResponse.json({ success: true, data: businessQueue.map(row => ({
              ...row, unreadVersion: unread.get(row.id) ?? null,
            })) }, { status: 200 });
          } catch (error) {
            // Keep the existing work queue available if read tracking is offline.
            const readsSetupRequired = error instanceof Error && 'code' in error && error.code === 'P2021';
            console.warn(readsSetupRequired
              ? 'Financial Clearance: ClearanceRead table missing. Run npm run clearance:setup.'
              : 'Financial Clearance: unread status lookup failed.');
            return NextResponse.json({ success: true, data: businessQueue, readsUnavailable: true, readsSetupRequired }, { status: 200 });
          }
        }
        return NextResponse.json({ success: true, data: businessQueue }, { status: 200 });

      case Role.Admin_Office:
        const adminQueue = await prisma.purchaseRequest.findMany({
          where: {
            OR: [
              { status: PRStatus.Pending_Admin_Approval },
              {
                status: {
                  in: [PRStatus.Returned_for_Correction, PRStatus.Pending_Business_Revision, PRStatus.Declined]
                },
                auditLogs: {
                  some: {
                    actor: { role: Role.Admin_Office },
                    previousState: PRStatus.Pending_Admin_Approval,
                    newState: {
                      in: [PRStatus.Returned_for_Correction, PRStatus.Pending_Business_Revision, PRStatus.Declined]
                    }
                  }
                }
              }
            ]
          },
          orderBy: { updatedAt: 'desc' },
          include: {
            department: { select: { code: true, name: true } },
            auditLogs: {
              omit: retiredFiscalFields,
              orderBy: { createdAt: 'desc' },
              include: {
                actor: { select: { email: true, role: true } }
              }
            }
          }
        });
        return NextResponse.json({ success: true, data: adminQueue }, { status: 200 });

      case Role.Purchasing_Office:
        const [purchasingQueue, pendingOnlineCheckouts] = await Promise.all([
          prisma.purchaseRequest.findMany({
            where: { status: PRStatus.Approved_Awaiting_PO },
            orderBy: { createdAt: 'asc' },
            include: { department: { select: { code: true, name: true } }, auditLogs: { select: { createdAt: true, previousState: true, newState: true } } },
          }),
          prisma.purchaseOrder.findMany({
            where: {
              purchaseMethod: 'ONLINE_CASH', isCheckIssued: false, onlinePurchase: { is: null },
              purchaseRequest: { status: PRStatus.Awaiting_Check_Issuance },
            },
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            take: 5,
            select: { id: true, poNumber: true, purchaseRequestId: true, purchaseRequest: { select: { department: { select: { code: true } } } } },
          }),
        ]);
        return NextResponse.json({ success: true, data: purchasingQueue, pendingOnlineCheckouts }, { status: 200 });

      case Role.Receiving_Custodian:
        const receivingQueue = await prisma.purchaseOrder.findMany({
          where: {
            purchaseRequest: { status: PRStatus.Ready_for_Purchase },
            receivingReports: { none: {} }
          },
          orderBy: { createdAt: 'asc' },
          include: {
            receivingForms: { select: {
              kind: true, version: true,
              revisions: { orderBy: { version: 'desc' }, take: 1, select: { id: true, version: true, payload: true } },
            } },
            purchaseRequest: {
              include: { department: { select: { code: true, name: true } }, auditLogs: { select: { createdAt: true, previousState: true, newState: true } } }
            }
          }
        });
        return NextResponse.json({ success: true, data: receivingQueue.map(({ receivingForms, ...po }) => ({
          ...po, choices: receiptChoices(receivingForms),
        })) }, { status: 200 });

      default:
        return NextResponse.json(
          { success: false, error: "CRITICAL COMPLIANCE ERROR: Role parameters match outside functional data queues." },
          { status: 400 }
        );
    }
  } catch (error: unknown) {
    console.error("QUEUE ACQUISITION ENGINE CRASH:", error);
    return NextResponse.json(
      { success: false, error: "Relational data tracking node failed to resolve matching line entities." },
      { status: 500 }
    );
  }
}
