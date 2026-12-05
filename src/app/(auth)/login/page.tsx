import type { Metadata } from "next";
import { PhoneShell } from "@/components/PhoneShell";
import { AuthScreen } from "@/components/AuthScreen";

export const metadata: Metadata = {
  title: "Login",
};

export default function LoginPage() {
  return (
    <PhoneShell>
      <AuthScreen mode="login" />
    </PhoneShell>
  );
}
