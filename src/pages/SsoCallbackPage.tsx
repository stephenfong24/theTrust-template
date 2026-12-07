import { ArrowLeftRight, LoaderCircle } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Button } from "../components/ui/button";
import { useAuth } from "../hooks/useAuth";
import { redeemSsoCallback } from "../services/ssoService";

export function SsoCallbackPage() {
  const { completeSsoLogin, logout, status } = useAuth();
  const navigate = useNavigate();
  const completion = useRef<Promise<void> | null>(null);
  const [failed, setFailed] = useState(false);
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    // Keep the same redemption and session save through StrictMode's effect replay.
    completion.current ??= redeemSsoCallback().then(completeSsoLogin);
    let active = true;
    completion.current.then(
      () => { if (active) navigate("/dashboard", { replace: true }); },
      () => { if (active) setFailed(true); }
    );
    return () => { active = false; };
  }, [completeSsoLogin, navigate]);

  useEffect(() => {
    if (failed) return;

    const timer = window.setTimeout(() => setSlow(true), 5_000);
    return () => window.clearTimeout(timer);
  }, [failed]);

  return (
    <main className="flex min-h-screen items-center justify-center bg-white p-4">
      <div className="flex max-w-sm flex-col items-center gap-3 text-center">
        {failed ? (
          <>
            <p role="alert" className="text-sm text-textPrimary">
              Unable to complete platform switching. Please sign in to theTrust again.
            </p>
            <Button asChild>
              <Link to="/login" replace onClick={status === "authenticated" || status === "tampered" ? logout : undefined}>
                Back to Login
              </Link>
            </Button>
          </>
        ) : (
          <>
            <div className="flex h-14 w-14 items-center justify-center rounded-full bg-soft text-ink">
              <ArrowLeftRight aria-hidden="true" className="h-6 w-6" />
            </div>
            <h1 className="text-2xl font-semibold text-textPrimary">Switching to theTrust</h1>
            <p className="text-sm text-textSecondary">Securely connecting your account. Please wait...</p>
            <p role="status" className="mt-3 flex items-center gap-2 text-sm font-medium text-textPrimary">
              <LoaderCircle aria-hidden="true" className="h-5 w-5 animate-spin text-brandGold motion-reduce:animate-none" />
              {slow ? "Still connecting. Please wait..." : "Verifying your session"}
            </p>
          </>
        )}
      </div>
    </main>
  );
}
