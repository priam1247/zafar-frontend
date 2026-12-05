import { PhoneShell } from "@/components/PhoneShell";

/**
 * Shared layout for `/`, `/login`, `/signup`, `/verify`, `/forgot-password`:
 * centers the `PhoneShell` over the clean neutral canvas.
 */
export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-dvh w-full items-center justify-center sm:p-6">
      {children}
    </div>
  );
}
