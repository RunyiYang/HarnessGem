import React from 'react';
import userEvent from '@testing-library/user-event';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { dataService } from 'librechat-data-provider';
import AccountUsage from '../AccountUsage';

jest.mock('librechat-data-provider', () => {
  const actual = jest.requireActual('librechat-data-provider');
  return {
    ...actual,
    dataService: {
      ...actual.dataService,
      getAccountUsage: jest.fn(),
      approveRegistration: jest.fn(),
    },
  };
});
jest.mock('~/hooks', () => ({
  useAuthContext: () => ({ user: { id: 'viewer' } }),
  useLocalize: () => (key: string) => key,
}));
function mount() {
  const client = new QueryClient({ logger: { log: jest.fn(), warn: jest.fn(), error: jest.fn() } });
  return render(
    <QueryClientProvider client={client}>
      <AccountUsage />
    </QueryClientProvider>,
  );
}
afterEach(() => jest.restoreAllMocks());

it('loads accounts and expands an account with unpriced media', async () => {
  const totals = {
    input: 10,
    output: 20,
    estimatedUsd: 0,
    images: 1,
    videos: 0,
    unpriced: 1,
    priced: 0,
  };
  jest.mocked(dataService.getAccountUsage).mockResolvedValue({
    asOf: '2026-11-30T00:00:00Z',
    month: '2026-11',
    accounts: [
      {
        ...totals,
        id: 'account-1',
        name: 'Demo',
        username: 'demo',
        models: [{ ...totals, model: 'Nano Banana' }],
      },
    ],
  });
  mount();
  expect(screen.getByRole('status')).toBeInTheDocument();
  await userEvent.click(await screen.findByRole('button', { name: /Demo/i }));
  expect(screen.getByRole('rowheader', { name: 'Nano Banana' })).toBeVisible();
  expect(screen.getAllByText('—')).toHaveLength(3);
});
it('shows an access message when the server rejects a regular account', async () => {
  jest.mocked(dataService.getAccountUsage).mockRejectedValue({ response: { status: 403 } });
  mount();
  expect(await screen.findByRole('alert')).toHaveTextContent('com_usage_forbidden');
});

it('approves the selected pending account and refreshes the owner queue', async () => {
  const applicant = {
    id: 'pending-1',
    username: 'applicant',
    name: 'Applicant',
    registrationPending: true,
    input: 0,
    output: 0,
    images: 0,
    videos: 0,
    estimatedUsd: 0,
    priced: 0,
    unpriced: 0,
    models: [],
  };
  const report = { month: '2026-11', asOf: '2026-11-30T00:00:00Z', canApproveRegistrations: true };
  jest
    .mocked(dataService.getAccountUsage)
    .mockResolvedValueOnce({ ...report, accounts: [applicant] })
    .mockResolvedValue({ ...report, accounts: [{ ...applicant, registrationPending: false }] });
  jest.mocked(dataService.approveRegistration).mockResolvedValue({ approved: true });
  mount();
  await userEvent.click(await screen.findByRole('button', { name: 'com_registration_approve' }));
  expect(dataService.approveRegistration).toHaveBeenCalledWith('pending-1');
  expect(await screen.findByText('com_registration_none')).toBeVisible();
});
