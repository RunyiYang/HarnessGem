import { logger } from '@librechat/data-schemas';
import type { readAccountUsage } from '@librechat/data-schemas';
import type { AccountUsageReport, AccountUsageTotals } from 'librechat-data-provider';
import type { Response } from 'express';
import type { ServerRequest } from '~/types/http';

type ReadUsage = (
  scope: Parameters<typeof readAccountUsage>[1],
) => ReturnType<typeof readAccountUsage>;
const empty = (): AccountUsageTotals => ({
  input: 0,
  output: 0,
  images: 0,
  videos: 0,
  estimatedUsd: 0,
  priced: 0,
  unpriced: 0,
});

function add(to: AccountUsageTotals, delta: AccountUsageTotals) {
  for (const key of Object.keys(empty()) as Array<keyof AccountUsageTotals>) {
    to[key] += delta[key];
  }
}

// Google Developer API Standard USD per million tokens, pricing snapshot 2026-11-30.
function chatRates(model: string, day: string) {
  switch (model) {
    case 'gemini-4-carbon':
    case 'gemini-4-argon':
      return day < '2026-12-01' ? [2, 10, 0.1] : [4, 20, 0.2];
    case 'gemini-4-neon':
      return [3, 15, 0.15];
    case 'gemini-4-hydrogen':
      return [1.5, 7.5, 0.075];
    default:
      return null;
  }
}

export function createAccountUsageHandler(
  read: ReadUsage,
): (req: ServerRequest, res: Response) => Promise<Response> {
  return async (req: ServerRequest, res: Response) => {
    res.setHeader('Cache-Control', 'private, no-store');
    const now = new Date();
    const month = req.query.month ?? now.toISOString().slice(0, 7);
    if (typeof month !== 'string' || !/^20\d{2}-(0[1-9]|1[0-2])$/.test(month)) {
      return res.status(400).json({ error: 'Invalid month' });
    }
    const start = new Date(month + '-01T00:00:00Z');
    const end = new Date(start);
    end.setUTCMonth(end.getUTCMonth() + 1);
    try {
      const { users, text, media } = await read({ start, end, tenantId: req.user?.tenantId });
      const accounts = new Map<string, AccountUsageReport['accounts'][number]>();
      for (const u of users) accounts.set(u.id, { ...u, ...empty(), models: [] });
      const increment = (id: string, model: string, totals: AccountUsageTotals) => {
        const account = accounts.get(id) ?? { id, name: '', username: '', ...empty(), models: [] };
        accounts.set(id, account);
        let detail = account.models.find((row) => row.model === model);
        if (!detail) {
          detail = { model, ...empty() };
          account.models.push(detail);
        }
        add(detail, totals);
        add(account, totals);
      };
      for (const row of text) {
        const rates = chatRates(row._id.model, row._id.day);
        const totals = { ...empty(), input: row.input, output: row.output };
        if (rates) {
          const cached = Math.min(row.cached, row.input);
          totals.estimatedUsd =
            ((row.input - cached) * rates[0] + row.output * rates[1] + cached * rates[2]) / 1e6;
          totals.priced = row.records;
        } else totals.unpriced = row.records;
        increment(row._id.user, row._id.model || 'Unknown', totals);
      }
      for (const row of media) increment(row._id.user, row._id.model, row);
      return res.json({
        month,
        asOf: now.toISOString(),
        ...(process.env.REGISTRATION_APPROVER_ID &&
          req.user?.id === process.env.REGISTRATION_APPROVER_ID && {
            canApproveRegistrations: true,
          }),
        accounts: [...accounts.values()].sort(
          (a, b) => b.estimatedUsd - a.estimatedUsd || a.id.localeCompare(b.id),
        ),
      } satisfies AccountUsageReport);
    } catch {
      logger.error('[accountUsage] Could not read usage records');
      return res.status(503).json({ error: 'Usage temporarily unavailable' });
    }
  };
}
