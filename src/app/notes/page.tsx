import type { Metadata } from "next";
import { ShelfScreen } from "@/components/ShelfScreen";

export const metadata: Metadata = {
  title: "Study Notes",
};

export default function NotesPage() {
  return <ShelfScreen variant="notes" />;
}
