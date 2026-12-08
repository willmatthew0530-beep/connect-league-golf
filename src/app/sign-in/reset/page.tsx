import { ResetForm } from "./reset-form";

export const metadata = { title: "Reset password" };

export default function ResetPasswordPage() {
  return (
    <div className="flex flex-1 flex-col bg-forest-900">
      <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center px-6 py-12">
        <div className="mb-8 text-center">
          <span className="mx-auto flex size-14 items-center justify-center rounded-full border border-gold-500/60 font-display text-2xl text-gold-500">C</span>
          <h1 className="mt-4 font-display text-3xl text-white">Reset your password</h1>
        </div>
        <div className="rounded-2xl bg-white p-6 shadow-xl">
          <ResetForm />
        </div>
      </div>
    </div>
  );
}
