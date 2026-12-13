import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { appVersion, versionLabel } from '../lib/version';
import { VersionFooter } from './VersionFooter';

describe('version', () => {
  it('formats the label as date version and short commit', () => {
    expect(versionLabel({ version: '2026.12.13', commit: 'abc1234' })).toBe(
      'v2026.12.13 · abc1234',
    );
  });

  it('injects the build info at build time', () => {
    expect(appVersion.version).toMatch(/^\d{4}\.\d{2}\.\d{2}$/);
    expect(appVersion.commit).toMatch(/^([0-9a-f]{7}|dev)$/);
    expect(Number.isNaN(Date.parse(appVersion.builtAt))).toBe(false);
  });

  it('renders the label in the footer', () => {
    render(<VersionFooter />);
    expect(screen.getByTestId('app-version').textContent).toBe(versionLabel());
  });

  it('renders the credit line, exactly as written', () => {
    render(<VersionFooter />);
    expect(screen.getByTestId('app-credit').textContent).toBe(
      'Made with love (and Claude) by Alan for my beautiful girlfriend Andrea ❤️',
    );
  });
});
