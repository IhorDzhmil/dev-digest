import type { FindingActionKind } from '@devdigest/shared';
import { AppError, NotFoundError } from '../../platform/errors.js';
import type { ReviewDtoFinding, ReviewRepository } from './ports.js';

/**
 * Finding actions available in the starter: accept / dismiss. These decisions
 * are the dataset later milestones build on (eval cases from accept/dismiss, the
 * `learn → memory` action, etc.).
 */
export async function actOnFinding(
  repo: ReviewRepository,
  workspaceId: string,
  findingId: string,
  action: FindingActionKind,
): Promise<{ finding: ReviewDtoFinding }> {
  if (action !== 'accept' && action !== 'dismiss') {
    throw new AppError('invalid_action', `Action '${action}' is not available in the starter`, 400);
  }
  const finding = await repo.decideFinding(workspaceId, findingId, action, new Date());
  if (!finding) throw new NotFoundError('Finding not found');
  return { finding };
}
