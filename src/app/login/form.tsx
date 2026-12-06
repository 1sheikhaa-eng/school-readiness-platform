"use client";
import { useActionState } from "react";
import { signIn } from "./actions";
import { btn, Field, input } from "@/components/ui";

export function LoginForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState(signIn, null);
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="next" value={next} />
      <Field label="البريد الإلكتروني">
        <input name="email" type="email" required autoComplete="email" className={input} dir="ltr" />
      </Field>
      <Field label="كلمة المرور">
        <input name="password" type="password" required autoComplete="current-password" className={input} dir="ltr" />
      </Field>
      {state?.error && <p role="alert" className="text-sm text-rose-700">{state.error}</p>}
      <button className={`${btn} w-full`} disabled={pending}>{pending ? "جار الدخول…" : "دخول"}</button>
    </form>
  );
}
