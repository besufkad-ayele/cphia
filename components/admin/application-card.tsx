import type { ApplicationInput } from '@cphia/shared/schemas';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

const AVAILABILITY = { all: 'All days', some: 'Some days', none: 'Not available' } as const;

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid gap-0.5 sm:grid-cols-[12rem_minmax(0,1fr)] sm:gap-3">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="m-0 whitespace-pre-wrap text-sm">{value}</dd>
    </div>
  );
}

/** The availability, roles and background a volunteer gave when applying, for interviews and grouping. */
export function ApplicationCard({ application }: { application?: Partial<ApplicationInput> | null }) {
  const a = application ?? {};
  const answered = Boolean(a.trainingAvailability || a.rolePreferences?.length);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Application</CardTitle>
        <CardDescription>
          {answered
            ? 'What they told us when applying: availability, preferred roles and background.'
            : 'Not collected. This volunteer registered before these questions were added.'}
        </CardDescription>
      </CardHeader>
      {answered ? (
        <CardContent>
          <dl className="m-0 grid gap-2.5">
            <Row label="Training days" value={a.trainingAvailability ? AVAILABILITY[a.trainingAvailability] : 'Not given'} />
            <Row label="Event days" value={a.eventAvailability ? AVAILABILITY[a.eventAvailability] : 'Not given'} />
            <Row
              label="Preferred roles"
              value={(a.rolePreferences ?? []).map((role, i) => `${i + 1}. ${role === 'Other' ? `Other: ${a.roleOther}` : role}`).join('\n')}
            />
            <Row
              label="Volunteered before"
              value={a.volunteeredBefore == null ? 'Not given' : a.volunteeredBefore ? `Yes${a.experience ? `: ${a.experience}` : ''}` : 'No'}
            />
            <Row label="Skills" value={a.skills?.length ? a.skills.join(', ') : 'None ticked'} />
            <Row label="Uniform size" value={a.uniformSize || 'Not given'} />
            <Row label="Support needs" value={a.accessibilityNeeds || 'None given'} />
            <Row label="Motivation" value={a.motivation || 'Not given'} />
            <Row label="Photos and video" value={a.mediaConsent ? 'Agreed to appear' : 'Did not agree'} />
          </dl>
        </CardContent>
      ) : null}
    </Card>
  );
}
