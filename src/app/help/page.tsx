import type { Metadata } from "next";
import { HelpScreen } from "@/components/HelpScreen";

export const metadata: Metadata = {
  title: "Help & Requests",
};

export default function HelpPage() {
  return <HelpScreen />;
}
