"use client";

import { useState } from "react";
import { AuthScreen } from "@/components/AuthScreen";
import { PhoneShell } from "@/components/PhoneShell";
import { PreviewNav } from "@/components/PreviewNav";
import { SuccessScreen, type SuccessResult } from "@/components/SuccessScreen";

/** The Sign Up screen. Rendered at `/signup`. */
export function SignupView() {
  const [result, setResult] = useState<SuccessResult | null>(null);

  return (
    <>
      <PreviewNav />
      <PhoneShell>
        {result ? (
          <SuccessScreen
            title={result.title}
            detail={result.detail}
            onBack={() => setResult(null)}
          />
        ) : (
          <AuthScreen mode="signup" onSuccess={setResult} />
        )}
      </PhoneShell>
    </>
  );
}
