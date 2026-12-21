'use client';

import { CaptainAssignments } from '@/components/admin/captain-assignments';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { toast } from 'sonner';
import {
  SECTORS,
  subsectorFieldForSector,
  subsectorLabelForSector,
  subsectorOptionsForSector,
} from '@cphia/shared/constants';
import { downloadExportResponse, readExportError } from '@/app/lib/admin/download-export';
import { adminFetch } from '@/app/lib/admin/messages';
import { formatVolunteerName } from '@/app/lib/admin/types';
import { Banner, controlClass, Field, PageHeader } from '@/components/admin/console';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { href } from '@/lib/app-href';
import { cn } from '@/lib/utils';

type Admin = { id: string; full_name: string | null; email: string; role_key?: string | null };
type Person = {
  id: string;
  registration_id: string;
  first_name: string;
  middle_name?: string | null;
  last_name: string;
  sector: string;
  health_subsectors?: string[] | null;
  role_subsectors?: string[] | null;
  email?: string;
  phone?: string;
};
type Member = { id: string; role: string; registrationId: string; person: Person | null };
type Lead = {
  id: string;
  role: string;
  adminId: string;
  admin: Admin | null;
};
type Shift = { id: string; name: string; shift_date: string; start_time: string; end_time: string; kind: string; sheet_status: string };
type Detail = {
  team: {
    id: string;
    cohort_id: string;
    name: string;
    code: string;
    description: string;
    sector: string;
    subsector: string;
    supervisor_admin_id: string | null;
    co_supervisor_admin_id: string | null;
    status: string;
    is_lost_and_found: boolean;
    ops_cohorts: { id: string; name: string; code: string } | { id: string; name: string; code: string }[] | null;
  };
  members: Member[];
  leads: Lead[];
  admins: Admin[];
  shifts: Shift[];
  canAssign: boolean;
  readOnly?: boolean;
};

function one<T>(value: T | T[] | null) {
  if (Array.isArray(value)) return value[0] ?? null;
  return value;
}

function roleHint(roleKey?: string | null) {
  if (roleKey === 'supervisor') return ' · supervisor';
  if (roleKey === 'co_supervisor') return ' · co-supervisor';
  if (roleKey === 'zone_captain') return ' · zone captain';
  if (roleKey === 'co_zone_captain') return ' · co-zone captain';
  return '';
}

function leadLabel(role: string) {
  if (role === 'zone_captain') return 'Zone captain';
  if (role === 'co_zone_captain') return 'Co-zone captain';
  return role;
}

function personSubsectors(person: Person) {
  const field = subsectorFieldForSector(person.sector);
  if (field === 'health_subsectors') return person.health_subsectors ?? [];
  if (field === 'role_subsectors') return person.role_subsectors ?? [];
  return [...(person.health_subsectors ?? []), ...(person.role_subsectors ?? [])];
}

function personMeta(person: Person) {
  const subs = personSubsectors(person);
  return [person.registration_id, person.sector, ...subs].filter(Boolean).join(' · ');
}

