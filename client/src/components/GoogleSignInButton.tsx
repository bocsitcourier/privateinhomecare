import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";

const ERRORS: Record<string, string> = {
  not_allowed: "That Google account is not allowed to sign in here.",
  cancelled: "Google sign-in was cancelled.",
  failed: "Google sign-in failed. Please try again.",
};

export default function GoogleSignInButton() {
  const [configured, setConfigured] = useState<boolean | null>(null);
  const code = new URLSearchParams(window.location.search).get("authError");

  useEffect(() => {
    fetch("/api/auth/providers")
      .then((r) => r.json())
      .then((data) => setConfigured(!!data.google))
      .catch(() => setConfigured(false));
  }, []);

  return (
    <div className="space-y-2">
      <Button
        type="button"
        variant="outline"
        className="h-11 w-full"
        disabled={!configured}
        onClick={() => window.location.assign("/api/auth/google")}
        data-testid="button-google-login"
      >
        Sign in with Google
      </Button>
      {configured === false && (
        <p className="text-center text-xs text-muted-foreground">Google sign-in is not set up yet.</p>
      )}
      {code && ERRORS[code] && (
        <p className="text-center text-sm text-destructive" role="alert">{ERRORS[code]}</p>
      )}
    </div>
  );
}
