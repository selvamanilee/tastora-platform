'use client';

import { useApi } from '@tastora/api-client/react';
import { type ReactNode, useState } from 'react';
import { cn } from '../lib';

/** A stored picture. The API has already sized it, so it does not go through an image optimizer. */
export function Photo({
  id,
  alt,
  className,
  fallback,
}: {
  id: string;
  alt: string;
  className?: string;
  /** Shown if the picture cannot load. Without it, the space stays plain. */
  fallback?: ReactNode;
}) {
  const { client } = useApi();
  const [failedId, setFailedId] = useState<string>();
  if (failedId === id) {
    return (
      fallback ?? (
        <span
          role={alt ? 'img' : undefined}
          aria-label={alt || undefined}
          className={cn('block rounded-md bg-muted', className)}
        />
      )
    );
  }
  return (
    <img
      src={client.imageUrl(id)}
      alt={alt}
      loading="lazy"
      onError={() => setFailedId(id)}
      className={cn('rounded-md bg-muted object-cover', className)}
    />
  );
}
