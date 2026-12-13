import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { appVersion, versionLabel } from '../lib/version';
import { VersionFooter } from './VersionFooter';

describe('version', () => {
  it('formats the label as version and short commit', () => {
    expect(versionLabel({ version: '1.2.3', commit: 'abc1234' })).toBe('v1.2.3 · abc1234');
  });

  it('injects the build info at build time', () => {
    expect(appVersion.version).toMatch(/^\d+\.\d+\.\d+/);
    expect(appVersion.commit).toMatch(/^([0-9a-f]{7}|dev)$/);
    expect(Number.isNaN(Date.parse(appVersion.builtAt))).toBe(false);
  });

  it('renders the label in the footer', () => {
    render(<VersionFooter />);
    expect(screen.getByTestId('app-version').textContent).toBe(versionLabel());
  });
});
