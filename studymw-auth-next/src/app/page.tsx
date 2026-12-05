import { LoginView } from "@/components/views/LoginView";

/**
 * Opening the app shows the Login screen directly — like opening the original
 * single-file preview without a hash. `/login`, `/signup` and `/verify` are
 * the deep-linkable equivalents of the original `#/…` hash routes.
 */
export default function Home() {
  return <LoginView />;
}
