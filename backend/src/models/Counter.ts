import mongoose, { ClientSession, Document, Schema } from 'mongoose';

interface ICounter extends Document<mongoose.Types.ObjectId> {
  key: string;
  seq: number;
}

const counterSchema = new Schema<ICounter>({
  key: { type: String, required: true, unique: true },
  seq: { type: Number, default: 0 },
});

export const Counter = mongoose.model<ICounter>('Counter', counterSchema);

export async function getNextSequence(
  key: string,
  prefix: string,
  padLength = 4,
  session: ClientSession | null = null
): Promise<string> {
  const doc = await Counter.findOneAndUpdate(
    { key },
    { $inc: { seq: 1 } },
    { new: true, upsert: true, session: session || undefined }
  );
  return `${prefix}-${String(doc.seq).padStart(padLength, '0')}`;
}
