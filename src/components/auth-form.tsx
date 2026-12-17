"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";

type AuthFormProps = { disabled?: boolean };

export function AuthForm({ disabled = false }: AuthFormProps) {
  const router = useRouter();
  const [mode, setMode] = useState<"sign-in" | "sign-up">("sign-in");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setPending(true);
    try {
      const result = mode === "sign-in"
        ? await authClient.signIn.email({ email, password })
        : await authClient.signUp.email({ name: name.trim(), email, password });

      if (result.error) {
        setError(result.error.message || "Authentication failed. Check your details and try again.");
        return;
      }

      router.replace("/workspace");
      router.refresh();
    } catch {
      setError("CiteTrace could not reach the authentication service. Check the local MongoDB connection and try again.");
    } finally {
      setPending(false);
    }
  }

  return <>
    <div className="auth-tabs" role="tablist" aria-label="Authentication mode">
      <button className={mode === "sign-in" ? "active" : ""} type="button" role="tab" aria-selected={mode === "sign-in"} onClick={() => { setMode("sign-in"); setError(""); }}>Sign in</button>
      <button className={mode === "sign-up" ? "active" : ""} type="button" role="tab" aria-selected={mode === "sign-up"} onClick={() => { setMode("sign-up"); setError(""); }}>Create account</button>
    </div>
    <form className="auth-form" onSubmit={submit}>
      {mode === "sign-up" && <label>Full name<input value={name} onChange={(event) => setName(event.target.value)} type="text" autoComplete="name" placeholder="Your name" minLength={2} maxLength={80} required disabled={disabled || pending} /></label>}
      <label>Email address<input value={email} onChange={(event) => setEmail(event.target.value)} type="email" autoComplete="email" placeholder="you@example.com" required disabled={disabled || pending} /></label>
      <label>Password<span className="password-field"><input value={password} onChange={(event) => setPassword(event.target.value)} type={showPassword ? "text" : "password"} autoComplete={mode === "sign-in" ? "current-password" : "new-password"} placeholder={mode === "sign-in" ? "Enter your password" : "At least 12 characters"} minLength={12} maxLength={128} required disabled={disabled || pending} /><button type="button" className="password-toggle" onClick={() => setShowPassword((visible) => !visible)} aria-label={showPassword ? "Hide password" : "Show password"} aria-pressed={showPassword} disabled={disabled || pending}>{showPassword ? "Hide" : "Show"}</button></span></label>
      {mode === "sign-in" && <a href="#forgot-password" className="forgot" aria-disabled="true" title="Password recovery will be added with email delivery">Forgot password?</a>}
      {error && <p className="auth-error" role="alert">{error}</p>}
      <button className="button primary auth-submit-button" type="submit" disabled={disabled || pending} aria-label={pending ? mode === "sign-in" ? "Signing in" : "Creating account" : undefined} aria-busy={pending}>
        {pending ? <><span className="shimmer-block button-loading-shimmer" aria-hidden="true" /><span className="sr-only">{mode === "sign-in" ? "Signing in" : "Creating account"}</span></> : mode === "sign-in" ? "Sign in" : "Create account"}
      </button>
    </form>
  </>;
}
