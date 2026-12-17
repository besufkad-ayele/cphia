import type { Action, View } from '@/app/lib/alerts/model';

type Step = { action?: Action; label: string; hint: string };

// The server supplies the available actions. Never infer authority from a role or status.
export function nextStep(
  item: Pick<View, 'status' | 'allowed' | 'confirmedAt' | 'owner' | 'count' | 'assigned'>,
): Step {
  const can = (action: Action) => item.allowed.includes(action);
  if (item.status === 'Closed' || item.status === 'Cancelled')
    return { label: 'View history', hint: 'No further action is required.' };
  if (item.status === 'Resolved') {
    if (can('Issue resolved'))
      return { action: 'Issue resolved', label: 'Confirm resolution', hint: 'Has the issue been resolved?' };
    if (can('Close'))
      return {
        action: 'Close',
        label: 'Close alert',
        hint: 'The reporter confirmed the resolution. Review the notes before closing.',
      };
    if (can('Close with override'))
      return {
        action: 'Close with override',
        label: 'Review overdue closure',
        hint: 'Try to reach the reporter first. Closing without confirmation requires a reason.',
      };
    return item.confirmedAt
      ? {
          label: 'Awaiting closure',
          hint: 'The reporter confirmed the resolution. Authorized staff can now close the alert.',
        }
      : {
          label: 'Awaiting confirmation',
          hint: 'The reporter needs to confirm whether the issue is resolved.',
        };
  }
  if (can('Acknowledge'))
    return {
      action: 'Acknowledge',
      label: 'Acknowledge',
      hint: 'Let the reporter know you’ve seen the alert.',
    };
  if (can('Respond'))
    return {
      action: 'Respond',
      label: 'Respond',
      hint: 'Take responsibility for this alert and let the reporter know help is on the way.',
    };
  if (can('Allocate') && item.count && item.assigned < item.count)
    return {
      action: 'Allocate',
      label: 'Record allocation',
      hint: 'Record confirmed staffing. This does not change the roster.',
    };
  if (can('On scene'))
    return {
      action: 'On scene',
      label: 'Mark on scene',
      hint: 'Confirm when you arrive at the reported location.',
    };
  if (can('Resolve') && (item.status === 'On scene' || !item.owner))
    return {
      action: 'Resolve',
      label: 'Resolve',
      hint: 'Once the issue is addressed, describe what was done for the reporter to review.',
    };
  const label = {
    Submitted: 'Awaiting response',
    Acknowledged: 'Acknowledged',
    Responding: 'Responding',
    'On scene': 'On scene',
  }[item.status];
  if (item.owner && can('Internal note'))
    return {
      label: 'Follow up',
      hint:
        item.owner.name +
        ' is assigned. Check their progress and record any updates in the incident history.',
    };
  return {
    label,
    hint:
      item.status === 'Submitted'
        ? 'Your report was submitted. You can send an update while you wait.'
        : item.status === 'Acknowledged'
          ? 'Your report has been seen. You can share any changes here.'
          : 'A responder is handling this alert. Send an update if the situation changes.',
  };
}
