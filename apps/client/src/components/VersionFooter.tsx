import { appVersion, versionLabel } from '../lib/version';
import { strings } from '../strings';

/**
 * Small, unobtrusive footer: a credit line and the build label, so players can
 * tell us which version they run (for example a stale copy cached by the PWA).
 */
export function VersionFooter() {
  return (
    <footer className="version-footer">
      <p className="version-footer__credit" data-testid="app-credit">
        {strings.footer.credit}
      </p>
      <p
        className="version-footer__version"
        data-testid="app-version"
        title={strings.version.builtAt(appVersion.builtAt)}
      >
        {versionLabel()}
      </p>
    </footer>
  );
}
