import { useState } from 'react';
import { UsersRound } from 'lucide-react';
import { controlClass } from '@/components/admin/console';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import {
  emptyAudience,
  hasAudience,
  recipients,
  type Audience,
  type Workspace,
} from '@/app/lib/courses/model';

type Option = { id: string; label: string };
function Choices({
  title,
  options,
  selected,
  change,
}: {
  title: string;
  options: Option[];
  selected: string[];
  change: (ids: string[]) => void;
}) {
  const [expanded, expand] = useState(!!selected.length);
  const [query, search] = useState('');
  const [limit, more] = useState(40);
  const chosen = new Set(selected);
  const rows = options.filter((o) => o.label.toLowerCase().includes(query.trim().toLowerCase()));
  const available = new Set(options.map((o) => o.id));
  const missing = selected.filter((id) => !available.has(id));
  return (
    <div>
      <label className="check">
        <input
          type="checkbox"
          checked={expanded}
          onChange={(e) => {
            expand(e.target.checked);
            if (!e.target.checked) {
              change([]);
              search('');
            }
          }}
        />
        {title} {selected.length > 0 && '(' + selected.length + ')'}
      </label>
      {expanded && (
        <div className="rounded-xl border border-white/10 bg-black/20 p-3">
          <input
            type="search"
            className={controlClass}
            placeholder={'Search ' + title.toLowerCase().replace('specific ', '')}
            aria-label={'Search ' + title.toLowerCase()}
            value={query}
            onChange={(e) => {
              search(e.target.value);
              more(40);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.preventDefault();
            }}
          />
          <div className="max-h-56 overflow-y-auto">
            {missing.length > 0 && (
              <button type="button" onClick={() => change(selected.filter((id) => available.has(id)))}>
                Remove {missing.length} unavailable
              </button>
            )}
            {rows.slice(0, limit).map((o) => (
              <label key={o.id} className="check">
                <input
                  type="checkbox"
                  checked={chosen.has(o.id)}
                  onChange={(e) =>
                    change(e.target.checked ? [...selected, o.id] : selected.filter((id) => id !== o.id))
                  }
                />
                {o.label}
              </label>
            ))}
            {!rows.length && <p className="py-2">No matches in this event.</p>}
            {rows.length > limit && (
              <button type="button" onClick={() => more(limit + 40)}>
                Show more
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
export function AudiencePicker({
  data,
  event,
  value = emptyAudience,
  change,
}: {
  data: Workspace;
  event: string;
  value?: Audience;
  change: (v: Audience) => void;
}) {
  const people = data.people.filter((p) => p.cohort_id === event);
  const matches = recipients(value, event, people);
  const count = matches.length;
  const roles = ['Volunteer', 'Zone captain', 'Supervisor'] as const;
  function patch(update: Partial<Audience>) {
    const next = { ...value, ...update };
    if (!hasAudience(next)) next.automatic = false;
    change(next);
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle className="row">
          <span>
            <UsersRound /> Target Audience
          </span>
          <span className="text-sm text-[#e7c15a]" aria-live="polite">
            {count} of {people.length} selected
          </span>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <p>
          Publishing assigns this course to anyone matching at least one selection. Leave all boxes clear to
          assign manually.
        </p>
        <div className="mt-2 grid gap-x-3 sm:grid-cols-2 xl:grid-cols-4">
          <label className="check">
            <input
              type="checkbox"
              checked={value.everyone}
              onChange={(e) =>
                change({
                  ...emptyAudience,
                  everyone: e.target.checked,
                  automatic: e.target.checked && value.automatic,
                })
              }
            />
            Everyone
          </label>
          {roles.map((role) => (
            <label className="check" key={role}>
              <input
                type="checkbox"
                disabled={value.everyone}
                checked={value.everyone || value.roles.includes(role)}
                onChange={(e) =>
                  patch({
                    roles: e.target.checked ? [...value.roles, role] : value.roles.filter((x) => x !== role),
                  })
                }
              />
              {role === 'Zone captain' ? 'Zone Captains' : role + 's'}
            </label>
          ))}
        </div>
        <fieldset
          key={String(value.everyone)}
          disabled={value.everyone}
          className="grid gap-x-4 border-t border-white/10 py-2 disabled:opacity-50 lg:grid-cols-3"
        >
          <Choices
            title="Specific sectors"
            options={[...new Set(people.map((p) => p.sector).filter(Boolean))]
              .sort()
              .map((id) => ({ id, label: id }))}
            selected={value.sectors}
            change={(sectors) => patch({ sectors })}
          />
          <Choices
            title="Specific teams"
            options={data.teams
              .filter((t) => t.cohort_id === event)
              .map((t) => ({ id: t.id, label: t.name }))}
            selected={value.teams}
            change={(teams) => patch({ teams })}
          />
          <Choices
            title="Specific individuals"
            options={people.map((p) => ({
              id: p.learner,
              label: [p.name, p.code, p.role].filter(Boolean).join(' · '),
            }))}
            selected={value.individuals}
            change={(individuals) => patch({ individuals })}
          />
        </fieldset>
        {count > 0 && (
          <details>
            <summary>Preview recipients ({count})</summary>
            <ul className="max-h-44 overflow-auto text-sm text-zinc-300">
              {matches.map((p) => (
                <li key={p.learner} className="py-1">
                  {[p.name, p.code, p.role].filter(Boolean).join(' · ')}
                </li>
              ))}
            </ul>
          </details>
        )}
        <label className="check mt-2 border-t border-white/10 pt-2">
          <input
            type="checkbox"
            disabled={!hasAudience(value)}
            checked={value.automatic}
            onChange={(e) => patch({ automatic: e.target.checked })}
          />
          Automatically assign to new matches in this event
        </label>
      </CardContent>
    </Card>
  );
}
