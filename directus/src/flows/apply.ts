import type { DirectusApi } from '../lib/api';
import type { ApplyReport } from '../schema/apply';
import type { FlowDef } from './definitions';

/** Creates or updates flows by name. Operations are matched by key within their flow. Nothing is deleted. */
export async function applyFlows(api: DirectusApi, flows: FlowDef[]): Promise<ApplyReport> {
  const report: ApplyReport = { changes: [], warnings: [] };
  for (const def of flows) {
    const { operations, ...flowBody } = def;
    let flow = (await api.get<any[]>('/flows', { filter: { name: { _eq: def.name } }, limit: 1, fields: ['*'] }))[0];
    if (!flow) {
      flow = await api.post('/flows', flowBody);
      report.changes.push(`create flow "${def.name}"`);
    } else {
      const patch: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(flowBody)) if (JSON.stringify(flow[k]) !== JSON.stringify(v)) patch[k] = v;
      if (Object.keys(patch).length) {
        await api.patch(`/flows/${flow.id}`, patch);
        report.changes.push(`update flow "${def.name}"`);
      }
    }
    const existing = await api.get<any[]>('/operations', { filter: { flow: { _eq: flow.id } }, limit: -1, fields: ['*'] });
    const byKey = new Map(existing.map((o) => [o.key, o]));
    // Last to first, so each operation can point at the one it resolves to.
    let nextId: string | null = null;
    for (const op of [...operations].reverse()) {
      const body: Record<string, unknown> = { ...op, flow: flow.id, resolve: nextId };
      const current = byKey.get(op.key);
      if (!current) {
        nextId = (await api.post<any>('/operations', body)).id;
        report.changes.push(`create operation ${def.name}/${op.key}`);
      } else {
        const patch: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(body)) if (JSON.stringify(current[k]) !== JSON.stringify(v)) patch[k] = v;
        if (Object.keys(patch).length) {
          await api.patch(`/operations/${current.id}`, patch);
          report.changes.push(`update operation ${def.name}/${op.key}`);
        }
        nextId = current.id;
      }
    }
    if ((flow.operation ?? null) !== nextId) {
      await api.patch(`/flows/${flow.id}`, { operation: nextId });
      report.changes.push(`wire flow "${def.name}" entry operation`);
    }
  }
  return report;
}
