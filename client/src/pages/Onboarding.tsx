import { OnboardingWizard } from "@/components/OnboardingWizard";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useLocation } from "wouter";
import { useToast } from "@/hooks/use-toast";
import { useUser, useOrganization } from "@clerk/clerk-react";
import { useState } from "react";

export default function Onboarding() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const { user } = useUser();
  const { organization } = useOrganization();
  const [isCompleting, setIsCompleting] = useState(false);
  
  // Check if user has a current tenant
  const { data: tenantData, isLoading: tenantLoading } = useQuery({
    queryKey: ['/api/tenants/current'],
    enabled: !!user?.id,
  });

  const tenant = (tenantData as any)?.tenant;
  
  // Create tenant if user doesn't have one
  const createTenantMutation = useMutation({
    mutationFn: async () => {
      const orgName = organization?.name || user?.fullName || 'My Company';
      const tenantData = {
        name: orgName,
      };
      
      const tenantResponse = await apiRequest('POST', '/api/tenants', tenantData);
      const newTenant = await tenantResponse.json();
      return newTenant;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/tenants/current'] });
    },
    onError: (error: any) => {
      console.error("Tenant creation failed:", error);
      toast({
        title: "Setup Failed",
        description: "There was an error creating your workspace. Please try again.",
        variant: "destructive",
      });
    }
  });

  // If no tenant exists, create one
  if (!tenantLoading && !tenant && !createTenantMutation.isPending) {
    createTenantMutation.mutate();
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto mb-4"></div>
          <p className="text-muted-foreground">Creating your workspace...</p>
        </div>
      </div>
    );
  }

  const handleComplete = async () => {
    setIsCompleting(true);
    
    // Invalidate queries so app knows onboarding is complete
    queryClient.invalidateQueries({ queryKey: ['/api/tenants/onboarding-status'] });
    queryClient.invalidateQueries({ queryKey: ['/api/tenants/current'] });
    queryClient.invalidateQueries({ queryKey: ['/api/brand-profiles'] });
    
    // Show toast
    toast({
      title: "Welcome to SocialConnect!",
      description: "Your workspace has been set up successfully.",
    });
    
    // Brief delay to allow queries to settle
    await new Promise(resolve => setTimeout(resolve, 1000));
    
    // Redirect to dashboard after successful onboarding
    setLocation('/');
  };

  if (tenantLoading || !tenant) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto mb-4"></div>
          <p className="text-muted-foreground">Loading...</p>
        </div>
      </div>
    );
  }

  if (isCompleting) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto mb-4"></div>
          <p className="text-muted-foreground">Loading your profile...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background flex items-center justify-center">
      <OnboardingWizard 
        onComplete={handleComplete}
        clerkOrgName={organization?.name || user?.fullName || 'My Company'}
        tenantId={tenant.id}
      />
    </div>
  );
}