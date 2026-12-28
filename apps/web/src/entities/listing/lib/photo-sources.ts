import {
  PHOTO_WIDTHS,
  photoPath,
  type PhotoFormat,
  type ReadyPhoto,
} from "@repo/contracts";

/**
 * The widths of a photo as a `srcset`. A photo is never made wider than it was, so the
 * widths past its own name copies of one picture: the first of them is stated at the width
 * it really has and the rest are left out, or a browser would download a larger file name
 * expecting a sharper picture.
 */
export function photoSrcSet(
  { id, width }: Pick<ReadyPhoto, "id" | "width">,
  format: PhotoFormat,
): string {
  return PHOTO_WIDTHS.filter(
    (_, index) => index === 0 || (PHOTO_WIDTHS[index - 1] ?? 0) < width,
  )
    .map(
      (variant) =>
        `${photoPath(id, `${variant}.${format}`)} ${String(Math.min(variant, width))}w`,
    )
    .join(", ");
}
