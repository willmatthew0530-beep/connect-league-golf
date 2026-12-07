import { AuthShell } from "@/components/auth-shell";
import { PasswordForm } from "./password-form";

export const metadata = { title: "Set your password" };

export default function PasswordPage() {
  return (
    <AuthShell title="Set your password" footer="You'll use your email and this password to sign in.">
      <PasswordForm />
    </AuthShell>
  );
}
