import type { Status } from '@/lib/db';

export const STATUS_LABEL: Record<Status, string> = {
  draft: 'чернетка',
  review: 'на погодженні',
  approved: 'погоджено',
  scheduled: 'заплановано',
  published: 'опубліковано',
};

export default function StatusBadge({ status }: { status: Status }) {
  return <span className={`status ${status}`}>{STATUS_LABEL[status]}</span>;
}
