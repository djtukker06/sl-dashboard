import { STATUS_LABEL, type Weergavestatus } from '@/lib/ondertekenen/model';

export function DocStatus({ status }: { status: Weergavestatus }) {
  return (
    <span className={`dc-status dc-status-${status}`}>
      <span className="dc-status-stip" aria-hidden="true" />
      {STATUS_LABEL[status]}
    </span>
  );
}
