export type PwaApp = 'admin' | 'portal';

export function registerWorkspaceWorker(app: PwaApp) {
  // Include the exact manifest start_url as well as nested routes.
  return navigator.serviceWorker.register(`/sw-${app}.js`, { scope: `/${app}` });
}
