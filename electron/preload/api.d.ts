import type { MemberVaultApi } from './index';

declare global {
  interface Window {
    memberVault: MemberVaultApi;
  }
}

export {};
