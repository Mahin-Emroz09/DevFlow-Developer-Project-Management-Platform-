import { useEffect, useState } from "react";
import { ArrowRight, Command, LoaderCircle, LockKeyhole, Mail, UserRound } from "lucide-react";
import { api, type User } from "./api";

type Props = { onAuthenticated: (user: User) => void };

export default function AuthScreen({ onAuthenticated }: Props) {
  const [mode, setMode] = useState<"login" | "register" | "invite">("login");
  const [invite, setInvite] = useState<{ token: string; email: string; workspaceName: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const token = new URLSearchParams(window.location.search).get("invite");
    if (!token) return;
    api<{ invitation: { email: string; workspaceName: string } }>(`/auth/invitations/${encodeURIComponent(token)}`)
      .then(({ invitation }) => {
        setInvite({ token, email: invitation.email, workspaceName: invitation.workspaceName });
        setMode("invite");
      })
      .catch((requestError: unknown) => setError(requestError instanceof Error ? requestError.message : "This invitation is invalid."));
  }, []);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const formData = new FormData(event.currentTarget);
    const body = {
      name: String(formData.get("name") || ""),
      email: String(formData.get("email") || ""),
      password: String(formData.get("password") || ""),
    };
    try {
      const endpoint = mode === "invite" ? "/auth/accept-invite" : `/auth/${mode === "register" ? "register" : "login"}`;
      const response = await api<{ user: User }>(endpoint, {
        method: "POST",
        body: JSON.stringify(mode === "invite" ? { ...body, token: invite?.token } : body),
      });
      window.history.replaceState({}, "", window.location.pathname);
      onAuthenticated(response.user);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Sign-in failed.");
    } finally {
      setBusy(false);
    }
  }

  return <main className="auth-page">
    <section className="auth-card">
      <div className="auth-brand"><span className="brand-mark"><Command size={18} strokeWidth={2.5} /></span><strong>DevFlow</strong></div>
      <div className="auth-heading"><span className="eyebrow"><span className="live-dot" /> YOUR TEAM WORKSPACE</span><h1>{mode === "invite" ? "Join your team" : mode === "register" ? "Create your workspace" : "Welcome back"}</h1><p>{mode === "invite" ? `Accept your invitation to ${invite?.workspaceName || "the workspace"}.` : mode === "register" ? "Start managing your projects with your team." : "Sign in to pick up where you left off."}</p></div>
      <form className="auth-form" onSubmit={submit}>
        {(mode === "register" || mode === "invite") && <label className="auth-field"><span>Your name</span><div><UserRound size={16} /><input autoComplete="name" name="name" required minLength={1} maxLength={80} placeholder="Alex Rivera" /></div></label>}
        <label className="auth-field"><span>Email address</span><div><Mail size={16} /><input key={mode} autoComplete="email" name="email" required type="email" maxLength={254} readOnly={mode === "invite"} defaultValue={mode === "invite" ? invite?.email : undefined} placeholder="you@company.com" /></div></label>
        <label className="auth-field"><span>Password</span><div><LockKeyhole size={16} /><input autoComplete={mode === "login" ? "current-password" : "new-password"} name="password" required type="password" minLength={mode === "login" ? 1 : 10} maxLength={128} placeholder={mode === "login" ? "Your password" : "At least 10 characters"} /></div></label>
        {error && <div role="alert" className="auth-error">{error}</div>}
        <button className="button button-primary auth-submit" disabled={busy || (mode === "invite" && !invite)}>{busy ? <LoaderCircle className="spin" size={16} /> : null}{mode === "invite" ? "Join workspace" : mode === "register" ? "Create account" : "Sign in"}<ArrowRight size={16} /></button>
      </form>
      {mode !== "invite" && <p className="auth-toggle">{mode === "register" ? "Already have an account?" : "New to DevFlow?"}<button onClick={() => { setError(""); setMode(mode === "register" ? "login" : "register"); }}>{mode === "register" ? "Sign in" : "Create an account"}</button></p>}
      <div className="auth-note"><LockKeyhole size={13} /> Your workspace data is private to your team.</div>
    </section>
  </main>;
}
