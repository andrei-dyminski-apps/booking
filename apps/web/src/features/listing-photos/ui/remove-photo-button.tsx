import { useState, useTransition } from "react";
import { Trash2Icon, TriangleAlertIcon } from "lucide-react";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@repo/ui/components/alert-dialog";
import { Button } from "@repo/ui/components/button";
import { FieldError } from "@repo/ui/components/field";

/** Removing a photo cannot be undone, so it asks — like every other removal here. */
export const RemovePhotoButton = ({
  name,
  onRemove,
}: {
  /** The photo as the list names it: "photo 2". */
  name: string;
  /** Answers with a message when the photo is still there. */
  onRemove: () => Promise<string | null>;
}) => {
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startRemoval] = useTransition();

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        setMessage(null);
      }}
    >
      <AlertDialogTrigger render={<Button variant="ghost" size="icon-sm" />}>
        <Trash2Icon />
        <span className="sr-only">Remove {name}</span>
      </AlertDialogTrigger>

      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogMedia>
            <TriangleAlertIcon className="text-destructive" />
          </AlertDialogMedia>
          <AlertDialogTitle>Remove {name}?</AlertDialogTitle>
          <AlertDialogDescription>
            It leaves the listing&apos;s page and the catalogue for good. To
            show it again you would have to upload it again.
          </AlertDialogDescription>
        </AlertDialogHeader>

        {message !== null && <FieldError>{message}</FieldError>}

        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Keep it</AlertDialogCancel>
          <Button
            variant="destructive"
            loading={pending}
            onClick={() => {
              startRemoval(async () => {
                const refused = await onRemove();

                setMessage(refused);
                if (refused === null) setOpen(false);
              });
            }}
          >
            Remove photo
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};
