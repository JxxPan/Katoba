import type { ReactNode } from 'react';

/**
 * Reusable, non-intrusive ad placement.
 * The slot is disabled by default; enabling it only renders a labeled container.
 * No ad network, remote script, tracking, or provider is loaded by this component.
 */
const ADS_ENABLED = import.meta.env.VITE_KATOBA_ADS_ENABLED === 'true';

type AdSlotProps = {
  slot: 'home-inline' | 'practice-footer';
  premium?: boolean;
  children?: ReactNode;
};

export default function AdSlot({ slot, premium = false, children }: AdSlotProps) {
  if (!ADS_ENABLED || premium) return null;

  return (
    <aside
      className="katoba-ad-slot"
      aria-label="Рекламный блок"
      data-ad-slot={slot}
    >
      <span className="katoba-ad-slot__label">Реклама</span>
      <div className="katoba-ad-slot__content">
        {children ?? <span>Рекламное место · интеграция не подключена</span>}
      </div>
    </aside>
  );
}
