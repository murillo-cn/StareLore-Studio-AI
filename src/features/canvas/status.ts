import type { ReviewStatus } from '../../../shared/project';
import type { IconName } from '../../components/Icon';
export const statusLabels: Record<ReviewStatus, string> = { none: 'Sem status', review: 'Precisa de revisão', progress: 'Em andamento', approved: 'Aprovado', rejected: 'Rejeitado' };
export const statusIcons: Record<ReviewStatus, IconName> = { none: 'status-none', review: 'status-review', progress: 'clock', approved: 'status-approved', rejected: 'status-rejected' };
