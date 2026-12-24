'use client';

import { ApiError } from '@tastora/api-client';
import { type ChangeEvent, type PointerEvent, type SubmitEvent, useRef, useState } from 'react';
import type { z } from 'zod';

type Values = Record<string, string>;

/**
 * Form state checked by a schema from `@tastora/schemas`, the same one the API applies.
 * A field is checked when the person leaves it, and its message goes as soon as they edit it.
 */
export function useForm<V extends Values, Output>({
  schema,
  initial,
  onSubmit,
  errorFields = {},
}: {
  schema: z.ZodType<Output>;
  initial: V;
  onSubmit: (values: Output) => Promise<void>;
  /** API error codes that belong beside a field rather than above the form. */
  errorFields?: Record<string, keyof V & string>;
}) {
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState<Partial<Record<string, string>>>({});
  const [formError, setFormError] = useState<string>();
  const [pending, setPending] = useState(false);
  const pressingButton = useRef(false);

  const findErrors = (): Partial<Record<string, string>> => {
    const result = schema.safeParse(values);
    const found: Partial<Record<string, string>> = {};
    for (const issue of result.error?.issues ?? []) found[String(issue.path[0])] ??= issue.message;
    return found;
  };

  const field = (name: keyof V & string) => ({
    name,
    value: values[name],
    error: errors[name],
    onChange: (event: ChangeEvent<HTMLInputElement>) => {
      setValues((current) => ({ ...current, [name]: event.target.value }));
      setErrors((current) => ({ ...current, [name]: undefined }));
    },
    onBlur: () => {
      // A new message moves the layout. Mid-press, that slides the button away from the pointer and
      // the click is lost. Submitting checks every field anyway.
      if (pressingButton.current) return;
      if (values[name]) setErrors((current) => ({ ...current, [name]: findErrors()[name] }));
    },
  });

  async function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const { elements } = event.currentTarget;
    const showErrors = (found: Partial<Record<string, string>>) => {
      setErrors(found);
      const first = elements.namedItem(Object.keys(found)[0] ?? '');
      if (first instanceof HTMLElement) first.focus();
    };

    setFormError(undefined);
    const parsed = schema.safeParse(values);
    if (!parsed.success) {
      showErrors(findErrors());
      return;
    }
    setPending(true);
    try {
      await onSubmit(parsed.data);
    } catch (error) {
      const message =
        error instanceof ApiError ? error.message : 'Something went wrong. Please try again.';
      const name = error instanceof ApiError ? errorFields[error.code] : undefined;
      if (name) showErrors({ [name]: message });
      else setFormError(message);
    } finally {
      setPending(false);
    }
  }

  return {
    field,
    pending,
    formError,
    // `post` keeps passwords out of the address bar if someone submits before scripts load.
    formProps: {
      method: 'post',
      noValidate: true,
      onSubmit: handleSubmit,
      onPointerDownCapture: (event: PointerEvent<HTMLFormElement>) => {
        pressingButton.current =
          event.target instanceof Element && event.target.closest('button') !== null;
      },
      onKeyDownCapture: () => {
        pressingButton.current = false;
      },
    } as const,
  };
}
