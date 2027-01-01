import type { CatalogBrowser } from './types';

export const setupPages: Record<CatalogBrowser, string> = {
  chrome: 'chrome://extensions/',
  brave: 'brave://extensions/',
  firefox: 'about:debugging#/runtime/this-firefox'
};
export type SetupAction = 'start' | 'folder' | 'path' | 'address';
export interface SetupResult {
  path: string | null;
  launched: boolean;
}
export interface BridgeStatus {
  listening: boolean;
  providerAccess: boolean;
  lastSeen: number | null;
  version: string | null;
}
