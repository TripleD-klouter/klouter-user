import { DashboardStats } from "@/components/DashboardStats";
import { useQuery } from "@tanstack/react-query";
import { useUser } from "@clerk/clerk-react";

export default function Dashboard() {
  const { user } = useUser();
  
  // Fetch user profile to test authenticated API calls
  const { data: userProfile, isLoading, error } = useQuery<{ user: { email: string } }, Error>({
    queryKey: ['/api/user/profile'],
    enabled: !!user?.id,
  });
  
  const hasError = !!error;
  
  const mockStats = {
    totalAccounts: 8,
    scheduledPosts: 24,
    totalEngagement: 12500,
    monthlyGrowth: 15.7,
    recentPosts: [
      {
        platform: "linkedin" as const,
        content: "Exciting news! We just launched our new product feature that helps businesses streamline their social media workflow...",
        scheduledFor: "Today at 2:00 PM",
        status: "published" as const,
        engagement: {
          likes: 245,
          shares: 32,
          comments: 18,
          views: 1240,
        },
      },
      {
        platform: "twitter" as const,
        content: "Just shipped a major update to our platform! 🚀 Check out the new analytics dashboard and scheduling improvements...",
        scheduledFor: "Yesterday at 10:30 AM",
        status: "published" as const,
        engagement: {
          likes: 156,
          shares: 89,
          comments: 24,
          views: 3200,
        },
      },
      {
        platform: "instagram" as const,
        content: "Behind the scenes at our office! Our team is working hard to bring you the best social media management experience.",
        scheduledFor: "Tomorrow at 9:00 AM",
        status: "scheduled" as const,
      },
      {
        platform: "facebook" as const,
        content: "Thank you to our amazing community for 10K followers! We couldn't have done it without your support and feedback.",
        scheduledFor: "2 hours ago",
        status: "failed" as const,
      },
    ],
    platformStats: [
      {
        platform: "linkedin" as const,
        followers: 5200,
        engagement: 85,
        posts: 12,
      },
      {
        platform: "twitter" as const,
        followers: 8900,
        engagement: 72,
        posts: 18,
      },
      {
        platform: "instagram" as const,
        followers: 12000,
        engagement: 68,
        posts: 8,
      },
      {
        platform: "facebook" as const,
        followers: 10500,
        engagement: 45,
        posts: 6,
      },
    ],
  };

  return (
    <div className="p-6">
      <div className="mb-6">
        <h1 className="text-3xl font-bold">Dashboard</h1>
        <p className="text-muted-foreground">
          Welcome back{user?.emailAddresses[0]?.emailAddress ? `, ${user.emailAddresses[0].emailAddress}` : ''}! Here's your social media overview.
        </p>
        
        {/* Test authenticated API call */}
        {isLoading && (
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
      </div>
      <DashboardStats stats={mockStats} />
    </div>
  );
}