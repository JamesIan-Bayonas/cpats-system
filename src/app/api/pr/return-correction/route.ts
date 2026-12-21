import { NextRequest, NextResponse } from 'next/server';
import { PRStatus, Role } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '@/shared/prisma';
import { authorizeRequest } from '@/shared/rbac';
import { dispatchNotificationForAuditLog } from '@/shared/notifications';
import { StandardPRSchema } from '@/validation/pr.schema';
import { isWorkflowConflict, WORKFLOW_CONFLICT_MESSAGE } from '@/shared/workflow-conflict';

const RequestIdSchema = z.string().uuid();

class StaleReturnedRequestError extends Error {}

export async function GET(request: NextRequest) {
  try {
    const auth = await authorizeRequest(request, Role.Requesting_Office);
    if (!auth.success) return auth.response;

    const requestId = request.nextUrl.searchParams.get('prId');
    const parsedId = RequestIdSchema.safeParse(requestId);
    if (!parsedId.success) {
      return NextResponse.json(
        { success: false, error: 'A valid returned request reference is required.' },
        { status: 400 }
      );
    }

    const record = await prisma.purchaseRequest.findUnique({
      where: { id: parsedId.data },
      include: {
        auditLogs: {
          where: { newState: { in: [PRStatus.Returned_for_Correction, PRStatus.Pending_Business_Revision] } },
          orderBy: { createdAt: 'desc' },
          take: 2,
          select: {
            id: true, previousState: true, newState: true,
            remarks: true,
            createdAt: true,
            actor: { select: { role: true } },
          },
        },
      },
    });

    if (!record || record.departmentId !== auth.user.departmentId) {
      return NextResponse.json(
        { success: false, error: 'Returned request not found for your department.' },
        { status: 404 }
      );
    }

    if (record.status !== PRStatus.Returned_for_Correction) {
      return NextResponse.json(
        { success: false, error: 'This request is no longer available for correction.' },
        { status: 409 }
      );
    }

    return NextResponse.json({
      success: true,
      data: {
        id: record.id,
        justification: record.justification,
        itemsPayload: record.itemsPayload,
        adminProofFilePath: record.adminProofFilePath,
        isDirectPoBypass: record.isDirectPoBypass,
        returnFeedback: record.auditLogs[0] ?? null,
        adminFeedback: record.auditLogs[0]?.previousState === PRStatus.Pending_Business_Revision
          && record.auditLogs[1]?.newState === PRStatus.Pending_Business_Revision
          && record.auditLogs[1]?.actor.role === Role.Admin_Office ? record.auditLogs[1] : null,
      },
    });
  } catch (error: unknown) {
    console.error('RETURNED REQUEST LOAD FAILURE:', error);
    return NextResponse.json(
      { success: false, error: 'Unable to load this returned request.' },
      { status: 500 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const auth = await authorizeRequest(request, Role.Requesting_Office);
    if (!auth.success) return auth.response;

    const rawBody = await request.json();
    const parsedId = RequestIdSchema.safeParse(rawBody?.prId);
    const validation = StandardPRSchema.safeParse(rawBody);

    if (!parsedId.success) {
      return NextResponse.json(
        { success: false, error: 'A valid returned request reference is required.' },
        { status: 400 }
      );
    }

    if (!validation.success) {
      return NextResponse.json(
        { success: false, errors: validation.error.format() },
        { status: 422 }
      );
    }

    const currentRecord = await prisma.purchaseRequest.findUnique({
      where: { id: parsedId.data },
      select: { departmentId: true, status: true, updatedAt: true,
        auditLogs: { where: { newState: PRStatus.Returned_for_Correction }, orderBy: { createdAt: 'desc' },
          take: 1, select: { id: true, previousState: true } },
      },
    });

    if (!currentRecord || currentRecord.departmentId !== auth.user.departmentId) {
      return NextResponse.json(
        { success: false, error: 'Returned request not found for your department.' },
        { status: 404 }
      );
    }

    const feedback = currentRecord.auditLogs?.[0];
    if ((feedback?.previousState === PRStatus.Pending_Business_Revision || rawBody.correctionId !== undefined)
      && (!feedback?.id || feedback.id !== rawBody.correctionId)) {
      return NextResponse.json({ success: false, error: 'This correction has changed. Reopen it from Track Requests.' }, { status: 409 });
    }
    if (currentRecord.status !== PRStatus.Returned_for_Correction) {
      return NextResponse.json(
        { success: false, error: 'This request was already processed and cannot be resubmitted again.' },
        { status: 409 }
      );
    }

    const { justification, items } = validation.data;
    const executionResult = await prisma.$transaction(async (tx) => {
      const updateResult = await tx.purchaseRequest.updateMany({
        where: {
          id: parsedId.data,
          departmentId: auth.user.departmentId,
          status: PRStatus.Returned_for_Correction,
          updatedAt: currentRecord.updatedAt,
        },
        data: {
          justification,
          itemsPayload: items,
          status: PRStatus.Pending_Business_Approval,
        },
      });

      if (updateResult.count !== 1) throw new StaleReturnedRequestError();

      const auditLog = await tx.auditLog.create({
        data: {
          prId: parsedId.data,
          actorId: auth.user.id,
          previousState: PRStatus.Returned_for_Correction,
          newState: PRStatus.Pending_Business_Approval,
          remarks: 'Returned requisition corrected and resubmitted to the Business Office for evaluation.',
        },
      });

      const record = await tx.purchaseRequest.findUniqueOrThrow({ where: { id: parsedId.data } });
      return { record, auditLogId: auditLog.id };
    });

    await dispatchNotificationForAuditLog(executionResult.auditLogId);

    return NextResponse.json({ success: true, data: executionResult.record });
  } catch (error: unknown) {
    if (isWorkflowConflict(error)) return NextResponse.json({ success: false, error: WORKFLOW_CONFLICT_MESSAGE }, { status: 409 });
    if (error instanceof StaleReturnedRequestError) {
      return NextResponse.json(
        { success: false, error: 'This request changed while you were editing it. Refresh the records page to see its current status.' },
        { status: 409 }
      );
    }

    console.error('RETURNED REQUEST RESUBMISSION FAILURE:', error);
    return NextResponse.json(
      { success: false, error: 'Unable to resubmit this corrected request.' },
      { status: 500 }
    );
  }
}
