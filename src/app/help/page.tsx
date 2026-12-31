import type { Metadata } from "next";
import { HelpScreen } from "@/components/HelpScreen";

export const metadata: Metadata = {
  title: "Help & FAQ",
};

export default function HelpPage() {
  return <HelpScreen />;
}
