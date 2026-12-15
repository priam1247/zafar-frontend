import Link from "next/link";
import { PhoneShell } from "@/components/PhoneShell";
import { HeroHeader } from "@/components/HeroHeader";

export default function NotFoundPage() {
  return (
    <PhoneShell>
      <HeroHeader short backHref="/" backLabel="Back to sign in" />
      <section className="panel anim">
        <div className="success">
          <p className="eyebrow">404 · Page not found</p>
          <h1 className="h2">That page isn&apos;t on this shelf</h1>
          <p className="sub">
            Head back to Study Malawi to browse MSCE, JCE, and PSLC past papers,
            marking keys, books, and notes.
          </p>
          <div className="btn-row" style={{ width: "100%" }}>
            <Link href="/books" className="btn btn-primary">
              Open Library
            </Link>
            <Link href="/login" className="btn btn-outline">
              Back to Login
            </Link>
          </div>
        </div>
      </section>
    </PhoneShell>
  );
}
