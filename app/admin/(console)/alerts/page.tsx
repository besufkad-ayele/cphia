import { AlertCenter } from '@/components/alerts/center';
import { DrillDesk } from '@/components/drills/drills';
export default function AlertsPage() {
  const practice = process.env.NODE_ENV === 'development' && process.env.TRACKING_MODE === 'sample';
  return (
    <>
      {!practice && <DrillDesk />}
      <AlertCenter desk={true} practice={practice} />
    </>
  );
}
