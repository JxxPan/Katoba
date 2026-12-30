/**
 * Visual marker for the site-wide Monetag MultiTag placement.
 * The provider script itself is intentionally declared in index.html <head>
 * so Monetag's installation checker can detect the official installation.
 */
const MONETAG_ZONE_ID = '329776';

type AdSlotProps = {
  slot: 'header-banner';
  premium?: boolean;
  enabled?: boolean;
};

export default function AdSlot({ slot, premium = false, enabled = true }: AdSlotProps) {
  if (!enabled || premium) return null;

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
