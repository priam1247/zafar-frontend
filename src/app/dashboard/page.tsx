import type { Metadata } from "next";
import { ShelfScreen } from "@/components/ShelfScreen";

export const metadata: Metadata = {
  title: "Past Papers",
};

export default function DashboardPapersPage() {
  return <ShelfScreen variant="papers" />;
}
