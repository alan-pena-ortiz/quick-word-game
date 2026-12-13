import { appVersion, versionLabel } from '../lib/version';
import { strings } from '../strings';

/** Small, unobtrusive build label so players can tell us which version they run. */
export function VersionFooter() {
  return (
    <footer
      className="version-footer"
      data-testid="app-version"
      title={strings.version.builtAt(appVersion.builtAt)}
    >
      {versionLabel()}
    </footer>
  );
}
