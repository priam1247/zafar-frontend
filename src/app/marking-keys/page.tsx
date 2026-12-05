import type { Metadata } from "next";
import { ShelfScreen } from "@/components/ShelfScreen";

export const metadata: Metadata = {
  title: "Marking Keys",
};

export default function MarkingKeysPage() {
  return <ShelfScreen variant="marking_keys" />;
}
