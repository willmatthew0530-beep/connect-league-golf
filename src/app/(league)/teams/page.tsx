import { redirect } from "next/navigation";

// Teams are listed on the standings page; /teams on its own goes there.
export default function TeamsIndex() {
  redirect("/standings");
}
