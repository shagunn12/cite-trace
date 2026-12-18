"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";

type AuthFormProps = { disabled?: boolean };
type AuthFeedback = { title: string; message: string };

export function AuthForm({ disabled = false }: AuthFormProps) {
  const router = useRouter();
  const [mode, setMode] = useState<"sign-in" | "sign-up">("sign-in");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<AuthFeedback | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setPending(true);
    try {
      const result = mode === "sign-in"
        ? await authClient.signIn.email({ email, password })
        : await authClient.signUp.email({ name: name.trim(), email, password });

      if (result.error) {
        if (mode === "sign-in" && result.error.status === 401) {
          setError({
            title: "Email or password didn’t match",
            message: "Check your details and try again. Passwords are case-sensitive.",
          });
        } else if (result.error.status >= 500) {
          setError({
            title: "Authentication is temporarily unavailable",
            message: "CiteTrace couldn’t complete that request. Please try again in a moment.",
          });
        } else {
          setError({
            title: mode === "sign-in" ? "Couldn’t sign in" : "Couldn’t create your account",
            message: result.error.message || "Check the information and try again.",
          });
        }
        return;
      }

      router.replace("/workspace");
      router.refresh();
    } catch {
      setError({
        title: "Couldn’t reach the authentication service",
        message: "Check the MongoDB connection, then try again.",
      });
    } finally {
      setPending(false);
    }
  }

  return <>
    <div className="auth-intro">
      <h1>{mode === "sign-in" ? "Welcome back" : "Start your research"}</h1>
    </div>
    <div className="auth-tabs" role="tablist" aria-label="Authentication mode">
      <button className={mode === "sign-in" ? "active" : ""} type="button" role="tab" aria-selected={mode === "sign-in"} onClick={() => { setMode("sign-in"); setError(null); }}>Sign in</button>
      <button className={mode === "sign-up" ? "active" : ""} type="button" role="tab" aria-selected={mode === "sign-up"} onClick={() => { setMode("sign-up"); setError(null); }}>Create account</button>
    </div>
    <form className="auth-form" onSubmit={submit}>
      {mode === "sign-up" && <label>Full name<input value={name} onChange={(event) => setName(event.target.value)} type="text" autoComplete="name" placeholder="Your name" minLength={2} maxLength={80} required disabled={disabled || pending} /></label>}
      <label>Email address<input value={email} onChange={(event) => { setEmail(event.target.value); setError(null); }} type="email" autoComplete="email" placeholder="you@example.com" required disabled={disabled || pending} /></label>
      <label>Password<span className="password-field"><input value={password} onChange={(event) => { setPassword(event.target.value); setError(null); }} type={showPassword ? "text" : "password"} autoComplete={mode === "sign-in" ? "current-password" : "new-password"} placeholder={mode === "sign-in" ? "Enter your password" : "At least 12 characters"} minLength={12} maxLength={128} required disabled={disabled || pending} /><button type="button" className="password-toggle" onClick={() => setShowPassword((visible) => !visible)} aria-label={showPassword ? "Hide password" : "Show password"} aria-pressed={showPassword} disabled={disabled || pending}>{showPassword ? "Hide" : "Show"}</button></span></label>
      {mode === "sign-in" && <a href="#forgot-password" className="forgot" aria-disabled="true" title="Password recovery will be added with email delivery">Forgot password?</a>}
      {error && <div className="auth-feedback" role="alert">
        <span className="auth-feedback-icon" aria-hidden="true">!</span>
        <div><strong>{error.title}</strong><p>{error.message}</p></div>
      </div>}
      <button className="button primary auth-submit-button" type="submit" disabled={disabled || pending} aria-label={pending ? mode === "sign-in" ? "Signing in" : "Creating account" : undefined} aria-busy={pending}>
        {pending ? <><span className="shimmer-block button-loading-shimmer" aria-hidden="true" /><span className="sr-only">{mode === "sign-in" ? "Signing in" : "Creating account"}</span></> : mode === "sign-in" ? "Sign in" : "Create account"}
      </button>
    </form>
  </>;
}
