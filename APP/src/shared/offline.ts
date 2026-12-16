import { z } from 'zod';
import { entities, idSchema, fields, type Entity, type Row, type Settings } from './domain';

export const mutationSchema = z.object({
  operationId: z.uuid(), generation: z.string().min(1), entity: z.enum([...entities, 'settings']),
  action: z.enum(['save', 'remove']), id: idSchema,
  data: z.record(z.string(), z.unknown()).optional(), base: z.record(z.string(), z.unknown()).optional(),
  children: z.array(z.object({ id: idSchema, revision: z.number().int().positive() }).strict()).optional()
}).strict();
export type Mutation = z.infer<typeof mutationSchema>;
export function sameFields(entity: Entity, left: Record<string, unknown>, right: Record<string, unknown>) {
  return fields[entity].every(key => left[key] === right[key]);
}
export function sameSettings(left: Settings, right: Settings) { return left.display_name === right.display_name && left.theme === right.theme; }
export function rowData(entity: Entity, row: Row) { return Object.fromEntries(fields[entity].map(key => [key, row[key]])); }
