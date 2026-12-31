"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { PhoneShell } from "@/components/PhoneShell";
import { VerifyScreen } from "@/components/VerifyScreen";
import { SuccessScreen, type SuccessResult } from "@/components/SuccessScreen";
import { clearPendingAuth, getPendingEmail } from "@/lib/pending-auth";
import { usePreviewHref } from "@/lib/navigation";

export default function VerifyPage() {
  const router = useRouter();
  const withPreview = usePreviewHref();
  const [result, setResult] = useState<SuccessResult | null>(null);

  return (
    <PhoneShell>
      {result ? (
        <SuccessScreen
          title={result.title}
          detail={result.detail}
          ctaLabel={result.ctaLabel ?? "Continue to Login"}
          onAction={() => {
            const email = getPendingEmail();
            clearPendingAuth();
            router.push(
              withPreview(
                email
                  ? `/login?email=${encodeURIComponent(email)}&verified=1`
                  : "/login?verified=1",
              ),
            );
          }}
        />
      ) : (
        <VerifyScreen onVerified={setResult} />
      )}
    </PhoneShell>
  );
}
