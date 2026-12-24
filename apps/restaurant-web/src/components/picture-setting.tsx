'use client';

import { useAction } from '@tastora/api-client/react';
import { Button, Photo } from '@tastora/ui';
import { FileButton } from './file-button';
import { ActionError } from './parts';

/** Shows a picture and saves changes to it at once, apart from any form around it. */
export function PictureSetting({
  imageId,
  alt,
  onFile,
  onRemove,
}: {
  imageId: string | null;
  alt: string;
  onFile: (file: File) => Promise<unknown>;
  onRemove: () => Promise<unknown>;
}) {
  const { run, pending, error } = useAction();
  return (
    <div>
      {imageId && <Photo id={imageId} alt={alt} className="mb-3 aspect-video w-full max-w-sm" />}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <FileButton
          kind="image"
          label={`Picture: ${alt}`}
          variant="outline"
          disabled={pending}
          onFile={(file) => run(() => onFile(file))}
        >
          {pending ? 'Saving picture' : imageId ? 'Change picture' : 'Add a picture'}
        </FileButton>
        {imageId && (
          <Button variant="link" disabled={pending} onClick={() => run(onRemove)}>
            Remove picture
          </Button>
        )}
      </div>
      <p className="mt-2 text-muted-foreground">JPEG, PNG or WebP, up to 8 MB.</p>
      <ActionError message={error} />
    </div>
  );
}
