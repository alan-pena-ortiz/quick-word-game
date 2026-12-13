/**
 * Identifies the exact build a player is running, so a bug report can say whether
 * they had the latest deploy or a cached copy. Everything is set automatically at
 * build time: the version is the build date (UTC) and the commit identifies the deploy.
 */
export const appVersion = {
  version: __APP_VERSION__,
  commit: __APP_COMMIT__,
  builtAt: __APP_BUILT_AT__,
} as const;

/** Short label shown in the footer, e.g. "v2026.12.13 · f19094a". */
export function versionLabel(info: { version: string; commit: string } = appVersion): string {
  return `v${info.version} · ${info.commit}`;
}
