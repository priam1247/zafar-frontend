"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { PhoneShell } from "@/components/PhoneShell";
import { PreviewNav } from "@/components/PreviewNav";
import { SuccessScreen, type SuccessResult } from "@/components/SuccessScreen";
import { VerifyScreen } from "@/components/VerifyScreen";

/** The Email Verification screen. Rendered at `/verify`. */
export function VerifyView() {
  const router = useRouter();
  const [result, setResult] = useState<SuccessResult | null>(null);

  return (
    <>
      <PreviewNav />
      <PhoneShell>
        {result ? (
          <SuccessScreen
            title={result.title}
            detail={result.detail}
            onBack={() => {
              setResult(null);
              router.push("/login");
            }}
          />
        ) : (
          <VerifyScreen onVerified={setResult} />
        )}
      </PhoneShell>
    </>
  );
}
