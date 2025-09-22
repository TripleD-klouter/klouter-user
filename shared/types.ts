// Safe response types that exclude sensitive data
import type { SocialAccount, Post, User, Subscription } from './schema';

// Safe social account type without sensitive OAuth tokens
export type SafeSocialAccount = Omit<SocialAccount, 'accessToken' | 'refreshToken'>;

// Safe user type without password
export type SafeUser = Omit<User, 'password'>;

// Utility function to create safe social account
export function createSafeSocialAccount(account: SocialAccount): SafeSocialAccount {
  const { accessToken, refreshToken, ...safeAccount } = account;
  return safeAccount;
}

// Utility function to create safe user
export function createSafeUser(user: User): SafeUser {
  const { password, ...safeUser } = user;
  return safeUser;
}

// Utility function to create multiple safe social accounts
export function createSafeSocialAccounts(accounts: SocialAccount[]): SafeSocialAccount[] {
  return accounts.map(createSafeSocialAccount);
}