import { NextRequest, NextResponse } from 'next/server';
import { Prisma, Role } from '@prisma/client';
import { TRACK_REQUESTS_PATH } from '@/shared/notification-destinations';
import { prisma } from '@/shared/prisma';
import { authorizeRequest } from '@/shared/rbac';
import { NotificationListSchema } from '@/validation/notification.schema';

const NOTIFIED_ROLES = Object.values(Role);

export async function GET(request: NextRequest) {
  const auth = await authorizeRequest(request, NOTIFIED_ROLES);
  if (!auth.success) return auth.response;

  const validation = NotificationListSchema.safeParse({
    limit: request.nextUrl.searchParams.get('limit') || undefined,
    view: request.nextUrl.searchParams.get('view') || undefined,
  });
  if (!validation.success) return NextResponse.json({ success: false, errors: validation.error.format() }, { status: 422 });

  await prisma.notification.deleteMany({
    where: { recipientId: auth.user.id, trashedAt: { not: null }, purgeAfter: { lte: new Date() } },
  });

  const view = validation.data.view;
  const unreadInbox = { recipientId: auth.user.id, readAt: null, archivedAt: null, trashedAt: null };
  const [notifications, unreadCount, trashCount, archiveCount, [trackRequests]] = await prisma.$transaction([
    prisma.notification.findMany({
      where: {
        recipientId: auth.user.id,
        trashedAt: view === 'trash' ? { not: null } : null,
        ...(view !== 'trash' && { archivedAt: view === 'archive' ? { not: null } : null }),
      },
      orderBy: { createdAt: 'desc' },
      take: validation.data.limit,
      select: { id: true, prId: true, sourceAuditLogId: true, title: true, message: true, actionPath: true, readAt: true, archivedAt: true, trashedAt: true, purgeAfter: true, createdAt: true },
    }),
    prisma.notification.count({ where: unreadInbox }),
    prisma.notification.count({ where: { recipientId: auth.user.id, trashedAt: { not: null } } }),
    prisma.notification.count({ where: { recipientId: auth.user.id, archivedAt: { not: null }, trashedAt: null } }),
    // Match the route segment exactly even with a case-insensitive MySQL collation.
    prisma.$queryRaw<[{ unreadCount: bigint }]>`
      SELECT COUNT(*) AS unreadCount FROM Notification
      WHERE recipientId = ${unreadInbox.recipientId}
        AND readAt IS NULL AND archivedAt IS NULL AND trashedAt IS NULL
        AND BINARY SUBSTRING_INDEX(actionPath, '?', 1) = ${TRACK_REQUESTS_PATH}
    `,
  ], { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });

  const trackRequestsUnreadCount = Number(trackRequests.unreadCount);
  return NextResponse.json({ success: true, data: { notifications, unreadCount, trashCount, archiveCount, trackRequestsUnreadCount } });
}
