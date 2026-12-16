import { localApi } from "./local-api";
import type { Entity, Row, Snapshot, Settings } from '../../shared/domain';
import type { SyncStatus } from './offline-client';
export class ApiError extends Error { constructor(message: string, public code: string) { super(message); } }
export async function api<T>(path: string, method = 'GET', data?: unknown, token?: string, signal?: AbortSignal): Promise<T> {
  void method; void token; void signal;
  return localApi(path, data) as Promise<T>;
}
export type DataActions = {
  state: Snapshot;
  refresh: () => Promise<void>;
  save: (entity: Entity, data: Record<string, unknown>, previous?: Row, id?: string, generation?: string) => Promise<Row>;
  remove: (entity: Entity, row: Row, confirmed?: boolean) => Promise<void>;
  saveSettings: (data: Settings) => Promise<void>;
  download: () => Promise<void>;
  sync?: SyncStatus;
  syncNow?: () => Promise<void>;
  adoptComputer?: () => Promise<void>;
  rescueDates?: () => Promise<string[]>;
  downloadRescue?: (index: number) => Promise<void>;
};
