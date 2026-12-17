/** Small field presets. Definitions are built only from these. */
export interface FieldDef {
  field: string;
  type: string;
  meta: Record<string, unknown>;
  schema: Record<string, unknown>;
  relation?: { related_collection: string; on_delete: 'SET NULL' | 'CASCADE' | 'NO ACTION' };
}

export interface CollectionDef {
  collection: string;
  /** false for collections Directus owns (we only add fields). */
  managed: boolean;
  meta?: Record<string, unknown>;
  fields: FieldDef[];
}

export interface FolderDef {
  collection: string;
  meta: Record<string, unknown>;
}

interface Common {
  required?: boolean;
  unique?: boolean;
  note?: string;
}

const base = (o: Common = {}) => ({
  meta: { required: Boolean(o.required), note: o.note ?? null },
  schema: { is_nullable: !o.required, is_unique: Boolean(o.unique) },
});

export function textField(field: string, o: Common & { maxLength?: number } = {}): FieldDef {
  const b = base(o);
  return {
    field,
    type: 'string',
    meta: { ...b.meta, interface: 'input' },
    schema: { ...b.schema, max_length: o.maxLength ?? 255 },
  };
}

export function longTextField(field: string, o: Common = {}): FieldDef {
  const b = base(o);
  return { field, type: 'text', meta: { ...b.meta, interface: 'input-multiline' }, schema: b.schema };
}

export function selectField(
  field: string,
  options: readonly { value: string; label: string }[],
  o: Common & { default?: string } = {},
): FieldDef {
  const b = base(o);
  return {
    field,
    type: 'string',
    meta: {
      ...b.meta,
      interface: 'select-dropdown',
      options: { choices: options.map((c) => ({ text: c.label, value: c.value })) },
    },
    schema: { ...b.schema, default_value: o.default ?? null },
  };
}

export function booleanField(field: string, defaultValue: boolean, o: { note?: string } = {}): FieldDef {
  return {
    field,
    type: 'boolean',
    meta: { required: false, note: o.note ?? null, interface: 'boolean', special: ['cast-boolean'] },
    schema: { is_nullable: false, default_value: defaultValue },
  };
}

export function integerField(field: string, o: Common & { default?: number } = {}): FieldDef {
  const b = base(o);
  return {
    field,
    type: 'integer',
    meta: { ...b.meta, interface: 'input' },
    schema: { ...b.schema, default_value: o.default ?? null },
  };
}

export function m2o(
  field: string,
  related: string,
  o: Common & { onDelete?: 'SET NULL' | 'CASCADE' | 'NO ACTION' } = {},
): FieldDef {
  const b = base(o);
  return {
    field,
    type: 'uuid',
    meta: { ...b.meta, interface: 'select-dropdown-m2o', special: ['m2o'] },
    schema: b.schema,
    relation: { related_collection: related, on_delete: o.onDelete ?? (o.required ? 'CASCADE' : 'SET NULL') },
  };
}

export function fileField(field: string, o: { note?: string } = {}): FieldDef {
  return {
    field,
    type: 'uuid',
    meta: { required: false, note: o.note ?? null, interface: 'file-image', special: ['file'] },
    schema: { is_nullable: true, is_unique: false },
    relation: { related_collection: 'directus_files', on_delete: 'SET NULL' },
  };
}

export function timestampField(field: string, o: { note?: string } = {}): FieldDef {
  return {
    field,
    type: 'timestamp',
    meta: { required: false, note: o.note ?? null, interface: 'datetime', readonly: true },
    schema: { is_nullable: true },
  };
}

export function dateCreatedField(field = 'date_created'): FieldDef {
  return {
    field,
    type: 'timestamp',
    meta: { required: false, note: null, interface: 'datetime', special: ['date-created'], readonly: true, hidden: true },
    schema: { is_nullable: true },
  };
}

export function dateUpdatedField(field = 'date_updated'): FieldDef {
  return {
    field,
    type: 'timestamp',
    meta: { required: false, note: null, interface: 'datetime', special: ['date-updated'], readonly: true, hidden: true },
    schema: { is_nullable: true },
  };
}

export function collection(name: string, meta: { icon: string; note: string }, fields: FieldDef[]): CollectionDef {
  return { collection: name, managed: true, meta: { ...meta, group: null }, fields };
}
