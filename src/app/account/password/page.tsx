import { AuthShell } from "@/components/auth-shell";
import { PasswordForm } from "./password-form";

export const metadata = { title: "Set your password" };

export default async function PasswordPage({ searchParams }: PageProps<"/account/password">) {
  const { welcome } = await searchParams;
  return (
    <AuthShell title="Set your password" footer="You'll use your email and this password to sign in.">
      <PasswordForm welcome={welcome === "1"} />
    </AuthShell>
  );
}
