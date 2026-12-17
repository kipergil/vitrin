/**
 * Directus flows, as code. Vitrin currently needs none — every side effect
 * runs in the Express layer, where authorization lives. Add a flow here (never
 * in the panel) and `flows:apply` will create or update it by name.
 */
export interface OperationDef {
  key: string;
  name: string;
  type: string;
  options: Record<string, unknown>;
  position_x: number;
  position_y: number;
}

export interface FlowDef {
  /** Prefix with "Vitrin: " — the instance is shared. */
  name: string;
  icon: string;
  status: 'active' | 'inactive';
  trigger: 'event' | 'schedule' | 'webhook' | 'manual' | 'operation';
  accountability: 'all' | 'activity' | null;
  options: Record<string, unknown>;
  /** Run in order; each one is the previous one's `resolve`. */
  operations: OperationDef[];
}

export const FLOWS: FlowDef[] = [];
