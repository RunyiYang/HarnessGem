export interface AccountUsageTotals {
  input: number;
  output: number;
  images: number;
  videos: number;
  estimatedUsd: number;
  priced: number;
  unpriced: number;
}
export interface AccountUsageReport {
  month: string;
  asOf: string;
  canApproveRegistrations?: boolean;
  accounts: Array<
    AccountUsageTotals & {
      id: string;
      username: string;
      name: string;
      isAdmin?: boolean;
      registrationPending?: boolean;
      models: Array<AccountUsageTotals & { model: string }>;
    }
  >;
}
