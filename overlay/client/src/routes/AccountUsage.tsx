import { Fragment, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Button, Input } from '@librechat/client';
import { ChevronDown, RefreshCw } from 'lucide-react';
import { dataService, QueryKeys } from 'librechat-data-provider';
import type { AccountUsageTotals } from 'librechat-data-provider';
import { useAuthContext, useLocalize } from '~/hooks';

const number = new Intl.NumberFormat();
const usd = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 2,
  maximumFractionDigits: 6,
});
function charge(row: Pick<AccountUsageTotals, 'estimatedUsd' | 'unpriced' | 'priced'>) {
  return row.unpriced > 0 && row.priced === 0 ? '—' : usd.format(row.estimatedUsd);
}

export default function AccountUsage() {
  const t = useLocalize();
  const { user } = useAuthContext();
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [expanded, setExpanded] = useState<string | null>(null);
  const query = useQuery({
    queryKey: [QueryKeys.accountUsage, user?.id, month],
    queryFn: () => dataService.getAccountUsage(month),
    enabled: Boolean(user?.id && month),
    retry: false,
    refetchInterval: 30000,
    cacheTime: 0,
  });
  const approval = useMutation({
    mutationFn: dataService.approveRegistration,
    onSuccess: () => query.refetch(),
  });
  const report = query.data;
  const accounts = report?.accounts ?? [];
  const sums = accounts.reduce(
    (sum, a) => ({
      estimatedUsd: sum.estimatedUsd + a.estimatedUsd,
      priced: sum.priced + a.priced,
      unpriced: sum.unpriced + a.unpriced,
      input: sum.input + a.input,
      output: sum.output + a.output,
    }),
    { estimatedUsd: 0, priced: 0, unpriced: 0, input: 0, output: 0 },
  );
  const labels = [
    t('com_usage_account'),
    t('com_usage_input'),
    t('com_usage_output'),
    t('com_usage_images'),
    t('com_usage_videos'),
    t('com_usage_estimate'),
    t('com_usage_unpriced'),
  ];
  function cells(row: AccountUsageTotals) {
    return [
      number.format(row.input),
      number.format(row.output),
      number.format(row.images),
      number.format(row.videos),
      charge(row),
      number.format(row.unpriced),
    ].map((value, i) => (
      <td className="px-3 py-3 text-end whitespace-nowrap tabular-nums" key={i}>
        {value}
      </td>
    ));
  }
  return (
    <main className="bg-surface-primary text-text-primary h-full w-full overflow-y-auto">
      <div className="mx-auto max-w-6xl px-5 py-9 md:px-10 md:py-12">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <h1 className="text-3xl font-semibold tracking-tight">{t('com_usage_title')}</h1>
          <div className="flex items-end gap-2">
            <label className="text-text-secondary flex flex-col gap-1 text-xs">
              {t('com_usage_month')}
              <Input
                type="month"
                value={month}
                min="2000-01"
                max="2099-12"
                onChange={(e) => {
                  if (e.target.value) setMonth(e.target.value);
                }}
              />
            </label>
            <Button
              variant="outline"
              onClick={() => void query.refetch()}
              disabled={query.isFetching}
            >
              <RefreshCw className="size-4" />
              {t('com_ui_refresh')}
            </Button>
          </div>
        </div>
        {query.isError ? (
          <p role="alert" className="mt-8">
            {(query.error as { response?: { status?: number } })?.response?.status === 403
              ? t('com_usage_forbidden')
              : t('com_usage_error')}
          </p>
        ) : !report ? (
          <p role="status" className="mt-8">
            {t('com_ui_loading')}
          </p>
        ) : (
          <>
            {report.canApproveRegistrations && (
              <section className="mt-7">
                <h2 className="mb-3 text-lg font-semibold">{t('com_registration_queue')}</h2>
                {accounts.some((a) => a.registrationPending) ? (
                  <ul className="border-border-medium divide-y rounded-lg border">
                    {accounts
                      .filter((a) => a.registrationPending)
                      .map((a) => (
                        <li key={a.id} className="flex items-center justify-between gap-3 p-3">
                          <span>
                            {a.name} <span className="text-text-secondary">@{a.username}</span>
                          </span>
                          <Button
                            disabled={approval.isLoading}
                            onClick={() => approval.mutate(a.id)}
                          >
                            {t('com_registration_approve')}
                          </Button>
                        </li>
                      ))}
                  </ul>
                ) : (
                  <p className="text-text-secondary text-sm">{t('com_registration_none')}</p>
                )}
                {approval.isError && <p role="alert">{t('com_registration_approve_error')}</p>}
              </section>
            )}
            <dl className="border-border-medium mt-7 grid grid-cols-1 divide-y rounded-xl border sm:grid-cols-3 sm:divide-x sm:divide-y-0">
              {[
                [t('com_usage_estimate'), charge(sums)],
                [t('com_usage_input'), number.format(sums.input)],
                [t('com_usage_output'), number.format(sums.output)],
              ].map(([label, value]) => (
                <div key={label} className="border-border-medium p-5">
                  <dt className="text-text-secondary text-sm">{label}</dt>
                  <dd className="mt-1 text-2xl font-semibold tabular-nums">{value}</dd>
                </div>
              ))}
            </dl>
            <h2 className="mt-9 mb-3 text-lg font-semibold">{t('com_usage_accounts')}</h2>
            <div className="border-border-medium overflow-x-auto rounded-lg border">
              <table className="w-full text-sm">
                <thead className="bg-surface-secondary text-text-secondary">
                  <tr>
                    {labels.map((label, i) => (
                      <th
                        key={label}
                        scope="col"
                        className={
                          i === 0 ? 'px-3 py-3 text-start' : 'px-3 py-3 text-end whitespace-nowrap'
                        }
                      >
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {accounts.map((a) => (
                    <Fragment key={a.id}>
                      <tr className="border-border-light border-t">
                        <th scope="row" className="px-3 py-3 text-start">
                          <button
                            className="flex items-center gap-2 text-start"
                            disabled={!a.models.length}
                            aria-expanded={expanded === a.id}
                            onClick={() => setExpanded(expanded === a.id ? null : a.id)}
                          >
                            <ChevronDown
                              className={
                                'size-4 shrink-0 ' + (expanded === a.id ? '' : '-rotate-90')
                              }
                              aria-hidden="true"
                            />
                            <span>
                              {a.name || a.username || t('com_usage_deleted')}
                              {a.isAdmin && (
                                <small className="bg-surface-tertiary text-text-secondary ms-2 inline-block rounded px-1.5 py-0.5 text-xs font-medium">
                                  {t('com_usage_admin')}
                                </small>
                              )}
                              <small className="text-text-secondary block font-normal whitespace-nowrap">
                                {a.username ? '@' + a.username + ' · ' : ''}
                                {a.id.slice(-8)}
                              </small>
                            </span>
                          </button>
                        </th>
                        {cells(a)}
                      </tr>
                      {expanded === a.id &&
                        a.models.map((m) => (
                          <tr key={m.model} className="bg-surface-secondary text-text-secondary">
                            <th
                              scope="row"
                              className="py-2 ps-9 pe-3 text-start font-normal whitespace-nowrap"
                            >
                              {m.model}
                            </th>
                            {cells(m)}
                          </tr>
                        ))}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-text-secondary mt-4 text-sm">
              {t('com_usage_basis')}{' '}
              <a
                className="underline"
                href="https://aistudio.google.com/docs/pricing"
                target="_blank"
                rel="noreferrer"
              >
                {t('com_usage_price_source')}
              </a>
            </p>
            <p className="text-text-secondary mt-1 text-xs">
              {t('com_usage_updated')} {new Date(report.asOf).toLocaleTimeString()}
            </p>
          </>
        )}
      </div>
    </main>
  );
}
