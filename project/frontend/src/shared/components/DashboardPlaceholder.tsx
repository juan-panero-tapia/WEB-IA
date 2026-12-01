import { useAuthStore } from "@/shared/auth.store";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";

export default function DashboardPlaceholder() {
  const user = useAuthStore((s) => s.user);
  return (
    <div className="space-y-4">
      <h2 className="text-2xl font-bold">Dashboard</h2>
      <Card>
        <CardHeader>
          <CardTitle>Welcome, {user?.email}</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-muted-foreground text-sm">
            Sprint 1 complete — authentication is working. Training data and dashboards coming in Sprint 3+.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
