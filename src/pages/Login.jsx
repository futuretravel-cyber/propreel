import React, { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { appParams } from "@/lib/app-params";
import { loginWithMfa } from "@/lib/authMfa";
import { signInWithProvider } from "@/lib/authMfaFlow";
import MfaFlow from "@/components/MfaFlow";
import { CodeField, MfaScreen, useAppInfo, useCooldown } from "@/components/MfaParts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LogIn, Mail, Lock, Loader2 } from "lucide-react";
import AuthLayout from "@/components/AuthLayout";
import GoogleIcon from "@/components/GoogleIcon";
import { safeReturnTo } from "@/lib/authReturnTo";

// The server holds each new code to an address for a minute, doubling per send, up to the code's 10 minutes.
const FIRST_RESEND_SECONDS = 60;
const INVALID_CODE = "That code didn't work. Check it, or get a new one.";
const TOO_MANY_ATTEMPTS = "Too many attempts. Wait a minute and try again.";
const CODE_REFUSED = "This email can't sign in with a code. Use single sign-on if your organization has it, or contact the app admin.";

function codeFailure(err, fallback) {
  if (err.status === 429) return TOO_MANY_ATTEMPTS;
  if (err.status === 403) return CODE_REFUSED;
  return fallback;
}

function formatWait(seconds) {
  return seconds >= 60 ? `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}` : `${seconds}s`;
}

// Sign-in with a one-time email code, and the access request a private app asks for: no SDK method covers them.
async function post(path, body) {
  if (!/^[a-f0-9]{24}$/i.test(appParams.appId)) throw new Error("Invalid app ID");
  const response = await fetch(`/api/apps/${appParams.appId}/${path}`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(result.error?.message || result.detail || "Something went wrong. Try again.");
    error.status = response.status;
    throw error;
  }
  return result;
}

export default function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [mfaChallenge, setMfaChallenge] = useState(null);
  const [codeSent, setCodeSent] = useState(false);
  const [codeResent, setCodeResent] = useState(false);
  // With email codes on, the page asks for an email and sends a code; the password form is a fallback.
  const [usePassword, setUsePassword] = useState(false);
  const [code, setCode] = useState("");
  const [sending, setSending] = useState(false);
  const [cooldown, setCooldown] = useCooldown();
  const sendsTo = useRef({});
  const [accessRequested, setAccessRequested] = useState(false);
  // Kept once the code is spent, so a failed access request retries only the request.
  const [confirmationToken, setConfirmationToken] = useState(null);
  const appInfo = useAppInfo();
  const authConfig = appInfo?.auth_config;
  // Offered when the app has email-code sign-in on, or when its settings failed to load: the server
  // refuses a method the app turned off, and a page with no way to ask for a code would strand its users.
  const emailCodeEnabled = authConfig ? authConfig.enable_email_code_login : true;
  // With passwords off, the code flow is the only sign-up: no password links.
  const passwordEnabled = authConfig ? authConfig.enable_username_password : true;
  // Post-login destination (e.g. the MCP OAuth consent page sends users here
  // with returnTo so the grant flow can resume). Same-origin paths only.
  const returnTo = safeReturnTo();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const result = await loginWithMfa(email, password);
      if (result.mfa_required) {
        setMfaChallenge(result);
        return;
      }
      window.location.href = returnTo;
    } catch (err) {
      setError(err.message || "Invalid email or password");
    } finally {
      setLoading(false);
    }
  };

  const sendCode = async (e) => {
    e?.preventDefault();
    if (!email) {
      setError("Enter your email to get a sign-in code");
      return;
    }
    setError("");
    setCodeResent(false);
    setSending(true);
    try {
      await post("auth/email-codes", { email });
      setConfirmationToken(null);
      setCode("");
      setCodeResent(codeSent);
      setCodeSent(true);
      const sends = sendsTo.current[email] || 0;
      sendsTo.current[email] = sends + 1;
      setCooldown(Math.min(FIRST_RESEND_SECONDS * 2 ** sends, 600));
    } catch (err) {
      setError(err.status === 400 ? "We can't send a code to this address. Check it and try again." : codeFailure(err, "We couldn't send the code. Try again."));
    } finally {
      setSending(false);
    }
  };

  const verifyCode = async (value = code) => {
    if (loading || value.length < 6) return;
    setError("");
    setCodeResent(false);
    setLoading(true);
    let token = confirmationToken;
    try {
      if (!token) {
        const result = await post("auth/email-codes/verifications", { email, code: value });
        if (result.mfa_required) {
          setMfaChallenge(result);
          return;
        }
        if (!result.pending_approval) {
          base44.auth.setToken(result.access_token);
          window.location.href = returnTo;
          return;
        }
        token = result.confirmation_token;
        setConfirmationToken(token);
      }
      await post("access-requests", { confirmation_token: token });
      setAccessRequested(true);
    } catch (err) {
      if (token) setError("Something went wrong. Try again.");
      else setError(err.status === 400 ? INVALID_CODE : codeFailure(err, "Something went wrong. Try again."));
    } finally {
      setLoading(false);
    }
  };

  const backToLogin = () => {
    setError("");
    setCodeSent(false);
    setCodeResent(false);
    setAccessRequested(false);
  };

  const handleGoogle = async () => {
    try { await signInWithProvider("google", returnTo); }
    catch (err) { setError(err.message || 'Unable to sign in with Google'); }
  };

  // Until the settings arrive, no form: the wrong one would flash first.
  if (!appInfo) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" aria-label="Loading" />
      </div>
    );
  }

  // The second sign-in step (authenticator app or text message) replaces the whole page.
  if (mfaChallenge) return <MfaScreen><MfaFlow challenge={mfaChallenge} returnTo={returnTo} /></MfaScreen>;

  if (accessRequested) {
    return (
      <AuthLayout icon={Mail} title="Access requested" subtitle={<>We'll email <bdi className="break-words">{email}</bdi> when the app owner approves it.</>}>
        <button type="button" onClick={backToLogin} className="block w-full text-center text-sm text-primary font-medium hover:underline">
          Back to sign in
        </button>
      </AuthLayout>
    );
  }

  if (codeSent) {
    return (
      <AuthLayout icon={Mail} title="Check your email" subtitle={<>Enter the 6-digit code we sent to <bdi className="break-words">{email}</bdi>.</>}>
        {error && (
          <div className="mb-4 p-3 rounded-lg bg-destructive/10 text-destructive text-sm">
            {error}
          </div>
        )}
        <div className="space-y-4 session-record-block">
          <CodeField id="login-code" value={code} onChange={setCode} onComplete={verifyCode} />
          <Button className="w-full h-12 font-medium" disabled={loading || code.length < 6} onClick={() => verifyCode()}>
            {loading && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
            {loading ? "Signing in..." : "Sign in"}
          </Button>
          <div className="space-y-1 text-center text-sm text-muted-foreground">
            <p>
              Didn't get the code?{" "}
              {cooldown > 0 ? (
                <span>Send a new code in {formatWait(cooldown)}</span>
              ) : (
                <button type="button" disabled={sending} onClick={sendCode} className="font-semibold text-foreground hover:underline disabled:opacity-50">
                  Send a new code
                </button>
              )}
            </p>
            <p role="status">{codeResent && "We sent a new code. It can take a minute to arrive."}</p>
          </div>
          <button type="button" onClick={backToLogin} className="block w-full text-center text-sm text-primary font-medium hover:underline">
            Use a different email
          </button>
          {passwordEnabled && (
            <button type="button" onClick={() => { backToLogin(); setUsePassword(true); }} className="block w-full text-center text-sm text-primary font-medium hover:underline">
              Sign in with a password
            </button>
          )}
        </div>
      </AuthLayout>
    );
  }

  if (emailCodeEnabled && !usePassword) {
    return (
      <AuthLayout
        icon={LogIn}
        title="Welcome"
        subtitle="Sign in or create your account"
        footer={
          passwordEnabled && (
            <>
              Don't have an account?{" "}
              <Link
                to={"/register" + (returnTo !== "/" ? "?returnTo=" + encodeURIComponent(returnTo) : "")}
                className="text-primary font-medium hover:underline"
              >
                Create one
              </Link>
            </>
          )
        }
      >
        {authConfig?.enable_google_login && (
          <>
            <Button
              variant="outline"
              className="w-full h-12 text-sm font-medium mb-6"
              onClick={handleGoogle}
            >
              <GoogleIcon className="w-5 h-5 mr-2" />
              Continue with Google
            </Button>

            <div className="relative mb-6">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-border" />
              </div>
              <div className="relative flex justify-center text-xs uppercase">
                <span className="bg-card px-3 text-muted-foreground">or</span>
              </div>
            </div>
          </>
        )}

        {error && (
          <div className="mb-4 p-3 rounded-lg bg-destructive/10 text-destructive text-sm">
            {error}
          </div>
        )}

        <form onSubmit={sendCode} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="email">Email</Label>
            <div className="relative">
              <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" aria-hidden="true" />
              <Input
                id="email"
                type="email"
                autoComplete="username email"
                autoFocus
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="pl-10 h-12"
                required
              />
            </div>
          </div>
          <Button type="submit" className="w-full h-12 font-medium" disabled={sending}>
            {sending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
            Continue
          </Button>
          <p className="text-center text-sm text-muted-foreground">
            We'll email you a 6-digit code to sign in or create your account. No password needed.
          </p>
          {passwordEnabled && (
            <button type="button" onClick={() => { setError(""); setUsePassword(true); }} className="block w-full text-center text-sm text-primary font-medium hover:underline">
              Sign in with a password
            </button>
          )}
        </form>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      icon={LogIn}
      title="Welcome back"
      subtitle="Log in to your account"
      footer={
        <>
          Don't have an account?{" "}
          <Link
            to={"/register" + (returnTo !== "/" ? "?returnTo=" + encodeURIComponent(returnTo) : "")}
            className="text-primary font-medium hover:underline"
          >
            Create one
          </Link>
        </>
      }
    >
      <Button
        variant="outline"
        className="w-full h-12 text-sm font-medium mb-6"
        onClick={handleGoogle}
      >
        <GoogleIcon className="w-5 h-5 mr-2" />
        Continue with Google
      </Button>

      <div className="relative mb-6">
        <div className="absolute inset-0 flex items-center">
          <div className="w-full border-t border-border" />
        </div>
        <div className="relative flex justify-center text-xs uppercase">
          <span className="bg-card px-3 text-muted-foreground">or</span>
        </div>
      </div>

      {error && (
        <div className="mb-4 p-3 rounded-lg bg-destructive/10 text-destructive text-sm">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="email">Email</Label>
          <div className="relative">
            <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" aria-hidden="true" />
            <Input
              id="email"
              type="email"
              autoComplete="email"
              autoFocus
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="pl-10 h-12"
              required
            />
          </div>
        </div>
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label htmlFor="password">Password</Label>
            <Link to="/forgot-password" className="text-xs text-primary hover:underline">
              Forgot password?
            </Link>
          </div>
          <div className="relative">
            <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" aria-hidden="true" />
            <Input
              id="password"
              type="password"
              autoComplete="current-password"
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="pl-10 h-12"
              required
            />
          </div>
        </div>
        <Button type="submit" className="w-full h-12 font-medium" disabled={loading}>
          {loading ? (
            <>
              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              Logging in...
            </>
          ) : (
            "Log in"
          )}
        </Button>
        {emailCodeEnabled && (
          <button type="button" onClick={() => { setError(""); setUsePassword(false); }} className="block w-full text-center text-sm text-primary font-medium hover:underline">
            Email me a sign-in code instead
          </button>
        )}
      </form>
    </AuthLayout>
  );
}
