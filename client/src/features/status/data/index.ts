import { mockStatusRepository } from './mockStatusRepository';
import type { StatusRepository } from './statusRepository';

// TODO(integration): swap for the Supabase/API implementation when shared/contracts.md lands.
export const statusRepository: StatusRepository = mockStatusRepository;

export type { StatusRepository, EventDraft } from './statusRepository';
