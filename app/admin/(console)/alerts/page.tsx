import { AlertCenter } from '@/components/alerts/center';
export default function AlertsPage() {
  return (
    <AlertCenter
      desk={true}
      practice={process.env.NODE_ENV === 'development' && process.env.TRACKING_MODE === 'sample'}
    />
  );
}
