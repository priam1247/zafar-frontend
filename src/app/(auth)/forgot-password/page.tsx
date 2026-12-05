import type { Metadata } from "next";
import { ForgotPasswordScreen } from "@/components/ForgotPasswordScreen";

export const metadata: Metadata = {
  title: "Reset Password",
};

export default function ForgotPasswordPage() {
  return <ForgotPasswordScreen />;
}
