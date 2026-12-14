import { normalizeSector, subsectorOptionsForSector } from '@cphia/shared/constants';
import { isTeamStatus } from '@/app/lib/admin/ops';
import { parseSubsector } from '@/app/lib/admin/registration-filters';

export function teamSectorFields(body: Record<string, unknown>) {
  const sector = normalizeSector(String(body.sector ?? '').trim()) || '';
  const parsedSubsector = parseSubsector(String(body.subsector ?? '').trim());
  const subsector = sector && parsedSubsector && subsectorOptionsForSector(sector).includes(parsedSubsector)
    ? parsedSubsector
    : '';
  return { sector, subsector };
}

export function teamPayload(body: Record<string, unknown>) {
  const status = String(body.status ?? 'active');
  const supervisorAdminId = body.supervisorAdminId ? String(body.supervisorAdminId) : null;
  const coSupervisorAdminId = body.coSupervisorAdminId ? String(body.coSupervisorAdminId) : null;
  if (supervisorAdminId && coSupervisorAdminId && supervisorAdminId === coSupervisorAdminId) {
    return { error: 'The same account cannot be both supervisor and co-supervisor on one space.' as const };
  }
  const { sector, subsector } = teamSectorFields(body);
  const requiredCount = Math.max(0, Math.floor(Number(body.requiredCount ?? body.required_count ?? 0)) || 0);
  const backupCount = Math.max(0, Math.floor(Number(body.backupCount ?? body.backup_count ?? 0)) || 0);
  return {
    cohort_id: String(body.cohortId ?? ''),
    name: String(body.name ?? '').trim().slice(0, 120),
    code: String(body.code ?? '').trim().slice(0, 40),
    description: String(body.description ?? '').trim().slice(0, 2000),
    sector,
    subsector,
    supervisor_admin_id: supervisorAdminId,
    co_supervisor_admin_id: coSupervisorAdminId,
    status: isTeamStatus(status) ? status : 'active',
    is_lost_and_found: body.isLostAndFound === true || body.is_lost_and_found === true,
    required_count: requiredCount,
    backup_count: backupCount,
  };
}
