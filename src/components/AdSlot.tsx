import { useEffect } from 'react';
import type { ReactNode } from 'react';

/**
 * Monetag In-Page Push is loaded only while a free-user ad placement is mounted.
 * The provider script is external and may render its own in-page creative.
 * Keep the feature disabled until the production build flag is explicitly enabled.
 */
const ADS_ENABLED = import.meta.env.VITE_KATOBA_ADS_ENABLED === 'true';
const MONETAG_ZONE_ID = '12607608';
const MONETAG_SCRIPT_ID = 'katoba-monetag-inpage-push';

type AdSlotProps = {
  slot: 'home-inline' | 'practice-footer';
  premium?: boolean;
  children?: ReactNode;
};

export default function AdSlot({ slot, premium = false, children }: AdSlotProps) {
  useEffect(() => {
    if (!ADS_ENABLED || premium) return;

    // Avoid duplicate provider scripts if multiple placements mount in one session.
    if (document.getElementById(MONETAG_SCRIPT_ID)) return;

    const script = document.createElement('script');
    script.id = MONETAG_SCRIPT_ID;
    script.dataset.zone = MONETAG_ZONE_ID;
    script.src = 'https://nap5k.com/tag.min.js';
    script.async = true;
    document.body.appendChild(script);

    return () => {
      // Remove the loader when leaving an ad-enabled page. This cannot guarantee
      // removal of creatives already injected by the third-party provider.
      script.remove();
    };
  }, [premium]);

  if (!ADS_ENABLED || premium) return null;

  return (
    <aside
      className="katoba-ad-slot"
      aria-label="Рекламный блок"
      data-ad-slot={slot}
      data-ad-provider="monetag"
    >
      <span className="katoba-ad-slot__label">Реклама</span>
      {children && <div className="katoba-ad-slot__content">{children}</div>}
    </aside>
  );
}
