import { lazy, useState, type ComponentType } from 'react';

/**
 * A screen whose code loads on first use. React's own `lazy` shows the fallback for a moment even when
 * the code is already here, so once it has been fetched (see `preload`) the screen is drawn directly.
 */
export function lazyPage<P extends object>(load: () => Promise<ComponentType<P>>): ComponentType<P> & { preload: () => Promise<unknown> } {
  let ready: ComponentType<P> | null = null;
  let pending: Promise<{ default: ComponentType<P> }> | null = null;
  const preload = () => {
    pending ??= load().then(
      (page) => {
        ready = page;
        return { default: page };
      },
      (error: unknown) => {
        pending = null; // offline just now: the next try asks again
        throw error;
      },
    );
    return pending;
  };
  const Waiting = lazy(preload) as unknown as ComponentType<P>;
  function Page(props: P) {
    // Decided once per visit, so the screen is never swapped (and restarted) while it is open.
    const [Shown] = useState<ComponentType<P>>(() => ready ?? Waiting);
    return <Shown {...props} />;
  }
  return Object.assign(Page, { preload });
}
