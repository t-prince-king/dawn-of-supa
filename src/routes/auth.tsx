// Sign in / sign up page.
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { hasAcceptedCurrentTerms, recordTermsAcceptance } from "@/lib/terms";
import { Header } from "@/components/Header";
import { TermsCheckbox } from "@/components/TermsConsent";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Sign in — Scrap Request" },
      {
        name: "description",
        content: "Sign in or create a free Scrap Request account to post reusable items near you.",
      },
      { property: "og:title", content: "Sign in — Scrap Request" },
      {
        property: "og:description",
        content: "Create a free account to post items on Scrap Request.",
      },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const navigate = useNavigate();
  const googleCallbackHandled = useRef(false);
  const [isSignUp, setIsSignUp] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [checkEmail, setCheckEmail] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [termsError, setTermsError] = useState("");

  useEffect(() => {
    const googleTermsKey = "google-oauth-terms-accepted";
    const termsWereAccepted = window.sessionStorage.getItem(googleTermsKey) === "true";
    if (window.sessionStorage.getItem(googleTermsKey) === null || googleCallbackHandled.current) {
      return;
    }

    googleCallbackHandled.current = true;
    setBusy(true);

    async function completeGoogleSignIn() {
      const { data, error } = await supabase.auth.getSession();
      if (error) {
        window.sessionStorage.removeItem(googleTermsKey);
        setBusy(false);
        toast.error(error.message);
        return;
      }

      const userId = data.session?.user.id;
      if (!userId) {
        window.sessionStorage.removeItem(googleTermsKey);
        setBusy(false);
        return;
      }

      const alreadyAccepted = await hasAcceptedCurrentTerms(userId);
      if (!alreadyAccepted && !termsWereAccepted) {
        await supabase.auth.signOut();
        setTermsError(
          "Please tick the box to confirm you are 18 or older and accept the terms, then sign in again.",
        );
        window.sessionStorage.removeItem(googleTermsKey);
        setBusy(false);
        return;
      }

      if (!alreadyAccepted) {
        const recordError = await recordTermsAcceptance(userId);
        if (recordError) {
          await failAndSignOut(recordError);
          window.sessionStorage.removeItem(googleTermsKey);
          setBusy(false);
          return;
        }
      }

      window.sessionStorage.removeItem(googleTermsKey);
      setBusy(false);
      toast.success("Welcome!");
      navigate({ to: "/" });
    }

    void completeGoogleSignIn();
  }, [navigate]);

  // Signs the user out when acceptance could not be saved, so nobody gets
  // access without a recorded acceptance.
  async function failAndSignOut(message: string) {
    await supabase.auth.signOut();
    setTermsError(message);
  }

  // After a successful sign-in, make sure the current terms are accepted.
  // Returns true when the user may continue.
  async function ensureTermsAccepted(userId: string): Promise<boolean> {
    if (await hasAcceptedCurrentTerms(userId)) return true;
    if (!acceptedTerms) {
      await failAndSignOut(
        "Please tick the box to confirm you are 18 or older and accept the terms, then sign in again.",
      );
      return false;
    }
    const error = await recordTermsAcceptance(userId);
    if (error) {
      await failAndSignOut(error);
      return false;
    }
    return true;
  }

  async function signInWithGoogle() {
    setTermsError("");
    if (!acceptedTerms) {
      setTermsError(
        "Please tick the box to confirm you are 18 or older and accept the Terms of Service and Privacy Policy.",
      );
      return;
    }
    setBusy(true);
    window.sessionStorage.setItem("google-oauth-terms-accepted", String(acceptedTerms));

    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/auth` },
    });

    if (error) {
      window.sessionStorage.removeItem("google-oauth-terms-accepted");
      setBusy(false);
      toast.error(error.message);
    }
  }

  // Sends the email + password to the backend.
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setTermsError("");

    // New accounts must actively confirm age + terms before we even try.
    if (isSignUp && !acceptedTerms) {
      setTermsError(
        "Please tick the box to confirm you are 18 or older and accept the Terms of Service and Privacy Policy.",
      );
      return;
    }

    setBusy(true);

    if (isSignUp) {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: { emailRedirectTo: window.location.origin },
      });
      if (error) {
        setBusy(false);
        toast.error(error.message);
        return;
      }
      // With email confirmation on there is no session yet — the user must
      // click the link in their email before they can sign in and post.
      // Their acceptance is recorded when they first sign in.
      if (!data.session) {
        setBusy(false);
        setCheckEmail(true);
        return;
      }
      const userId = data.session.user.id;
      const recordError = await recordTermsAcceptance(userId);
      setBusy(false);
      if (recordError) {
        await failAndSignOut(recordError);
        return;
      }
      toast.success("Account created! You're signed in.");
      navigate({ to: "/" });
      return;
    }

    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      setBusy(false);
      toast.error(error.message);
      return;
    }
    const userId = data.session?.user.id;
    const allowed = userId ? await ensureTermsAccepted(userId) : false;
    setBusy(false);
    if (!allowed) return;
    toast.success("Welcome back!");
    navigate({ to: "/" });
  }

  // Emails a link that opens the "set a new password" page.
  async function sendResetEmail() {
    if (!email) {
      toast.error("Enter your email first, then tap Forgot password.");
      return;
    }
    setBusy(true);
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    setBusy(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success("Password reset email sent. Check your inbox.");
  }

  // Shown right after signing up, while they go and confirm their email.
  if (checkEmail) {
    return (
      <div className="min-h-screen bg-background">
        <Header />
        <main className="mx-auto max-w-md px-4 py-12 text-center">
          <h1 className="text-2xl font-bold text-foreground">Check your email</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            We sent a confirmation link to {email}. Click it to verify your account, then come back
            and sign in to post items.
          </p>
          <Button
            className="mt-6"
            onClick={() => {
              setCheckEmail(false);
              setIsSignUp(false);
              setPassword("");
            }}
          >
            Back to sign in
          </Button>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <Header />
      <main className="mx-auto max-w-md px-4 py-10">
        <h1 className="text-2xl font-bold text-foreground">
          {isSignUp ? "Create your account" : "Sign in"}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          You only need an account to post items. Browsing is always free.
        </p>

        <Card className="mt-6 p-5">
          <TermsCheckbox
            checked={acceptedTerms}
            onChange={(checked) => {
              setAcceptedTerms(checked);
              if (checked) setTermsError("");
            }}
          />
          {termsError && <p className="mt-3 text-sm font-medium text-destructive">{termsError}</p>}

          <Button
            type="button"
            variant="outline"
            className="mt-4 w-full"
            onClick={signInWithGoogle}
            disabled={!acceptedTerms || busy}
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4">
              <path
                fill="#4285F4"
                d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.27-4.75 3.27-8.1Z"
              />
              <path
                fill="#34A853"
                d="M12 23c2.97 0 5.46-.98 7.28-2.65l-3.57-2.77c-.99.66-2.25 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.15v2.84A11 11 0 0 0 12 23Z"
              />
              <path
                fill="#FBBC05"
                d="M5.84 14.11a6.6 6.6 0 0 1 0-4.22V7.05H2.15a11 11 0 0 0 0 9.9l3.69-2.84Z"
              />
              <path
                fill="#EA4335"
                d="M12 4.36c1.62 0 3.08.56 4.23 1.67l3.16-3.16C17.45 1.09 14.97 0 12 0A11 11 0 0 0 2.15 7.05l3.69 2.84C6.71 7.29 9.14 4.36 12 4.36Z"
              />
            </svg>
            Continue with Google
          </Button>

          <div className="my-4 flex items-center gap-3 text-xs text-muted-foreground">
            <span className="h-px flex-1 bg-border" />
            OR CONTINUE WITH EMAIL
            <span className="h-px flex-1 bg-border" />
          </div>

          <form onSubmit={submit} className="grid gap-4">
            <div className="grid gap-1.5">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@example.com"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="At least 6 characters"
              />
            </div>
            <Button type="submit" disabled={busy}>
              {busy ? "Please wait…" : isSignUp ? "Create account" : "Sign in"}
            </Button>
          </form>

          {!isSignUp && (
            <button
              type="button"
              onClick={sendResetEmail}
              disabled={busy}
              className="mt-4 w-full text-sm text-muted-foreground underline"
            >
              Forgot password?
            </button>
          )}

          <button
            type="button"
            onClick={() => setIsSignUp(!isSignUp)}
            className="mt-4 w-full text-sm text-muted-foreground underline"
          >
            {isSignUp ? "I already have an account" : "New here? Create an account"}
          </button>
        </Card>
      </main>
    </div>
  );
}
