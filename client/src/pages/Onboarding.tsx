import { OnboardingWizard } from "@/components/OnboardingWizard";
import { useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useLocation } from "wouter";
import { useToast } from "@/hooks/use-toast";

export default function Onboarding() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  
  const createTenantMutation = useMutation({
    mutationFn: async (data: any) => {
      // Create tenant with company information from onboarding
      const tenantData = {
        name: data.companyInfo.name,
        industry: data.companyInfo.industry,
        description: data.companyInfo.description,
        metadata: {
          size: data.companyInfo.size,
          platforms: data.platforms,
          goals: data.goals
        }
      };
      
      const tenantResponse = await apiRequest('POST', '/api/tenants', tenantData);
      const tenant = await tenantResponse.json();
      
      // Create brand profile if any brand data was provided
      if (data.brandProfile && (data.brandProfile.websiteUrl || data.brandProfile.brandVoiceSummary || 
          data.brandProfile.industries.length > 0 || data.brandProfile.topics.length > 0 || 
          data.brandProfile.brandDocumentUrls.length > 0 || data.brandProfile.brandKeywords.length > 0)) {
        
        const brandProfileData = {
          ...data.brandProfile,
          communicationGoals: data.goals, // Use goals from step 3 as communication goals
        };
        
        await apiRequest('POST', '/api/brand-profiles', brandProfileData);
      }
      
      return tenant;
    },
    onSuccess: (tenant) => {
      // Invalidate queries so app knows user now has a tenant and brand profile
      queryClient.invalidateQueries({ queryKey: ['/api/tenants/current'] });
      queryClient.invalidateQueries({ queryKey: ['/api/brand-profiles'] });
      
      toast({
        title: "Welcome to Klouter!",
        description: `Your workspace "${tenant.name}" has been created successfully.`,
      });
      
      // Redirect to dashboard after successful tenant creation
      setLocation('/');
    },
    onError: (error: any) => {
      console.error("Tenant creation failed:", error);
      toast({
        title: "Setup Failed",
        description: "There was an error setting up your workspace. Please try again.",
        variant: "destructive",
      });
    }
  });

  const handleComplete = (data: any) => {
    console.log("Creating tenant with onboarding data:", data);
    createTenantMutation.mutate(data);
  };

  return (
    <div className="min-h-screen bg-background flex items-center justify-center">
      <OnboardingWizard onComplete={handleComplete} />
      {createTenantMutation.isPending && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-background p-6 rounded-lg shadow-lg">
            <div className="text-center">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto mb-4"></div>
              <p>Setting up your workspace...</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}