/**
 * Identifies the exact build a player is running, so a bug report can say whether
 * they had the latest deploy or a cached copy. The version is bumped by hand in
 * package.json for each release; the commit and build time are set automatically.
 */
export const appVersion = {
  version: __APP_VERSION__,
  commit: __APP_COMMIT__,
  builtAt: __APP_BUILT_AT__,
} as const;

/** Short label shown in the footer, e.g. "v0.2.0 · f19094a". */
export function versionLabel(info: { version: string; commit: string } = appVersion): string {
  return `v${info.version} · ${info.commit}`;
}
