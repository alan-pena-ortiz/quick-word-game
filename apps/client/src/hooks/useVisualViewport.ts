import { useEffect } from 'react';

/**
 * Mirrors the visual viewport height into the `--app-height` CSS variable so
 * the layout shrinks above the on-screen keyboard (iOS Safari does not resize
 * the layout viewport; Android Chrome does thanks to
 * `interactive-widget=resizes-content`). The focused input is kept in view.
 */
export function useVisualViewport(): void {
  useEffect(() => {
    const viewport = window.visualViewport;
    const root = document.documentElement;
    const update = () => {
      const height = viewport?.height ?? window.innerHeight;
      root.style.setProperty('--app-height', `${Math.round(height)}px`);
      const active = document.activeElement;
      if (active instanceof HTMLInputElement && viewport) {
        active.scrollIntoView({ block: 'nearest' });
      }
      // iOS scrolls the page when the keyboard opens; pin it back to the top.
      if (viewport && viewport.offsetTop > 0) window.scrollTo(0, 0);
    };
    update();
    viewport?.addEventListener('resize', update);
    viewport?.addEventListener('scroll', update);
    window.addEventListener('resize', update);
    return () => {
      viewport?.removeEventListener('resize', update);
      viewport?.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
      root.style.removeProperty('--app-height');
    };
  }, []);
}
