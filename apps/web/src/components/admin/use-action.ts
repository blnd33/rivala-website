'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useToast } from '@/components/ui/toast';
import { ApiError } from '@/lib/api-error';

/**
 * Runs one admin mutation: shows a toast with the result and refreshes the server-rendered
 * page so tables reflect the change. Returns field errors from VALIDATION_ERROR responses.
 */
export function useAction() {
  const toast = useToast();
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  async function run<T>(fn: () => Promise<T>, success: string): Promise<T | undefined> {
    setPending(true);
    setFieldErrors({});
    try {
      const result = await fn();
      toast.success(success);
      router.refresh();
      return result;
    } catch (err) {
      if (err instanceof ApiError) {
        setFieldErrors(err.fieldErrors());
        toast.error(err.message);
      } else {
        toast.error('Something went wrong. Try again.');
      }
      return undefined;
    } finally {
      setPending(false);
    }
  }

  return { run, pending, fieldErrors, setFieldErrors };
}
