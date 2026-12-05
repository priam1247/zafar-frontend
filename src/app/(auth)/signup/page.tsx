import type { Metadata } from "next";
import { PhoneShell } from "@/components/PhoneShell";
import { AuthScreen } from "@/components/AuthScreen";

export const metadata: Metadata = {
  title: "Sign Up",
};

export default function SignUpPage() {
  return (
    <PhoneShell>
      <AuthScreen mode="signup" />
    </PhoneShell>
  );
}