export default function TeamDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [detail, setDetail] = useState<Detail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [sector, setSector] = useState('');
  const [subsector, setSubsector] = useState('');
  const [filtersReady, setFiltersReady] = useState(false);
  const [candidates, setCandidates] = useState<Person[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [searching, setSearching] = useState(false);
  const [newLeadAdminId, setNewLeadAdminId] = useState('');
  const [newLeadRole, setNewLeadRole] = useState<'zone_captain' | 'co_zone_captain'>('zone_captain');
  const [exporting, setExporting] = useState(false);

  async function load() {
    const next = await adminFetch<Detail>(`/api/admin/teams/${params.id}`);
    setDetail(next);
    if (!filtersReady) {
      setSector(next.team.sector || '');
      setSubsector(next.team.subsector || '');
      setFiltersReady(true);
    }
  }

  useEffect(() => {
    load().catch((reason: Error) => setError(reason.message));
  }, [params.id]);

  useEffect(() => {
    if (!detail || !filtersReady) return;
    const handle = window.setTimeout(() => {
      setSearching(true);
      const search = new URLSearchParams({
        mode: 'candidates',
        cohortId: detail.team.cohort_id,
      });
      if (query.trim()) search.set('q', query.trim());
      if (sector.trim()) search.set('sector', sector.trim());
      if (subsector.trim()) search.set('subsector', subsector.trim());
      adminFetch<{ candidates: Person[] }>(`/api/admin/teams?${search}`)
        .then((payload) => setCandidates(payload.candidates ?? []))
        .catch((reason: Error) => setError(reason.message))
        .finally(() => setSearching(false));
    }, 250);
    return () => window.clearTimeout(handle);
  }, [detail, query, sector, subsector, filtersReady]);

  const memberIds = useMemo(() => new Set((detail?.members ?? []).map((row) => row.registrationId)), [detail]);
  const visibleCandidates = candidates.filter((person) => !memberIds.has(person.id));
  const filterSubsectorOptions = useMemo(() => subsectorOptionsForSector(sector), [sector]);
  const spaceSubsectorOptions = useMemo(
    () => subsectorOptionsForSector(detail?.team.sector || ''),
    [detail?.team.sector],
  );
  const assignedLeadIds = useMemo(() => {
    const ids = new Set((detail?.leads ?? []).map((lead) => lead.adminId));
    if (detail?.team.supervisor_admin_id) ids.add(detail.team.supervisor_admin_id);
    if (detail?.team.co_supervisor_admin_id) ids.add(detail.team.co_supervisor_admin_id);
    return ids;
  }, [detail]);
  const leadCandidates = (detail?.admins ?? []).filter((admin) => ['zone_captain', 'co_zone_captain'].includes(admin.role_key || '') && !assignedLeadIds.has(admin.id));
  const readOnly = Boolean(detail?.readOnly);

  function patchTeam(partial: Partial<Detail['team']>) {
    setDetail((current) => (current ? { ...current, team: { ...current.team, ...partial } } : current));
  }

  function selectAllVisible() {
    setSelected(new Set(visibleCandidates.map((person) => person.id)));
  }

  function clearSelection() {
    setSelected(new Set());
  }

  async function saveTeam() {
    if (!detail || readOnly) return;
    try {
      await adminFetch(`/api/admin/teams/${params.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          cohortId: detail.team.cohort_id,
          name: detail.team.name,
          code: detail.team.code,
          description: detail.team.description,
          sector: detail.team.sector,
          subsector: detail.team.subsector,
          supervisorAdminId: detail.team.supervisor_admin_id,
          coSupervisorAdminId: detail.team.co_supervisor_admin_id,
          status: detail.team.status,
          isLostAndFound: detail.team.is_lost_and_found,
        }),
      });
      toast.success('Space saved.');
      setSector(detail.team.sector || '');
      setSubsector(detail.team.subsector || '');
      await load();
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : 'Could not save the space.');
    }
  }

  async function removeTeam() {
    if (readOnly) return;
    if (!window.confirm('Delete this operational space and its memberships?')) return;
    try {
      await adminFetch(`/api/admin/teams/${params.id}`, { method: 'DELETE' });
      router.push(href('/admin/teams'));
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : 'Could not delete the space.');
    }
  }

  async function addSelected() {
    if (readOnly) return;
    const registrationIds = [...selected];
    if (!registrationIds.length) return;
    try {
      const url = `/api/admin/teams/${params.id}/members`;
      const assign = (confirmTraining: boolean, trainingReason="") => fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ registrationIds, role: 'member', confirmTraining, trainingReason }),
      });
      let response = await assign(false);
      if (!response.ok) {
        const problem = await response.json();
        if (problem.error !== 'TRAINING_WARNING') throw new Error(problem.message || 'Could not add members.');
        const reason=window.prompt(problem.message+' Enter a reason for the deployment audit.')?.trim();
        if(!reason)return;
        response = await assign(true,reason);
        if (!response.ok) throw new Error((await response.json()).message || 'Could not add members.');
      }
      toast.success(`Added ${registrationIds.length} volunteer(s).`);
      setSelected(new Set());
      await load();
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : 'Could not add members.');
    }
  }

  async function removeMember(memberId: string) {
    if (readOnly) return;
    try {
      await adminFetch(`/api/admin/teams/${params.id}/members?memberId=${memberId}`, { method: 'DELETE' });
      await load();
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : 'Could not remove member.');
    }
  }

  async function addLead() {
    if (readOnly || !newLeadAdminId) return;
    try {
      await adminFetch(`/api/admin/teams/${params.id}/leads`, {
        method: 'POST',
        body: JSON.stringify({ adminId: newLeadAdminId, role: newLeadRole }),
      });
      toast.success('Zone lead assigned.');
      setNewLeadAdminId('');
      await load();
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : 'Could not assign zone lead.');
    }
  }

  async function setLeadRole(leadId: string, role: string) {
    if (readOnly) return;
    try {
      await adminFetch(`/api/admin/teams/${params.id}/leads`, {
        method: 'PATCH',
        body: JSON.stringify({ leadId, role }),
      });
      await load();
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : 'Could not update lead role.');
    }
  }

  async function removeLead(leadId: string) {
    if (readOnly) return;
    try {
      await adminFetch(`/api/admin/teams/${params.id}/leads?leadId=${leadId}`, { method: 'DELETE' });
      await load();
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : 'Could not remove lead.');
    }
  }

  async function exportSpace() {
    setExporting(true);
    try {
      const response = await fetch(href(`/api/admin/teams/${params.id}/export`), { credentials: 'include' });
      if (!response.ok) throw new Error(await readExportError(response));
      await downloadExportResponse(response, `operational-space-${params.id}.xlsx`);
      toast.success('Export downloaded.');
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : 'Could not export.');
    } finally {
      setExporting(false);
    }
  }

  const team = detail?.team;
  const cohort = team ? one(team.ops_cohorts) : null;
  const dedication = team ? [team.sector, team.subsector].filter(Boolean).join(' · ') : '';

  return (
    <div className="grid gap-6">
      <PageHeader
        kicker="OPERATIONAL SPACE"
        title={team?.name || 'Space'}
        description={
          cohort
            ? `${cohort.code}${dedication ? ` · ${dedication}` : ''} · filter volunteers by sector/subsector and assign them here.`
            : 'Operational space detail'
        }
      >
        <Button variant="outline" className="h-11" disabled={exporting} onClick={() => void exportSpace()}>
          {exporting ? 'Exporting…' : 'Export Excel'}
        </Button>
        <Link href={href('/admin/shifts')} className={cn(buttonVariants({ variant: 'outline' }), 'h-11')}>Create ops shift</Link>
        {cohort ? (
          <Link href={href(`/admin/cohorts/${cohort.id}/ops`)} className={cn(buttonVariants({ variant: 'outline' }), 'h-11')}>
            Event ops board
          </Link>
        ) : null}
      </PageHeader>
      <Banner message={error} />
      {team ? (
        <>
          <Card>
            <CardHeader><CardTitle>Space record</CardTitle></CardHeader>
            <CardContent className="grid gap-3 md:grid-cols-2">
              <Field label="Name">
                <input className={controlClass} value={team.name} disabled={readOnly} onChange={(event) => patchTeam({ name: event.target.value })} />
              </Field>
              <Field label="Code">
                <input className={controlClass} value={team.code} disabled={readOnly} onChange={(event) => patchTeam({ code: event.target.value })} />
              </Field>
              <Field label="Dedicated sector">
                <select
                  className={controlClass}
                  value={team.sector || ''}
                  disabled={readOnly}
                  onChange={(event) => patchTeam({ sector: event.target.value, subsector: '' })}
                >
                  <option value="">Any sector</option>
                  {SECTORS.map((item) => (
                    <option key={item} value={item}>{item}</option>
                  ))}
                </select>
              </Field>
              <Field label={subsectorLabelForSector(team.sector)}>
                <select
                  className={controlClass}
                  value={team.subsector || ''}
                  disabled={readOnly || !spaceSubsectorOptions.length}
                  onChange={(event) => patchTeam({ subsector: event.target.value })}
                >
                  <option value="">{spaceSubsectorOptions.length ? 'Any subsector' : 'No subsectors for this sector'}</option>
                  {spaceSubsectorOptions.map((item) => (
                    <option key={item} value={item}>{item}</option>
                  ))}
                </select>
              </Field>
              <Field label="Supervisor (desk login)">
                <select
                  className={controlClass}
                  value={team.supervisor_admin_id || ''}
                  disabled={readOnly}
                  onChange={(event) => patchTeam({ supervisor_admin_id: event.target.value || null })}
                >
                  <option value="">Unassigned</option>
                  {(detail?.admins ?? [])
                    .slice()
                    .sort((a, b) => Number(b.role_key === 'supervisor') - Number(a.role_key === 'supervisor'))
                    .map((admin) => (
                      <option key={admin.id} value={admin.id}>
                        {admin.full_name || admin.email}{roleHint(admin.role_key)}
                      </option>
                    ))}
                </select>
              </Field>
              <Field label="Co-supervisor (desk login)">
                <select
                  className={controlClass}
                  value={team.co_supervisor_admin_id || ''}
                  disabled={readOnly}
                  onChange={(event) => patchTeam({ co_supervisor_admin_id: event.target.value || null })}
                >
                  <option value="">Unassigned</option>
                  {(detail?.admins ?? []).map((admin) => (
                    <option key={admin.id} value={admin.id}>
                      {admin.full_name || admin.email}{roleHint(admin.role_key)}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Status">
                <select className={controlClass} value={team.status} disabled={readOnly} onChange={(event) => patchTeam({ status: event.target.value })}>
                  <option value="active">active</option>
                  <option value="archived">archived</option>
                </select>
              </Field>
              <label className="flex items-center gap-2 text-sm text-zinc-200">
                <input
                  type="checkbox"
                  className="size-4 accent-[#e7c15a]"
                  checked={team.is_lost_and_found}
                  disabled={readOnly}
                  onChange={(event) => patchTeam({ is_lost_and_found: event.target.checked })}
                />
                Dedicated Lost &amp; Found team for this event
              </label>
              <div className="md:col-span-2">
                <Field label="Detail">
                  <textarea
                    className={`${controlClass} min-h-24 py-3`}
                    value={team.description}
                    disabled={readOnly}
                    onChange={(event) => patchTeam({ description: event.target.value })}
                  />
                </Field>
              </div>
              {!readOnly ? (
                <div className="flex gap-2">
                  <Button className="h-11" onClick={() => void saveTeam()}>Save space</Button>
                  <Button variant="ghost" className="h-11" onClick={() => void removeTeam()}>Delete</Button>
                </div>
              ) : (
                <p className="text-sm text-zinc-400 md:col-span-2">You can view this space because you are assigned to it. Editing is for desk admins.</p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Zone captains</CardTitle>
              <p className="text-sm text-zinc-400">
                Desk logins that mark attendance on this space. Supervisors submit for admin review. One person cannot hold two leadership slots here.
              </p>
            </CardHeader>
            <CardContent className="grid gap-3">
              {!readOnly ? (
                <div className="grid gap-3 sm:grid-cols-[1fr_auto_auto]">
                  <select className={controlClass} value={newLeadAdminId} onChange={(event) => setNewLeadAdminId(event.target.value)}>
                    <option value="">Pick a captain account</option>
                    {leadCandidates.map((admin) => (
                      <option key={admin.id} value={admin.id}>
                        {admin.full_name || admin.email}{roleHint(admin.role_key)}
                      </option>
                    ))}
                  </select>
                  <select
                    className={controlClass}
                    value={newLeadRole}
                    onChange={(event) => setNewLeadRole(event.target.value as 'zone_captain' | 'co_zone_captain')}
                  >
                    <option value="zone_captain">Zone captain</option>
                    <option value="co_zone_captain">Co-zone captain</option>
                  </select>
                  <Button className="h-11" disabled={!newLeadAdminId} onClick={() => void addLead()}>Assign</Button>
                </div>
              ) : null}
              <div className="grid gap-2">
                {(detail?.leads ?? []).map((lead) => (
                  <div key={lead.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/10 bg-black/25 px-3 py-3">
                    <div>
                      <p className="text-sm font-medium text-white">{lead.admin?.full_name || lead.admin?.email || 'Lead'}</p>
                      <p className="text-xs text-zinc-400"> {lead.admin?.email}{roleHint(lead.admin?.role_key)}</p>
                      {!['zone_captain','co_zone_captain'].includes(lead.admin?.role_key || '') &&
                        <p className="text-sm text-rose-400">Role mismatch. Replace this assignment with a captain account.</p>}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <select
                        className={`${controlClass} h-9 w-auto`}
                        value={lead.role}
                        disabled={readOnly}
                        onChange={(event) => void setLeadRole(lead.id, event.target.value)}
                      >
                        <option value="zone_captain">zone captain</option>
                        <option value="co_zone_captain">co-zone captain</option>
                      </select>
                      {!readOnly ? (
                        <Button size="sm" variant="ghost" onClick={() => void removeLead(lead.id)}>Remove</Button>
                      ) : (
                        <span className="self-center text-xs text-zinc-500">{leadLabel(lead.role)}</span>
                      )}
                    </div>
                  </div>
                ))}
                {(detail?.leads.length ?? 0) === 0 ? (
                  <p className="text-sm text-zinc-400">No zone captains yet. Create desk users with the zone captain role, then assign them here.</p>
                ) : null}
              </div>
            </CardContent>
          </Card>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Assign by sector / subsector</CardTitle>
                <p className="text-sm text-zinc-400">
                  Filter approved volunteers for this event, select them, and add them to this dedicated space.
                </p>
              </CardHeader>
              <CardContent className="grid gap-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Sector">
                    <select
                      className={controlClass}
                      value={sector}
                      disabled={readOnly}
                      onChange={(event) => {
                        setSector(event.target.value);
                        setSubsector('');
                        setSelected(new Set());
                      }}
                    >
                      <option value="">All sectors</option>
                      {SECTORS.map((item) => (
                        <option key={item} value={item}>{item}</option>
                      ))}
                    </select>
                  </Field>
                  <Field label={subsectorLabelForSector(sector)}>
                    <select
                      className={controlClass}
                      value={subsector}
                      disabled={readOnly || !filterSubsectorOptions.length}
                      onChange={(event) => {
                        setSubsector(event.target.value);
                        setSelected(new Set());
                      }}
                    >
                      <option value="">{filterSubsectorOptions.length ? 'All subsectors' : 'No subsectors'}</option>
                      {filterSubsectorOptions.map((item) => (
                        <option key={item} value={item}>{item}</option>
                      ))}
                    </select>
                  </Field>
                </div>
                <input
                  className={controlClass}
                  value={query}
                  disabled={readOnly}
                  placeholder="Search name, ID, phone"
                  onChange={(event) => setQuery(event.target.value)}
                />
                {!readOnly ? (
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" variant="outline" disabled={!visibleCandidates.length} onClick={selectAllVisible}>
                      Select all ({visibleCandidates.length})
                    </Button>
                    <Button size="sm" variant="ghost" disabled={!selected.size} onClick={clearSelection}>
                      Clear
                    </Button>
                    <Button size="sm" disabled={!selected.size} onClick={() => void addSelected()}>
                      Assign to this space ({selected.size})
                    </Button>
                  </div>
                ) : null}
                <div className="grid max-h-[420px] gap-2 overflow-y-auto">
                  {visibleCandidates.map((person) => {
                    const checked = selected.has(person.id);
                    return (
                      <label key={person.id} className="flex cursor-pointer items-start gap-3 rounded-2xl border border-white/10 bg-black/25 px-3 py-3">
                        <input
                          type="checkbox"
                          className="mt-1"
                          disabled={readOnly}
                          checked={checked}
                          onChange={() => {
                            setSelected((current) => {
                              const next = new Set(current);
                              if (next.has(person.id)) next.delete(person.id);
                              else next.add(person.id);
                              return next;
                            });
                          }}
                        />
                        <span>
                          <span className="block text-sm font-medium text-white">{formatVolunteerName(person)}</span>
                          <span className="block text-xs text-zinc-400">{personMeta(person)}</span>
                        </span>
                      </label>
                    );
                  })}
                  {searching ? <p className="text-sm text-zinc-400">Searching…</p> : null}
                  {!searching && visibleCandidates.length === 0 ? (
                    <p className="text-sm text-zinc-400">
                      {sector || subsector || query
                        ? 'No matching approved volunteers left to add for this filter.'
                        : 'Pick a sector / subsector to find volunteers for this space.'}
                    </p>
                  ) : null}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Roster · {detail?.members.length ?? 0}</CardTitle>
                <p className="text-sm text-zinc-400">Volunteers assigned to this operational space for attendance.</p>
              </CardHeader>
              <CardContent className="grid gap-2">
                {detail?.canAssign && <CaptainAssignments
                  key={detail.team.id + detail.members.map(m => m.id).join() + detail.leads.map(l => l.id).join()}
                  team={detail.team.id}
                  members={detail.members.map(m => ({ id: m.id, name: m.person ? formatVolunteerName(m.person) + ' · ' + m.person.registration_id : m.registrationId }))}
                  leads={detail.leads.filter(l => ['zone_captain','co_zone_captain'].includes(l.admin?.role_key || '') &&
                    detail.admins.some(a => a.id === l.adminId)).map(l => ({ id: l.id, name: l.admin?.full_name || l.admin?.email || l.id }))}
                  admins={detail.admins.map(a => ({ id: a.id, name: a.full_name || a.email }))}
                />}
                {(detail?.members ?? []).map((member) => (
                  <div key={member.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/10 bg-black/25 px-3 py-3">
                    <div>
                      <p className="text-sm font-medium text-white">{member.person ? formatVolunteerName(member.person) : 'Volunteer'}</p>
                      <p className="text-xs text-zinc-400">{member.person ? personMeta(member.person) : member.registrationId}</p>
                    </div>
                    {!readOnly ? (
                      <Button size="sm" variant="ghost" onClick={() => void removeMember(member.id)}>Remove</Button>
                    ) : null}
                  </div>
                ))}
                {(detail?.members.length ?? 0) === 0 ? <p className="text-sm text-zinc-400">No members yet. Filter by sector/subsector on the left and assign them.</p> : null}
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader><CardTitle>Ops shifts for this space</CardTitle></CardHeader>
            <CardContent className="grid gap-2">
              {(detail?.shifts ?? []).map((shift) => (
                <Link
                  key={shift.id}
                  href={href(`/admin/attendance?shiftId=${shift.id}`)}
                  className="rounded-2xl border border-white/10 bg-black/25 px-3 py-3 text-sm transition hover:ring-[#e7c15a]/30"
                >
                  <p className="font-medium text-white">{shift.name}</p>
                  <p className="text-zinc-400">
                    {shift.shift_date} · {String(shift.start_time).slice(0, 5)}–{String(shift.end_time).slice(0, 5)} · {shift.kind} · sheet {shift.sheet_status}
                  </p>
                </Link>
              ))}
              {(detail?.shifts.length ?? 0) === 0 ? (
                <p className="text-sm text-zinc-400">No ops shifts yet. Create one under Shifts and attach this space.</p>
              ) : null}
            </CardContent>
          </Card>
        </>
      ) : null}
    </div>
  );
}
