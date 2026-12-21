export type PwaApp = 'admin' | 'leads' | 'portal';

export function registerWorkspaceWorker(app: PwaApp) {
  // The Admin and Leads apps share one worker at "/": it covers /admin, /leadership and the
  // sign-in page. The Volunteer app's worker stays at /portal, which wins there as the closer scope.
  return app === 'portal'
    ? navigator.serviceWorker.register('/sw-portal.js', { scope: '/portal' })
    : navigator.serviceWorker.register('/sw-admin.js', { scope: '/' });
}
