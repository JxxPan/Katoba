import { useEffect } from 'react';

/**
 * Single site-wide Monetag MultiTag placement.
 * The provider script is loaded once from <head>; Monetag controls the
 * creatives and formats enabled for this zone.
 */
const ADS_ENABLED = import.meta.env.VITE_KATOBA_ADS_ENABLED === 'true';
const MONETAG_ZONE_ID = '329776';
const MONETAG_SCRIPT_ID = 'katoba-monetag-multitag';

type AdSlotProps = {
  slot: 'header-banner';
  premium?: boolean;
  enabled?: boolean;
};

export default function AdSlot({ slot, premium = false, enabled = true }: AdSlotProps) {
  const active = ADS_ENABLED && enabled && !premium;

  useEffect(() => {
    if (!active) {
      document.getElementById(MONETAG_SCRIPT_ID)?.remove();
      return;
    }
    if (document.getElementById(MONETAG_SCRIPT_ID)) return;

    const script = document.createElement('script');
    script.id = MONETAG_SCRIPT_ID;
    script.src = 'https://quge5.com/88/tag.min.js';
    script.dataset.zone = MONETAG_ZONE_ID;
    script.async = true;
    // Keep Monetag's tag from being delayed by Cloudflare Rocket Loader.
    script.setAttribute('data-cfasync', 'false');
    document.head.appendChild(script);

    return () => {
      script.remove();
    };
  }, [active]);

  if (!active) return null;

  return (
    <aside
      className="katoba-ad-slot katoba-ad-slot--header"
      aria-label="Рекламный блок"
      data-ad-slot={slot}
      data-ad-provider="monetag"
      data-ad-zone={MONETAG_ZONE_ID}
    >
      <span className="katoba-ad-slot__label">Реклама</span>
    </aside>
  );
}
