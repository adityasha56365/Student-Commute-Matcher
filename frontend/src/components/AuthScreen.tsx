import { useState } from "react";
import type { ConfirmationResult } from "firebase/auth";
import {
  authenticateWithGoogle,
  isFirebaseConfigured,
  startPhoneOtp,
  verifyPhoneOtp,
} from "../lib/firebase";

interface AuthScreenProps {
  onAuthenticate: (method: "google" | "phone", identifier?: string) => Promise<void> | void;
  /** Dev-only escape hatch. Undefined in production builds. */
  onDevLogin?: () => void;
}

const DEV_UNLOCK_CLICKS = 8;

function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.55-.2-2.27H12v4.3h6.45a5.52 5.52 0 0 1-2.39 3.62v3.01h3.87c2.26-2.08 3.56-5.15 3.56-8.66Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3.01c-1.07.72-2.44 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.96H1.28v3.1A12 12 0 0 0 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.27A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.56.38-2.27v-3.1H1.28A12 12 0 0 0 0 12c0 1.94.46 3.77 1.28 5.37l4-3.1Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.77c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.63l4 3.1C6.23 6.88 8.88 4.77 12 4.77Z"
      />
    </svg>
  );
}

function PhoneIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="6" y="2" width="12" height="20" rx="2.5" />
      <path d="M10 18h4" />
    </svg>
  );
}

function ShieldIcon() {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 22s8-3.5 8-10V5l-8-3-8 3v7c0 6.5 8 10 8 10Z" />
      <path d="m9 12 2 2 4-5" />
    </svg>
  );
}

function ArrowLeftIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M19 12H5M12 19l-7-7 7-7" />
    </svg>
  );
}

