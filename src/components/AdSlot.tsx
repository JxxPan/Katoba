import { useEffect } from 'react';
import type { ReactNode } from 'react';

/**
 * Monetag In-Page Push is activated only on free-user pages that contain an
 * approved ad placement. Monetag requires its tag to be installed in <head>.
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

    // One provider tag per page session; put it in <head> as required by Monetag.
    if (document.getElementById(MONETAG_SCRIPT_ID)) return;

    const script = document.createElement('script');
    script.id = MONETAG_SCRIPT_ID;
    script.dataset.zone = MONETAG_ZONE_ID;
    script.src = 'https://nap5k.com/tag.min.js';
    script.async = true;
    document.head.prepend(script);

    return () => {
      // Removing the tag prevents another page from keeping the loader active.
      // It cannot guarantee removal of creatives already injected by the provider.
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
