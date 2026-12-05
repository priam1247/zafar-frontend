import type { Metadata } from "next";
import { ShelfScreen } from "@/components/ShelfScreen";

export const metadata: Metadata = {
  title: "Books",
};

export default function BooksPage() {
  return <ShelfScreen variant="books" />;
}
