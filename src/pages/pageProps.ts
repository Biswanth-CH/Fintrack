import type { Route } from '../types/routes';

export interface PageProps {
  navigate: (route: Route, options?: { replace?: boolean }) => void;
  goBack: () => void;
}
