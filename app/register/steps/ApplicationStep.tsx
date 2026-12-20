"use client";

import type { UseFormReturn } from 'react-hook-form';
import { AVAILABILITY_OPTIONS, UNIFORM_SIZES, VOLUNTEER_ROLES, VOLUNTEER_SKILLS } from '@cphia/shared/constants';
import { Checkbox } from '@/components/ui/checkbox';
import { fieldClass, Field, RadioCard, ToggleChip } from '../components/ui';
import { getRegisterTranslations } from '../i18n';
import type { ApplicationValues, RegisterFormValues } from '../types';

export const AVAILABILITY_LABEL = { all: 'application.availabilityAll', some: 'application.availabilitySome', none: 'application.availabilityNone' } as const;

export function ApplicationStep({ form }: { form: UseFormReturn<RegisterFormValues> }) {
  const values = form.watch();
  const t = getRegisterTranslations(values.uiLanguage);
  const answers = values.application;
  const errors = form.formState.errors.application;

  const set = <K extends keyof ApplicationValues>(key: K, value: ApplicationValues[K]) => {
    form.setValue(`application.${key}` as `application.${K}`, value as never, { shouldDirty: true });
    form.clearErrors(`application.${key}` as `application.${K}`);
  };

  // tapping adds a role at the next rank; tapping it again takes it out and closes the gap
  const toggleRole = (role: ApplicationValues['rolePreferences'][number]) => {
    const picked = answers.rolePreferences;
    if (picked.includes(role)) set('rolePreferences', picked.filter((item) => item !== role));
    else if (picked.length < 3) set('rolePreferences', [...picked, role]);
  };

  const availability = (key: 'trainingAvailability' | 'eventAvailability') => (
    <Field id={key} label={t(`application.${key}`)} error={errors?.[key]?.message}>
      <div className="grid gap-2 sm:grid-cols-3">
        {AVAILABILITY_OPTIONS.map((option) => (
          <RadioCard key={option} checked={answers[key] === option} label={t(AVAILABILITY_LABEL[option])} onClick={() => set(key, option)} />
        ))}
      </div>
    </Field>
  );

  return (
    <div className="grid gap-5">
      <div className="grid gap-1">
        <h2 className="m-0 text-xl font-semibold">{t('stepApplication')}</h2>
        <p className="m-0 text-sm text-muted-foreground">{t('application.intro')}</p>
      </div>

      {availability('trainingAvailability')}
      {availability('eventAvailability')}

      <Field id="rolePreferences" label={t('application.roles')} hint={t('application.rolesHint')} error={errors?.rolePreferences?.message}>
        <div className="grid gap-2 sm:grid-cols-2">
          {VOLUNTEER_ROLES.map((role) => {
            const rank = answers.rolePreferences.indexOf(role) + 1;
            const full = !rank && answers.rolePreferences.length >= 3;
            return (
              <button
                key={role}
                type="button"
                aria-pressed={rank > 0}
                disabled={full}
                onClick={() => toggleRole(role)}
                className={`flex min-h-12 items-center gap-3 rounded-lg border px-4 py-3 text-left text-sm font-medium disabled:opacity-45 ${rank ? 'border-primary bg-secondary text-secondary-foreground' : 'border-input bg-background hover:bg-muted'}`}
              >
                <span className={`grid size-6 shrink-0 place-items-center rounded-full border text-xs font-semibold ${rank ? 'border-primary bg-primary text-primary-foreground' : 'border-input text-muted-foreground'}`}>
                  {rank || ''}
                </span>
                {role}
              </button>
            );
          })}
        </div>
      </Field>

      {answers.rolePreferences.includes('Other') ? (
        <Field id="roleOther" label={t('application.roleOther')} error={errors?.roleOther?.message}>
          <input id="roleOther" className={fieldClass} maxLength={80} value={answers.roleOther} onChange={(e) => set('roleOther', e.target.value)} />
        </Field>
      ) : null}

      <Field id="volunteeredBefore" label={t('application.volunteeredBefore')}>
        <div className="grid gap-2 sm:grid-cols-2">
          <RadioCard checked={answers.volunteeredBefore === true} label={t('application.yes')} onClick={() => set('volunteeredBefore', true)} />
          <RadioCard checked={answers.volunteeredBefore === false} label={t('application.no')} onClick={() => set('volunteeredBefore', false)} />
        </div>
      </Field>

      {answers.volunteeredBefore ? (
        <Field id="experience" label={t('application.experience')}>
          <textarea id="experience" className={`${fieldClass} min-h-20 py-2`} maxLength={300} value={answers.experience} onChange={(e) => set('experience', e.target.value)} />
        </Field>
      ) : null}

      <Field id="skills" label={t('application.skills')}>
        <div className="flex flex-wrap gap-2">
          {VOLUNTEER_SKILLS.map((skill) => {
            const on = answers.skills.includes(skill);
            return (
              <ToggleChip
                key={skill}
                selected={on}
                label={skill}
                onClick={() => set('skills', on ? answers.skills.filter((item) => item !== skill) : [...answers.skills, skill])}
              />
            );
          })}
        </div>
      </Field>

      <Field id="uniformSize" label={t('application.uniformSize')} error={errors?.uniformSize?.message}>
        <select id="uniformSize" className={`${fieldClass} sm:max-w-40`} value={answers.uniformSize} onChange={(e) => set('uniformSize', e.target.value as ApplicationValues['uniformSize'])}>
          <option value="">Select</option>
          {UNIFORM_SIZES.map((size) => <option key={size} value={size}>{size}</option>)}
        </select>
      </Field>

      <Field id="accessibilityNeeds" label={t('application.accessibilityNeeds')} hint={t('application.accessibilityHint')}>
        <textarea id="accessibilityNeeds" className={`${fieldClass} min-h-20 py-2`} maxLength={300} value={answers.accessibilityNeeds} onChange={(e) => set('accessibilityNeeds', e.target.value)} />
      </Field>

      <Field id="motivation" label={t('application.motivation')}>
        <textarea id="motivation" className={`${fieldClass} min-h-24 py-2`} maxLength={500} value={answers.motivation} onChange={(e) => set('motivation', e.target.value)} />
      </Field>

      <div className="grid gap-2">
        <label className="flex min-h-12 items-start gap-3 rounded-xl border p-3">
          <Checkbox checked={answers.dataConsent} onCheckedChange={(checked) => set('dataConsent', Boolean(checked))} />
          <span className="text-sm font-medium">{t('application.dataConsent')}</span>
        </label>
        {errors?.dataConsent?.message ? <span className="text-sm font-medium text-destructive">{errors.dataConsent.message}</span> : null}
        <label className="flex min-h-12 items-start gap-3 rounded-xl border p-3">
          <Checkbox checked={answers.mediaConsent} onCheckedChange={(checked) => set('mediaConsent', Boolean(checked))} />
          <span className="text-sm">{t('application.mediaConsent')}</span>
        </label>
      </div>
    </div>
  );
}
