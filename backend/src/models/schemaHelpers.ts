import mongoose, { SchemaOptions } from 'mongoose';

function convertDecimal128(obj: unknown): unknown {
  if (obj === null || obj === undefined) return obj;
  if (obj instanceof mongoose.Types.Decimal128) {
    return Number(obj.toString());
  }
  if (obj instanceof Date || obj instanceof mongoose.Types.ObjectId) {
    return obj;
  }
  if (Array.isArray(obj)) {
    return obj.map(convertDecimal128);
  }
  if (typeof obj === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
      out[k] = convertDecimal128(v);
    }
    return out;
  }
  return obj;
}

export const defaultSchemaOptions: SchemaOptions = {
  timestamps: true,
  toJSON: {
    virtuals: true,
    transform: (_doc, ret: Record<string, unknown>) => {
      const converted = convertDecimal128(ret) as Record<string, unknown>;
      delete converted.__v;
      return converted;
    },
  },
  toObject: {
    virtuals: true,
    transform: (_doc, ret: Record<string, unknown>) => {
      const converted = convertDecimal128(ret) as Record<string, unknown>;
      delete converted.__v;
      return converted;
    },
  },
};
