import { useEffect } from "react";
import { useRoute, useLocation } from "wouter";
import { useUser } from "@clerk/clerk-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { 
  CheckCircle, 
  Users, 
  Calendar, 
  BarChart3, 
  Settings,
  ArrowRight,
  Sparkles
} from "lucide-react";
import { useQuery } from "@tanstack/react-query";

interface TenantData {
  id: string;
  name: string;
  description?: string;
  tier: string;
}

export default function Welcome() {
  const [match, params] = useRoute("/welcome/:tenantId");
  const [location, setLocation] = useLocation();
  const { user } = useUser();

  const tenantId = params?.tenantId;

  // Get tenant information
  const { data: tenantData, isLoading } = useQuery<{ tenant: TenantData }>({
    queryKey: [`/api/tenants/current`, tenantId],
    enabled: !!tenantId,
  });

  useEffect(() => {
    if (!match || !tenantId) {
      setLocation("/");
    }
  }, [match, tenantId, setLocation]);

  const handleGetStarted = () => {
    // Redirect to main dashboard
    setLocation("/");
  };

  if (!match || isLoading) return null;

  const tenant = tenantData?.tenant;

  const features = [
    {
      icon: Calendar,
      title: "Schedule Posts",
      description: "Plan and schedule your content across all platforms"
    },
    {
      icon: BarChart3,
      title: "Analytics Dashboard",
      description: "Track performance and engagement metrics"
    },
    {
      icon: Users,
      title: "Team Collaboration",
      description: "Work together with your team members"
    },
    {
      icon: Settings,
      title: "Account Management",
      description: "Connect and manage your social media accounts"
    }
  ];

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4">
      <div className="w-full max-w-2xl">
        <Card>
          <CardHeader className="text-center pb-6">
            <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-green-100 dark:bg-green-900">
              <CheckCircle className="h-8 w-8 text-green-600 dark:text-green-400" />
            </div>
            <CardTitle className="text-3xl mb-2">
              Welcome to {tenant?.name || "the team"}, {user?.firstName}!
            </CardTitle>
            <p className="text-muted-foreground text-lg">
              You're now part of the team and ready to start managing social media together
            </p>
            {tenant?.tier && (
              <div className="flex justify-center mt-4">
                <Badge variant="secondary" className="text-sm">
                  <Sparkles className="w-3 h-3 mr-1" />
                  {tenant.tier.charAt(0).toUpperCase() + tenant.tier.slice(1)} Plan
                </Badge>
              </div>
            )}
          </CardHeader>
          
          <CardContent className="space-y-8">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {features.map((feature, index) => (
                <div
                  key={index}
                  className="flex items-start space-x-3 p-4 rounded-lg border hover-elevate"
                >
                  <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10 flex-shrink-0">
                    <feature.icon className="h-5 w-5 text-primary" />
                  </div>
                  <div>
                    <h3 className="font-semibold mb-1">{feature.title}</h3>
                    <p className="text-sm text-muted-foreground">{feature.description}</p>
                  </div>
                </div>
              ))}
            </div>

            <div className="border-t pt-6">
              <div className="text-center space-y-4">
                <h3 className="text-lg font-semibold">Ready to get started?</h3>
                <p className="text-muted-foreground">
                  Explore the dashboard and start collaborating with your team
                </p>
                <Button 
                  onClick={handleGetStarted}
                  size="lg"
                  className="w-full md:w-auto"
                  data-testid="button-get-started"
                >
                  Go to Dashboard
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
              </div>
            </div>

            <div className="bg-muted/50 rounded-lg p-4 text-center">
              <p className="text-sm text-muted-foreground">
                Need help getting started? Check out our{" "}
                <button 
                  className="text-primary hover:underline"
                  onClick={() => setLocation("/settings")}
                >
                  settings page
                </button>{" "}
                or reach out to your team admin for assistance.
              </p>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}