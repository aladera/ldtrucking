import { ZodError, type ZodTypeAny, type z } from "zod";
import { AuthError } from "./auth";
import { fieldErrors, formToObject } from "@/lib/validation";

export type FormState = {
  ok?: boolean;
  message?: string;
  error?: string;
  fieldErrors?: Record<string, string>;
  /** Possible duplicate records the user must confirm before saving */
  duplicates?: { id: string; label: string }[];
  /** Echo of what the user typed so the form is not cleared on error */
  values?: Record<string, string>;
  redirectTo?: string;
} | undefined;

export class UserError extends Error {}
/** A check that belongs to particular fields (shown next to them, like validation errors). */
export class FieldError extends Error {
  constructor(public fields: Record<string, string>, message = "Please check the highlighted fields.") { super(message); }
}

export function parseForm<S extends ZodTypeAny>(schema: S, fd: FormData): z.infer<S> {
  return schema.parse(formToObject(fd));
}

/** Wrap a server action body: converts validation, permission and database errors into friendly form state. */
export async function runAction(fd: FormData | null, fn: () => Promise<FormState>): Promise<FormState> {
  const values = fd ? formToObject(fd) : undefined;
  try {
    return await fn();
  } catch (e) {
    if (e instanceof ZodError) return { error: "Please correct the highlighted fields.", fieldErrors: fieldErrors(e), values };
    if (e instanceof FieldError) return { error: e.message, fieldErrors: e.fields, values };
    if (e instanceof AuthError || e instanceof UserError) return { error: e.message, values };
    // Next.js redirect()/notFound() must propagate
    if (e && typeof e === "object" && "digest" in e && String((e as { digest: unknown }).digest).startsWith("NEXT_")) throw e;
    const pgCode = (e as { code?: string })?.code;
    if (pgCode === "23505") return { error: "A record with the same unique value already exists.", values };
    if (pgCode === "23503") return { error: "This record is linked to other records and cannot be changed this way.", values };
    console.error("[action error]", e);
    return { error: "Something went wrong while saving. Please try again.", values };
  }
}