function DynamicCommuteScene() {
  return (
    <div className="auth-scene" aria-hidden="true">
      <div className="auth-scene-grid" />

      {/* Top status bar inside visual */}
      <div className="auth-scene-hud">
        <div className="hud-pill">
          <span className="hud-dot" />
          <span>LIVE CAMPUS CORRIDOR</span>
        </div>
        <div className="hud-metrics">
          <span>36 commuters</span>
          <span className="hud-sep" />
          <span>12 shared vehicles</span>
        </div>
      </div>

      {/* Animated SVG Transit Network */}
      <svg
        className="auth-transit-svg"
        viewBox="0 0 800 420"
        preserveAspectRatio="xMidYMid slice"
      >
        <defs>
          <linearGradient id="corridorGlow" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#0b6b4f" stopOpacity="0.15" />
            <stop offset="50%" stopColor="#bed55b" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#0b6b4f" stopOpacity="0.15" />
          </linearGradient>
        </defs>

        {/* Subtle city blocks */}
        <rect x="44" y="54" width="118" height="72" rx="10" className="map-block" />
        <rect x="195" y="42" width="142" height="58" rx="10" className="map-block" />
        <rect x="428" y="46" width="150" height="66" rx="10" className="map-block" />
        <rect x="615" y="52" width="136" height="84" rx="10" className="map-block" />
        <rect x="66" y="276" width="148" height="82" rx="10" className="map-block" />
        <rect x="276" y="286" width="166" height="72" rx="10" className="map-block" />
        <rect x="520" y="268" width="194" height="86" rx="10" className="map-block" />

        {/* Secondary roads */}
        <path className="scene-road-minor" d="M 180 0 L 180 420" />
        <path className="scene-road-minor" d="M 412 0 L 412 420" />
        <path className="scene-road-minor" d="M 604 0 L 604 420" />

        {/* Main Corridor 1 (Upper Express Avenue) */}
        <path
          id="lane-upper"
          className="scene-road-casing"
          d="M -40 164 C 150 164, 240 122, 412 122 C 565 122, 650 156, 840 156"
        />
        <path
          id="lane-upper-rev"
          fill="none"
          stroke="none"
          d="M 840 146 C 650 146, 565 112, 412 112 C 240 112, 150 154, -40 154"
        />
        <path
          className="scene-road-surface"
          d="M -40 164 C 150 164, 240 122, 412 122 C 565 122, 650 156, 840 156"
        />
        <path
          className="scene-road-dash"
          d="M -40 164 C 150 164, 240 122, 412 122 C 565 122, 650 156, 840 156"
        />

        {/* Main Corridor 2 (Campus Transit Boulevard) */}
        <path
          id="lane-lower"
          className="scene-road-casing"
          d="M -40 242 C 165 242, 260 214, 425 214 C 580 214, 665 236, 840 236"
        />
        <path
          id="lane-lower-rev"
          fill="none"
          stroke="none"
          d="M 840 226 C 665 226, 580 204, 425 204 C 260 204, 165 232, -40 232"
        />
        <path
          className="scene-road-surface"
          d="M -40 242 C 165 242, 260 214, 425 214 C 580 214, 665 236, 840 236"
        />
        <path
          className="scene-road-dash"
          d="M -40 242 C 165 242, 260 214, 425 214 C 580 214, 665 236, 840 236"
        />

        {/* Highlighted matched route overlap */}
        <path
          className="scene-overlap-glow"
          d="M 180 152 C 260 132, 330 122, 412 122 C 510 122, 575 136, 648 148"
        />

        {/* Pickup & Campus Nodes */}
        <g className="scene-node" transform="translate(180, 152)">
          <circle r="11" className="node-pulse" />
          <circle r="6" className="node-core-origin" />
        </g>
        <g className="scene-node" transform="translate(412, 214)">
          <circle r="11" className="node-pulse delay" />
          <circle r="6" className="node-core-mid" />
        </g>
        <g className="scene-node" transform="translate(648, 148)">
          <circle r="13" className="node-pulse" />
          <circle r="7" className="node-core-campus" />
        </g>

        {/* Moving Shuttle Bus 1 (Left to Right on Lower Boulevard) */}
        <g className="moving-vehicle bus-1">
          <animateMotion dur="13s" begin="-3s" repeatCount="indefinite" rotate="auto">
            <mpath href="#lane-lower" />
          </animateMotion>
          <g transform="translate(-26, -12)">
            <rect width="52" height="22" rx="6" fill="#0b6b4f" stroke="#ffffff" strokeWidth="2" />
            <rect x="6" y="4" width="9" height="7" rx="1.5" fill="#e5f1ec" />
            <rect x="18" y="4" width="9" height="7" rx="1.5" fill="#e5f1ec" />
            <rect x="30" y="4" width="9" height="7" rx="1.5" fill="#e5f1ec" />
            <rect x="42" y="4" width="5" height="9" rx="1.5" fill="#bed55b" />
            <circle cx="12" cy="22" r="3.5" fill="#15231d" stroke="#ffffff" strokeWidth="1.2" />
            <circle cx="40" cy="22" r="3.5" fill="#15231d" stroke="#ffffff" strokeWidth="1.2" />
          </g>
        </g>

        {/* Moving Carpool Sedan 1 (Left to Right on Upper Avenue) */}
        <g className="moving-vehicle car-1">
          <animateMotion dur="9.5s" begin="-1.5s" repeatCount="indefinite" rotate="auto">
            <mpath href="#lane-upper" />
          </animateMotion>
          <g transform="translate(-18, -10)">
            <path
              d="M 4 10 L 8 3 C 9 1.5 11 1 13 1 L 23 1 C 25 1 27 1.8 28.5 3.5 L 33 10 Z"
              fill="#15231d"
            />
            <rect x="1" y="9" width="35" height="10" rx="4" fill="#15231d" stroke="#ffffff" strokeWidth="1.8" />
            <rect x="9" y="3.2" width="8" height="5" rx="1" fill="#e5f1ec" />
            <rect x="19" y="3.2" width="7" height="5" rx="1" fill="#e5f1ec" />
            <circle cx="9" cy="19" r="3" fill="#15231d" stroke="#ffffff" strokeWidth="1.2" />
            <circle cx="28" cy="19" r="3" fill="#15231d" stroke="#ffffff" strokeWidth="1.2" />
            <circle cx="33" cy="13" r="1.5" fill="#bed55b" />
          </g>
        </g>

        {/* Moving Carpool Sedan 2 (Right to Left on Upper Avenue) */}
        <g className="moving-vehicle car-2">
          <animateMotion dur="11s" begin="-4s" repeatCount="indefinite" rotate="0">
            <mpath href="#lane-upper-rev" />
          </animateMotion>
          <g transform="translate(-18, -10)">
            <path
              d="M 4 10 L 8 3 C 9 1.5 11 1 13 1 L 23 1 C 25 1 27 1.8 28.5 3.5 L 33 10 Z"
              fill="#e9a84c"
            />
            <rect x="1" y="9" width="35" height="10" rx="4" fill="#e9a84c" stroke="#ffffff" strokeWidth="1.8" />
            <rect x="9" y="3.2" width="8" height="5" rx="1" fill="#ffffff" />
            <rect x="19" y="3.2" width="7" height="5" rx="1" fill="#ffffff" />
            <circle cx="9" cy="19" r="3" fill="#15231d" stroke="#ffffff" strokeWidth="1.2" />
            <circle cx="28" cy="19" r="3" fill="#15231d" stroke="#ffffff" strokeWidth="1.2" />
          </g>
        </g>

        {/* Moving Shuttle Bus 2 (Right to Left on Lower Boulevard) */}
        <g className="moving-vehicle bus-2">
          <animateMotion dur="15s" begin="-7s" repeatCount="indefinite" rotate="0">
            <mpath href="#lane-lower-rev" />
          </animateMotion>
          <g transform="translate(-26, -12)">
            <rect width="52" height="22" rx="6" fill="#5d8fa3" stroke="#ffffff" strokeWidth="2" />
            <rect x="6" y="4" width="9" height="7" rx="1.5" fill="#ffffff" />
            <rect x="18" y="4" width="9" height="7" rx="1.5" fill="#ffffff" />
            <rect x="30" y="4" width="9" height="7" rx="1.5" fill="#ffffff" />
            <rect x="42" y="4" width="5" height="9" rx="1.5" fill="#bed55b" />
            <circle cx="12" cy="22" r="3.5" fill="#15231d" stroke="#ffffff" strokeWidth="1.2" />
            <circle cx="40" cy="22" r="3.5" fill="#15231d" stroke="#ffffff" strokeWidth="1.2" />
          </g>
        </g>

        {/* Moving Compact Car 3 (Left to Right on Lower Boulevard) */}
        <g className="moving-vehicle car-3">
          <animateMotion dur="10.5s" begin="-5.5s" repeatCount="indefinite" rotate="auto">
            <mpath href="#lane-lower" />
          </animateMotion>
          <g transform="translate(-18, -10)">
            <path
              d="M 4 10 L 8 3 C 9 1.5 11 1 13 1 L 23 1 C 25 1 27 1.8 28.5 3.5 L 33 10 Z"
              fill="#07523d"
            />
            <rect x="1" y="9" width="35" height="10" rx="4" fill="#0b6b4f" stroke="#ffffff" strokeWidth="1.8" />
            <rect x="9" y="3.2" width="8" height="5" rx="1" fill="#e5f1ec" />
            <rect x="19" y="3.2" width="7" height="5" rx="1" fill="#e5f1ec" />
            <circle cx="9" cy="19" r="3" fill="#15231d" stroke="#ffffff" strokeWidth="1.2" />
            <circle cx="28" cy="19" r="3" fill="#15231d" stroke="#ffffff" strokeWidth="1.2" />
          </g>
        </g>
      </svg>

      {/* Route Callout Tags */}
      <div className="scene-tag origin">
        <span className="tag-dot origin" />
        <div>
          <strong>North Metro &amp; City Stops</strong>
          <small>En-route pickups</small>
        </div>
      </div>

      <div className="scene-tag campus">
        <span className="tag-dot campus" />
        <div>
          <strong>Campus Main Gate</strong>
          <small>65% fewer vehicles</small>
        </div>
      </div>

      {/* Bottom Floating Summary Strip inside Visual */}
      <div className="scene-summary-bar">
        <div>
          <span>MATCHING ENGINE</span>
          <strong>Route overlap + detour bounds</strong>
        </div>
        <div className="summary-badge">94% avg match</div>
      </div>
    </div>
  );
}

