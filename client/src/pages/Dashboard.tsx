import { DashboardStats } from "@/components/DashboardStats";
import { BatchStatusTracker } from "@/components/BatchStatusTracker";
import { SetupChecklist } from "@/components/SetupChecklist";
import { useQuery } from "@tanstack/react-query";
import { useUser } from "@clerk/clerk-react";

export default function Dashboard() {
  const { user } = useUser();
  
  // REAL dashboard data instead of mocks
  const { data: dashboardData, isLoading: statsLoading } = useQuery({
    queryKey: ['/api/dashboard/stats'],
    enabled: !!user?.id,
  });
  
  // Use real data or provide clean empty state (no mock data)
  const stats = (dashboardData as any) || {
    totalAccounts: 0,
    scheduledPosts: 0,
    totalEngagement: 0,
    monthlyGrowth: 0,
    recentPosts: [],
    platformStats: [],
  };

  return (
    <div className="p-6">
      <div className="mb-6">
        <h1 className="text-3xl font-bold">Dashboard</h1>
        <p className="text-muted-foreground">
          Welcome back{user?.emailAddresses[0]?.emailAddress ? `, ${user.emailAddresses[0].emailAddress}` : ''}! Here's your social media overview.
        </p>
      </div>
      
      <div className="mb-6">
        <SetupChecklist />
      </div>
      
      <div className="mb-6">
        <BatchStatusTracker />
      </div>
      
      {statsLoading ? (
        <div className="p-4 bg-muted rounded-lg">
          <p className="text-sm text-muted-foreground">Loading dashboard data...</p>
        </div>
      ) : (
        <DashboardStats stats={stats} />
      )}
    </div>
  );
}