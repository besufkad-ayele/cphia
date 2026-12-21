export type PwaApp = 'admin' | 'portal';

export function registerWorkspaceWorker(app: PwaApp) {
  // The Admin app's scope is "/" so captains' and supervisors' /leadership pages are inside
  // it too. The Volunteer app stays at /portal, which wins there as the closer scope.
  return navigator.serviceWorker.register(`/sw-${app}.js`, { scope: app === 'admin' ? '/' : '/portal' });
}
