import type { Connection } from 'mongoose';

type Scope = { start: Date; end: Date; tenantId?: string };
type TextBucket = {
  _id: { user: string; model: string; day: string };
  input: number;
  output: number;
  cached: number;
  records: number;
};
type MediaBucket = {
  _id: { user: string; model: string };
  input: number;
  output: number;
  images: number;
  videos: number;
  estimatedUsd: number;
  priced: number;
  unpriced: number;
};

export async function readAccountUsage(
  connection: Connection,
  { start, end, tenantId }: Scope,
): Promise<{
  users: Array<{
    id: string;
    username: string;
    name: string;
    isAdmin: boolean;
    registrationPending?: boolean;
  }>;
  text: TextBucket[];
  media: MediaBucket[];
}> {
  const db = connection.db;
  if (!db) throw new Error('Database unavailable');
  const tenant = tenantId ? { tenantId } : { tenantId: null };
  const match = { ...tenant, createdAt: { $gte: start, $lt: end } };
  const amount = { $abs: '$rawAmount' };
  const prompt = { $eq: ['$tokenType', 'prompt'] };
  const succeeded = { $eq: ['$status', 'generated'] };
  const hasPrice = { $isNumber: '$estimatedUsd' };
  const [users, text, media] = await Promise.all([
    db
      .collection<{
        username?: string;
        name?: string;
        role?: string;
        registrationPending?: boolean;
        tenantId?: string | null;
      }>('users')
      .find(tenant, { projection: { username: 1, name: 1, role: 1, registrationPending: 1 } })
      .toArray(),
    db
      .collection('transactions')
      .aggregate<TextBucket>([
        {
          $match: {
            ...match,
            tokenType: { $in: ['prompt', 'completion'] },
            rawAmount: { $type: 'number' },
          },
        },
        {
          $group: {
            _id: {
              user: { $toString: '$user' },
              model: '$model',
              day: { $dateToString: { date: '$createdAt', format: '%Y-%m-%d' } },
            },
            input: { $sum: { $cond: [prompt, amount, 0] } },
            cached: { $sum: { $cond: [prompt, { $abs: { $ifNull: ['$readTokens', 0] } }, 0] } },
            output: { $sum: { $cond: [prompt, 0, amount] } },
            records: { $sum: 1 },
          },
        },
      ])
      .toArray(),
    db
      .collection('insait_media_usage')
      .aggregate<MediaBucket>([
        { $match: match },
        {
          $group: {
            _id: { user: { $toString: '$user' }, model: '$model' },
            input: { $sum: '$input' },
            output: { $sum: '$output' },
            images: { $sum: { $cond: [{ $and: [succeeded, { $eq: ['$kind', 'image'] }] }, 1, 0] } },
            videos: { $sum: { $cond: [{ $and: [succeeded, { $eq: ['$kind', 'video'] }] }, 1, 0] } },
            estimatedUsd: { $sum: '$estimatedUsd' },
            priced: { $sum: { $cond: [hasPrice, 1, 0] } },
            unpriced: { $sum: { $cond: [hasPrice, 0, 1] } },
          },
        },
      ])
      .toArray(),
  ]);
  return {
    users: users.map((u) => ({
      id: u._id.toString(),
      username: u.username ?? '',
      name: u.name ?? '',
      isAdmin: u.role === 'ADMIN',
      ...(u.registrationPending && { registrationPending: true }),
    })),
    text,
    media,
  };
}
