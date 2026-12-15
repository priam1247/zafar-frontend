import type { Metadata } from "next";
import { PhoneShell } from "@/components/PhoneShell";
import { ForgotPasswordScreen } from "@/components/ForgotPasswordScreen";

export const metadata: Metadata = {
  title: "Reset Password",
};

export default function ForgotPasswordPage() {
  return (
    <PhoneShell>
      <ForgotPasswordScreen />
    </PhoneShell>
  );
}
