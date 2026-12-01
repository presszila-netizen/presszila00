export const accountsBasePath = '/accounts';

/** Build a same-site URL for the Accounts portal, including its mount point. */
export function accountsPath(path) {
  return path === '/' ? accountsBasePath : accountsBasePath + path;
}
