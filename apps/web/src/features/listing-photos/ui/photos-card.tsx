"use client";

import { useState } from "react";
import type { ListingPhoto } from "@repo/contracts";
import { FieldError } from "@repo/ui/components/field";
import { cn } from "@repo/ui/lib/utils";
import { moved } from "../lib/photo-order";
import { useListingPhotos } from "../model/use-listing-photos";
import { PhotoDrop } from "./photo-drop";
import { PhotoTile } from "./photo-tile";
import { PhotosFrame } from "./photos-frame";
import { UploadTile } from "./upload-tile";

/**
 * The photos of a listing, on the two screens that edit one. Not a part of the listing's
 * form: a photo is saved the moment it is uploaded, moved or removed, and there is no
 * "Save" for it to wait for.
 */
export const PhotosCard = ({
  listing,
  published = false,
}: {
  /** What the card needs of the listing, since a client component's props are serialized whole. */
  listing: { id: string; title: string; photos: ListingPhoto[] };
  /** The listing has just gone on offer, and this is where its host was led. */
  published?: boolean;
}) => {
  const { photos, uploads, message, add, retry, dismiss, order, remove } =
    useListingPhotos(listing.id, listing.photos);
  const [dragged, setDragged] = useState<string | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const [announcement, setAnnouncement] = useState("");

  const cover = photos.find(({ status }) => status === "READY")?.id;
  const uploadOf = new Map(uploads.map((upload) => [upload.photoId, upload]));

  const move = (from: number, to: number) => {
    if (from === to) return;

    setAnnouncement(
      `Photo ${String(from + 1)} moved to place ${String(to + 1)} of ${String(photos.length)}.`,
    );
    void order(moved(photos, from, to));
  };

  return (
    <PhotosFrame>
      {published && photos.length === 0 && uploads.length === 0 && (
        <p role="status" className="rounded-lg border bg-muted px-4 py-3">
          Your listing is on offer. What it is missing is photos: add a few, so
          guests can see the place.
        </p>
      )}

      <PhotoDrop onFiles={add} />

      {message !== null && <FieldError>{message}</FieldError>}

      {photos.length + uploads.length > 0 && (
        <ul
          role="list"
          aria-label="Photos of the listing"
          className="grid grid-cols-2 gap-3 sm:grid-cols-3"
        >
          {photos.map((photo, index) => {
            const upload = uploadOf.get(photo.id);

            return (
              <li
                key={photo.id}
                draggable={upload === undefined}
                onDragStart={(event) => {
                  event.dataTransfer.effectAllowed = "move";
                  setDragged(photo.id);
                }}
                onDragOver={(event) => {
                  if (dragged === null) return;

                  event.preventDefault();
                  setOver(index);
                }}
                onDrop={(event) => {
                  const from = photos.findIndex(({ id }) => id === dragged);

                  if (from === -1) return;

                  event.preventDefault();
                  move(from, index);
                }}
                onDragEnd={() => {
                  setDragged(null);
                  setOver(null);
                }}
                className={cn(
                  "rounded-lg",
                  dragged === photo.id && "opacity-50",
                  dragged !== null &&
                    dragged !== photo.id &&
                    over === index &&
                    "ring-2 ring-primary",
                )}
              >
                {upload === undefined ? (
                  <PhotoTile
                    photo={photo}
                    index={index}
                    count={photos.length}
                    title={listing.title}
                    cover={photo.id === cover}
                    onMove={(to) => move(index, to)}
                    onRemove={() => remove(photo.id)}
                  />
                ) : (
                  <UploadTile
                    upload={upload}
                    onRetry={() => retry(upload.key)}
                    onDismiss={() => dismiss(upload.key)}
                  />
                )}
              </li>
            );
          })}
          {uploads
            .filter(({ photoId }) => photoId === null)
            .map((upload) => (
              <li key={upload.key}>
                <UploadTile
                  upload={upload}
                  onRetry={() => retry(upload.key)}
                  onDismiss={() => dismiss(upload.key)}
                />
              </li>
            ))}
        </ul>
      )}

      <p role="status" className="sr-only">
        {announcement}
      </p>
    </PhotosFrame>
  );
};
