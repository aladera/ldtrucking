"use client";
import { useActionState } from "react";
import { loginAction } from "./actions";

export function LoginForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState(loginAction, undefined);
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="next" value={next} />
      <label className="block"><span className="label">Email</span>
        <input key={state?.email ?? ""} name="email" type="email" autoComplete="username" required className="input" defaultValue={state?.email ?? ""} autoFocus={!state?.email} /></label>
      <label className="block"><span className="label">Password</span>
        <input name="password" type="password" autoComplete="current-password" required className="input" autoFocus={!!state?.email} /></label>
      {state?.error && <p className="text-sm font-medium text-expense-700" role="alert">{state.error}</p>}
      <button className="btn-primary w-full" disabled={pending}>{pending ? "Signing in…" : "Sign in"}</button>
    </form>
  );
}