export default function AuthScreen({ onAuthenticate, onDevLogin }: AuthScreenProps) {
  const [logoClicks, setLogoClicks] = useState(0);
  const devUnlocked = logoClicks >= DEV_UNLOCK_CLICKS;
  const [phoneStep, setPhoneStep] = useState(false);
  const [otpStep, setOtpStep] = useState(false);
  const [phoneInput, setPhoneInput] = useState("");
  const [otpInput, setOtpInput] = useState("");
  const [confirmation, setConfirmation] = useState<ConfirmationResult | null>(null);
  const [phoneError, setPhoneError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleLogoClick = () => {
    if (!onDevLogin) return;
    setLogoClicks((count) => Math.min(count + 1, DEV_UNLOCK_CLICKS));
  };

  const handleGoogleSignIn = async () => {
    setPhoneError("");
    setLoading(true);
    try {
      const token = await authenticateWithGoogle();
      if (token) {
        await onAuthenticate("google");
      }
    } catch (err) {
      setPhoneError(err instanceof Error ? err.message : "Google sign-in failed.");
    } finally {
      setLoading(false);
    }
  };

  const handlePhoneSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const digits = phoneInput.replace(/\D/g, "");
    if (digits.length < 10) {
      setPhoneError("Enter a valid 10-digit mobile number.");
      return;
    }
    const e164 = digits.startsWith("91") && digits.length === 12 ? `+${digits}` : `+91${digits.slice(-10)}`;
    setPhoneError("");
    setLoading(true);
    try {
      const res = await startPhoneOtp(e164, "recaptcha-container");
      if (res.isDevMode) {
        await verifyPhoneOtp(e164, "123456", null);
        await onAuthenticate("phone", e164);
      } else {
        setConfirmation(res.confirmation);
        setOtpStep(true);
      }
    } catch (err) {
      setPhoneError(err instanceof Error ? err.message : "Could not send verification code.");
    } finally {
      setLoading(false);
    }
  };

  const handleOtpVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    const digits = phoneInput.replace(/\D/g, "");
    const e164 = digits.startsWith("91") && digits.length === 12 ? `+${digits}` : `+91${digits.slice(-10)}`;
    if (otpInput.trim().length < 6) {
      setPhoneError("Enter the 6-digit SMS verification code.");
      return;
    }
    setPhoneError("");
    setLoading(true);
    try {
      await verifyPhoneOtp(e164, otpInput.trim(), confirmation);
      await onAuthenticate("phone", e164);
    } catch (err) {
      setPhoneError(err instanceof Error ? err.message : "Invalid verification code.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-page">
      <div id="recaptcha-container" />
      {/* Top Brand Header */}
      <header className="auth-header">
        <button
          type="button"
          className="logo auth-logo-trigger"
          onClick={handleLogoClick}
          aria-label="CommuteX"
        >
          <span className="logo-mark">
            <svg viewBox="0 0 32 32" aria-hidden="true">
              <path d="M7 8c4 0 4 5 8 5s4-5 8-5M7 24c4 0 4-5 8-5s4 5 8 5" />
              <circle cx="7" cy="8" r="2" />
              <circle cx="23" cy="24" r="2" />
            </svg>
          </span>
          <span>
            Commute<span>X</span>
          </span>
        </button>

        <div className="auth-verified-pill">
          <ShieldIcon />
          <span>Campus Commute Network</span>
        </div>
      </header>

      {/* Main Content Grid: Full-page dynamic display + Bottom/Side Auth Controls */}
      <main className="auth-main">
        <section className="auth-hero">
          <div className="auth-copy">
            <p className="eyebrow">SMART STUDENT MOBILITY</p>
            <h1>
              Solving daily campus travel through intelligent shared commutes.
            </h1>
            <p className="auth-subtitle">
              Match with verified students along your exact corridor, respect seat
              and detour limits, and cut gate congestion without chaotic group chats.
            </p>
          </div>

          <DynamicCommuteScene />
        </section>

        {/* Bottom-anchored on mobile, clean card on laptop/desktop */}
        <section className="auth-actions-wrap" aria-label="Sign in options">
          <div className="auth-card">
            {!phoneStep ? (
              <>
                <div className="auth-card-head">
                  <h2>Sign in to CommuteX</h2>
                  <p>Select a sign-in method to access your campus commute dashboard.</p>
                </div>

                <div className="auth-buttons">
                  <button
                    type="button"
                    className="auth-btn auth-btn-google"
                    onClick={handleGoogleSignIn}
                    disabled={loading}
                  >
                    <GoogleMark />
                    <span>{loading ? "Signing in..." : "Continue with Google"}</span>
                  </button>

                  <button
                    type="button"
                    className="auth-btn auth-btn-phone"
                    onClick={() => {
                      setPhoneStep(true);
                      setPhoneError("");
                    }}
                    disabled={loading}
                  >
                    <PhoneIcon />
                    <span>Continue with Phone Number</span>
                  </button>
                </div>

                {onDevLogin && devUnlocked && (
                  <div className="auth-dev-panel">
                    <div className="auth-dev-head">
                      <span className="auth-dev-tag">DEV</span>
                      <span>Local preview unlocked</span>
                    </div>
                    <button type="button" className="auth-btn auth-dev-btn" onClick={onDevLogin}>
                      <span>Enter dev dashboard (skip sign-in)</span>
                    </button>
                  </div>
                )}

                {phoneError && <p className="auth-error">{phoneError}</p>}

                <p className="auth-footnote">
                  {isFirebaseConfigured
                    ? "Secured with Firebase Authentication and verified against the CommuteX student directory."
                    : "Preview mode enabled for local development. Configure VITE_FIREBASE_* keys for production OAuth & SMS."}
                </p>
              </>
            ) : !otpStep ? (
              <form className="auth-phone-form" onSubmit={handlePhoneSubmit} noValidate>
                <div className="auth-phone-head">
                  <button
                    type="button"
                    className="auth-back-btn"
                    onClick={() => {
                      setPhoneStep(false);
                      setPhoneError("");
                    }}
                    aria-label="Back to sign-in options"
                  >
                    <ArrowLeftIcon />
                    <span>Back</span>
                  </button>
                  <span className="auth-preview-tag">
                    {isFirebaseConfigured ? "FIREBASE OTP" : "DEV PREVIEW"}
                  </span>
                </div>

                <div className="auth-card-head">
                  <h2>Continue with Phone Number</h2>
                  <p>
                    {isFirebaseConfigured
                      ? "We'll send a 6-digit verification code via SMS."
                      : "Enter your mobile number to preview the student commute flow."}
                  </p>
                </div>

                <label className="auth-input-group">
                  <span>MOBILE NUMBER</span>
                  <div className="auth-input-row">
                    <span className="auth-country-code">+91</span>
                    <input
                      type="tel"
                      inputMode="numeric"
                      placeholder="98765 43210"
                      value={phoneInput}
                      onChange={(e) => {
                        setPhoneInput(e.target.value);
                        if (phoneError) setPhoneError("");
                      }}
                      autoFocus
                    />
                  </div>
                </label>

                {phoneError && <p className="auth-error">{phoneError}</p>}

                <button type="submit" className="auth-btn auth-btn-primary" disabled={loading}>
                  <span>
                    {loading
                      ? "Connecting..."
                      : isFirebaseConfigured
                      ? "Send Verification Code"
                      : "Enter Commute Dashboard"}
                  </span>
                </button>
              </form>
            ) : (
              <form className="auth-phone-form" onSubmit={handleOtpVerify} noValidate>
                <div className="auth-phone-head">
                  <button
                    type="button"
                    className="auth-back-btn"
                    onClick={() => {
                      setOtpStep(false);
                      setOtpInput("");
                      setPhoneError("");
                    }}
                    aria-label="Back to phone number"
                  >
                    <ArrowLeftIcon />
                    <span>Back</span>
                  </button>
                  <span className="auth-preview-tag">VERIFY SMS</span>
                </div>

                <div className="auth-card-head">
                  <h2>Enter Verification Code</h2>
                  <p>Enter the 6-digit code sent to +91 {phoneInput}.</p>
                </div>

                <label className="auth-input-group">
                  <span>6-DIGIT OTP</span>
                  <div className="auth-input-row">
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      placeholder="123456"
                      value={otpInput}
                      onChange={(e) => {
                        setOtpInput(e.target.value);
                        if (phoneError) setPhoneError("");
                      }}
                      autoFocus
                    />
                  </div>
                </label>

                {phoneError && <p className="auth-error">{phoneError}</p>}

                <button type="submit" className="auth-btn auth-btn-primary" disabled={loading}>
                  <span>{loading ? "Verifying..." : "Verify & Enter Dashboard"}</span>
                </button>
              </form>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
