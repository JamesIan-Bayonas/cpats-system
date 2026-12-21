import { NextRequest, NextResponse } from 'next/server';
import { PRStatus, Role } from '@prisma/client';
import { z } from 'zod';
import { authorizeRequest } from '@/shared/rbac';
import { prisma } from '@/shared/prisma';
import { clearanceVersions } from '@/shared/clearance-read';

const input = z.object({ requestId: z.string().uuid(), version: z.string().min(1).max(100) }).strict();

export async function POST(request: NextRequest) {
  const auth = await authorizeRequest(request, Role.Business_Office);
  if (!auth.success) return auth.response;
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ success: false }, { status: 422 });
  const { requestId, version } = parsed.data;
  try {
    const row = await prisma.purchaseRequest.findFirst({
      where: { id: requestId, status: PRStatus.Awaiting_Check_Issuance },
      select: { id: true, purchaseOrders: {
        orderBy: { id: 'asc' },
        select: { id: true, isCheckIssued: true, purchaseMethod: true, onlinePurchase: { select: { stage: true, revision: true } } },
      } },
    });
    if (!row || clearanceVersions([row]).get(requestId) !== version) {
      return NextResponse.json({ success: false }, { status: 409 });
    }
    // A delayed acknowledgement can never consume a newer revision.
    await prisma.clearanceRead.createMany({
      data: [{ userId: auth.user.id, requestId, version }], skipDuplicates: true,
    });
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ success: false }, { status: 503 });
  }
}
