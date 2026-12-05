import { PhoneShell } from "@/components/PhoneShell";
import { AuthScreen } from "@/components/AuthScreen";

/**
 * Domain root (`/`): renders the Login screen directly as static HTML instead
 * of `redirect("/login")`, so crawlers, WhatsApp/social link previews, no-JS
 * browsers, and cold mobile connections get a real 200 Login page immediately
 * (logged-in learners are forwarded straight to `/books` by `AuthScreen`).
 */
export default function IndexPage() {
  return (
    <PhoneShell>
      <AuthScreen mode="login" />
    </PhoneShell>
  );
}
