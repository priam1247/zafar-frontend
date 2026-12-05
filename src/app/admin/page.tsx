import type { Metadata } from "next";
import { AdminScreen } from "@/components/AdminScreen";

export const metadata: Metadata = {
  title: "Admin Portal",
  robots: { index: false, follow: false },
};

export default function AdminPage() {
  return <AdminScreen />;
}
