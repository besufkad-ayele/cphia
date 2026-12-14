'use client';

import { useEffect, type ComponentType } from 'react';
import dynamic from 'next/dynamic';
import { CurrentLanding } from './_landing/current';
import { apply, useLab, type VariantKey } from './_landing/lab/lab';

/* Experiment variants load only when the landing lab picks one, so the live
   page ships none of them. */
const variants: Record<Exclude<VariantKey, 'current'>, ComponentType> = {
  '01-origins': dynamic(() => import('./_landing/variants/01-origins')),
  '02-soft': dynamic(() => import('./_landing/variants/02-soft')),
  '03-editorial': dynamic(() => import('./_landing/variants/03-editorial')),
  '04-bold': dynamic(() => import('./_landing/variants/04-bold')),
  '05-blend': dynamic(() => import('./_landing/variants/05-blend')),
};

const LandingLab = dynamic(() => import('./_landing/lab/LandingLab').then((m) => m.LandingLab));

export default function PublicHomePage() {
  const lab = useLab();

  useEffect(() => {
    apply(lab);
  }, [lab]);

  const Variant = lab && lab.variant !== 'current' ? variants[lab.variant] : null;

  return (
    <>
      {Variant ? <Variant /> : <CurrentLanding />}
      {lab ? <LandingLab state={lab} /> : null}
    </>
  );
}
