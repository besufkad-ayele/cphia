export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs' && process.env.ALERT_CENTER === 'live' &&
      process.env.TRACKING_MODE !== 'sample' && process.env.NEXT_PHASE !== 'phase-production-build') {
    const { getSupabaseAdmin } = await import('./app/lib/supabase/server');
    const runtime = globalThis as typeof globalThis & { alertCleanup?: NodeJS.Timeout };
    if (runtime.alertCleanup) clearInterval(runtime.alertCleanup);
    const clean = async () => {
      const {error} = await getSupabaseAdmin().from('alert_coordination').delete().lt('expires_at',new Date().toISOString());
      if(error) throw error;
    };
    const run = () => void clean().catch(() => console.error('Alert expiry cleanup failed'));
    runtime.alertCleanup = setInterval(run, 60000);
    runtime.alertCleanup.unref();
    run();
  }
  if (process.env.NEXT_RUNTIME === 'nodejs' && process.env.ALERT_CENTER === 'live' &&
      process.env.ALERT_NOTIFICATIONS === 'live' && process.env.TRACKING_MODE === 'live' &&
      process.env.NEXT_PHASE !== 'phase-production-build') {
    const { dispatchAlerts } = await import('./app/lib/alerts/dispatch');
    const run = () => void dispatchAlerts().catch(() => console.error('Alert delivery check failed'));
    const runtime = globalThis as typeof globalThis & { incidentTimer?: NodeJS.Timeout };
    if (runtime.incidentTimer) clearInterval(runtime.incidentTimer);
    runtime.incidentTimer = setInterval(run, 10000);
    runtime.incidentTimer.unref();
    run();
  }
  if (
    process.env.NEXT_RUNTIME === 'nodejs' &&
    process.env.COURSE_NOTIFICATIONS === 'live' &&
    process.env.TRACKING_MODE !== 'sample' &&
    process.env.NEXT_PHASE !== 'phase-production-build'
  ) {
    const { dispatch } = await import('./app/lib/courses/dispatch');
    const run = () => void dispatch().catch(() => console.error('Training reminder scheduler failed'));
    const runtime = globalThis as typeof globalThis & { trainingTimer?: NodeJS.Timeout };
    if (runtime.trainingTimer) clearInterval(runtime.trainingTimer);
    runtime.trainingTimer = setInterval(run, 900000);
    runtime.trainingTimer.unref();
    run();
  }
  if (
    process.env.NEXT_RUNTIME === 'nodejs' &&
    process.env.TRACKING_MODE === 'live' &&
    process.env.NEXT_PHASE !== 'phase-production-build'
  ) {
    const { runChecks } = await import('./app/lib/tracking/notify');
    const run = () =>
      void runChecks().catch(() =>
        console.error('Location check scheduler failed. Check roster access and local storage.'),
      );
    const runtime = globalThis as typeof globalThis & { locationTimer?: NodeJS.Timeout };
    if (runtime.locationTimer) clearInterval(runtime.locationTimer);
    runtime.locationTimer = setInterval(run, 30000);
    runtime.locationTimer.unref();
    run();
    run();
  }
}
