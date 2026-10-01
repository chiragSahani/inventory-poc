import { toIssueRequestDto } from "../mappers/issue-request.mapper.js";
import {
  findRequestById,
  listRequests,
} from "../repositories/issue-request.repository.js";
import type { Role } from "../types/auth.types.js";
import type {
  IssueRequestDto,
  RequestScope,
  RequestStatus,
} from "../types/issue-request.types.js";
import { AppError } from "../util/app-error.js";

function scopeFor(role: Role, userId: string): RequestScope {
  return { requestedBy: role === "mechanic" ? userId : null };
}

export async function getIssueRequest(
  id: string,
  role: Role,
  userId: string,
): Promise<IssueRequestDto> {
  const doc = await findRequestById(id, scopeFor(role, userId));
  if (!doc) throw new AppError("NOT_FOUND", 404, `Request ${id} not found.`);
  return toIssueRequestDto(doc);
}

export async function listIssueRequests(
  role: Role,
  userId: string,
  status: RequestStatus | undefined,
  page: number,
  limit: number,
): Promise<{ items: IssueRequestDto[]; total: number }> {
  const { docs, total } = await listRequests(
    scopeFor(role, userId),
    status,
    page,
    limit,
  );
  return { items: docs.map(toIssueRequestDto), total };
}
