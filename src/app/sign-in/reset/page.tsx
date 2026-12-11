import { ResetForm } from "./reset-form";
import { LogoMark } from "@/components/logo";

export const metadata = { title: "Reset password" };

export default function ResetPasswordPage() {
  return (
    <div className="course-lines flex flex-1 flex-col bg-forest-900">
      <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center px-6 py-12">
        <div className="mb-8 text-center">
          <LogoMark className="mx-auto block h-24 w-[4.8rem]" />
          <h1 className="mt-4 font-display text-3xl text-white">Reset your password</h1>
        </div>
        <div className="rounded-2xl bg-white p-6 shadow-xl">
          <ResetForm />
        </div>
      </div>
    </div>
  );
}
