import { WalletMinimal } from 'lucide-react';

export function Brand() {
  return (
    <div className="brand auth-brand">
      <span className="brand__mark" aria-hidden="true">
        <WalletMinimal size={22} strokeWidth={2.4} />
      </span>
      <h1 className="brand__name">
        Fin<span>Track</span>
      </h1>
    </div>
  );
}
