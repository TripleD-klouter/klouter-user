import { DashboardStats } from "@/components/DashboardStats";
import { useQuery } from "@tanstack/react-query";
import { useUser } from "@clerk/clerk-react";

export default function Dashboard() {
  const { user } = useUser();
  
  // Fetch user profile to test authenticated API calls
  const { data: userProfile, isLoading: profileLoading, error } = useQuery<{ user: { email: string } }, Error>({
    queryKey: ['/api/user/profile'],
    enabled: !!user?.id,
  });
  
  // REAL dashboard data instead of mocks
  const { data: dashboardData, isLoading: statsLoading } = useQuery({
    queryKey: ['/api/dashboard/stats'],
    enabled: !!user?.id,
  });
  
  const hasError = !!error;
  
  // FIXED: Use real data or provide clean empty state (no mock data)
  const stats = dashboardData || {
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
        
        {/* Test authenticated API call */}
        {profileLoading && (
          <div className="mt-4 p-4 bg-muted rounded-lg">
            <p className="text-sm text-muted-foreground">Loading user profile...</p>
          </div>
        )}
        
        {hasError && (
          <div className="mt-4 p-4 bg-destructive/10 border border-destructive/20 rounded-lg">
            <p className="text-sm text-destructive">Auth Test: Failed to load profile</p>
          </div>
        )}
        
        {userProfile && (
          <div className="mt-4 p-4 bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 rounded-lg">
            <p className="text-sm text-green-700 dark:text-green-300">
              ✅ Authentication working! Profile loaded for user: {userProfile.user.email || 'User authenticated'}
            </p>
          </div>
        )}
        
        {statsLoading && (
          <div className="mt-4 p-4 bg-muted rounded-lg">
            <p className="text-sm text-muted-foreground">Loading dashboard data...</p>
          </div>
        )}
      </div>
      <DashboardStats stats={stats} />
    </div>
  );
}