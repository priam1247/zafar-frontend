import type { Metadata } from "next";
import { ShelfScreen } from "@/components/ShelfScreen";

export const metadata: Metadata = {
  title: "Primary Papers",
};

export default function PrimaryPapersPage() {
  return <ShelfScreen variant="primary" />;
}
