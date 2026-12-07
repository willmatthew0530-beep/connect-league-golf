import { ShieldCheck } from "lucide-react";
import { Card, EmptyState } from "@/components/ui";
import { getViewer } from "@/lib/data/league";

export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  const viewer = await getViewer();
  if (!viewer?.isAdmin) {
    return (
      <Card className="mt-2">
        <EmptyState icon={<ShieldCheck className="size-5" />} title="Admins only">This area is for the league commissioner.</EmptyState>
      </Card>
    );
  }
  return children;
}
