export const TRACK_REQUESTS_PATH = '/dashboard/pr/track';

export function notificationDestination(actionPath: string): string {
  return actionPath.split('?')[0];
}
