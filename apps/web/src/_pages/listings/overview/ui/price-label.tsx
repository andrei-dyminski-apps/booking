/**
 * The price a marker shows, drawn alike over the static picture and on the live map, so
 * the swap from one to the other changes nothing under the pointer. `id` names the
 * listing for the focus handed from one marker to the other.
 */
export const PriceLabel = ({
  price,
  highlighted,
  id,
}: {
  price: string;
  highlighted: boolean;
  id: string;
}) => (
  <span
    data-highlighted={highlighted ? "" : undefined}
    data-map-listing={id}
    className="block rounded-full border bg-background px-2 py-1 text-xs font-semibold text-foreground shadow-sm transition-transform data-highlighted:scale-110 data-highlighted:bg-primary data-highlighted:text-primary-foreground"
  >
    {price}
  </span>
);
