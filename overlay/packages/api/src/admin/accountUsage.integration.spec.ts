import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { readAccountUsage } from '@librechat/data-schemas';
import type { AccountUsageReport } from 'librechat-data-provider';
import type { Response } from 'express';
import type { ServerRequest } from '~/types/http';
import { createAccountUsageHandler } from './accountUsage';

let mongo: MongoMemoryServer;
beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
}, 60000);
afterAll(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
});

it('prices each UTC month, splits same-named accounts, and excludes credits and other tenants', async () => {
  const db = mongoose.connection.db!;
  const [{ insertedId: a }, { insertedId: b }] = await Promise.all([
    db.collection('users').insertOne({ username: 'one' }),
    db.collection('users').insertOne({ username: 'one' }),
  ]);
  const row = {
    user: a,
    tokenType: 'prompt',
    model: 'gemini-4-carbon',
    rawAmount: -1000,
    readTokens: -200,
    createdAt: new Date('2026-11-30T23:59:59Z'),
  };
  await db
    .collection('transactions')
    .insertMany([
      row,
      { ...row, tokenType: 'completion', rawAmount: -50 },
      { ...row, tokenType: 'credits', rawAmount: 12000 },
      { ...row, tenantId: 'other-tenant' },
      { ...row, createdAt: new Date('2026-12-01T00:00:00Z') },
      { ...row, user: b, model: 'unknown' },
    ]);
  await db.collection('insait_media_usage').insertMany([
    {
      user: a,
      model: 'image',
      kind: 'image',
      status: 'generated',
      input: 5,
      output: 100,
      estimatedUsd: 0.03,
      createdAt: row.createdAt,
    },
    { user: b, model: 'video', kind: 'video', status: 'generated', createdAt: row.createdAt },
    { user: b, model: 'video', kind: 'video', status: 'unconfirmed', createdAt: row.createdAt },
  ]);
  const handler = createAccountUsageHandler((scope) =>
    readAccountUsage(mongoose.connection, scope),
  );
  async function report(month: string): Promise<AccountUsageReport> {
    const json = jest.fn();
    await handler(
      { query: { month } } as unknown as ServerRequest,
      { json, setHeader: jest.fn() } as unknown as Response,
    );
    return json.mock.calls[0][0];
  }
  const nov = await report('2026-11');
  expect(nov.accounts).toHaveLength(2);
  expect(nov.accounts[0]).toMatchObject({
    id: a.toString(),
    input: 1005,
    output: 150,
    images: 1,
    videos: 0,
    unpriced: 0,
    priced: 3,
  });
  expect(nov.accounts[0].estimatedUsd).toBeCloseTo(0.03 + (800 * 2 + 200 * 0.1 + 50 * 10) / 1e6, 9);
  expect(nov.accounts[1]).toMatchObject({
    id: b.toString(),
    input: 1000,
    videos: 1,
    priced: 0,
    unpriced: 3,
  });
  const dec = await report('2026-12');
  expect(dec.accounts[0].estimatedUsd).toBeCloseTo((800 * 4 + 200 * 0.2) / 1e6, 9);
  expect(dec.accounts[1].models).toHaveLength(0);
});
