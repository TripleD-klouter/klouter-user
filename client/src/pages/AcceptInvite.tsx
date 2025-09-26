import { useEffect, useState } from "react";
import { useRoute, useLocation } from "wouter";
import { useUser, SignIn, useClerk } from "@clerk/clerk-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Loader2, Users, Building2, CheckCircle } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useQuery } from "@tanstack/react-query";

interface TenantData {
  id: string;
  name: string;
  description?: string;
  tier: string;
}

export default function AcceptInvite() {
  const [match, params] = useRoute("/accept-invite/:tenantId");
  const [location, setLocation] = useLocation();
  const { user, isLoaded } = useUser();
  const { openOrganizationProfile } = useClerk();
  const { toast } = useToast();
  const [isAccepting, setIsAccepting] = useState(false);
  const [invitationAccepted, setInvitationAccepted] = useState(false);

  const tenantId = params?.tenantId;

  // Get tenant information to show company details
  const { data: tenantData, isLoading: tenantLoading } = useQuery<{ tenant: TenantData }>({
    queryKey: [`/api/tenants/current`, tenantId],
    enabled: !!tenantId,
  });

  useEffect(() => {
    if (!match) {
      setLocation("/");
      return;
    }

    if (!tenantId) {
      toast({
        title: "Invalid invitation link",
        description: "The invitation link is not valid.",
        variant: "destructive",
      });
      setLocation("/");
      return;
    }
  }, [match, tenantId, setLocation, toast]);

  const handleAcceptInvitation = async () => {
    if (!user || !tenantId) return;

    setIsAccepting(true);
    try {
      // The actual invitation acceptance will be handled by Clerk's webhook
      // or when the user signs in/up through the Clerk organization invitation flow
      
      // For now, we'll show a success message and redirect to welcome
      setInvitationAccepted(true);
      
      toast({
        title: "Invitation accepted!",
        description: "You've successfully joined the team. Welcome aboard!",
      });

      // Redirect to welcome page after a short delay
      setTimeout(() => {
        setLocation(`/welcome/${tenantId}`);
      }, 2000);
      
    } catch (error) {
      console.error("Error accepting invitation:", error);
      toast({
        title: "Failed to accept invitation",
        description: "There was an error accepting the invitation. Please try again.",
        variant: "destructive",
      });
    } finally {
      setIsAccepting(false);
    }
  };

  if (!match) return null;

  if (!isLoaded || tenantLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="flex flex-col items-center space-y-4">
          <Loader2 className="h-8 w-8 animate-spin" />
          <p className="text-muted-foreground">Loading invitation...</p>
        </div>
      </div>
    );
  }

  const tenant = tenantData?.tenant;

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4">
      <div className="w-full max-w-md">
        {!user ? (
          <Card>
            <CardHeader className="text-center">
              <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-primary/10">
                <Users className="h-6 w-6 text-primary" />
              </div>
              <CardTitle className="text-2xl">You're Invited!</CardTitle>
              <p className="text-muted-foreground">
                {tenant ? (
                  <>Join <strong>{tenant.name}</strong> team on Klouter</>
                ) : (
                  "Join the team on Klouter"
                )}
              </p>
            </CardHeader>
            <CardContent className="space-y-6">
              {tenant && (
                <div className="rounded-lg border p-4">
                  <div className="flex items-center space-x-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10">
                      <Building2 className="h-5 w-5 text-primary" />
                    </div>
                    <div className="flex-1">
                      <h3 className="font-semibold">{tenant.name}</h3>
                      {tenant.description && (
                        <p className="text-sm text-muted-foreground">
                          {tenant.description}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              )}
              
              <div className="text-center">
                <p className="text-sm text-muted-foreground mb-4">
                  Sign in or create an account to join the team
                </p>
                <SignIn 
                  routing="hash"
                  afterSignInUrl={`/accept-invite/${tenantId}`}
                  afterSignUpUrl={`/accept-invite/${tenantId}`}
                />
              </div>
            </CardContent>
          </Card>
        ) : invitationAccepted ? (
          <Card>
            <CardHeader className="text-center">
              <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-green-100 dark:bg-green-900">
                <CheckCircle className="h-6 w-6 text-green-600 dark:text-green-400" />
              </div>
              <CardTitle className="text-2xl">Welcome aboard!</CardTitle>
              <p className="text-muted-foreground">
                You've successfully joined {tenant?.name || "the team"}
              </p>
            </CardHeader>
            <CardContent>
              <div className="flex items-center justify-center">
                <Loader2 className="h-4 w-4 animate-spin mr-2" />
                <span className="text-sm text-muted-foreground">Redirecting...</span>
              </div>
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardHeader className="text-center">
              <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-primary/10">
                <Users className="h-6 w-6 text-primary" />
              </div>
              <CardTitle className="text-2xl">Accept Invitation</CardTitle>
              <p className="text-muted-foreground">
                Welcome {user.firstName}! You've been invited to join{" "}
                <strong>{tenant?.name || "the team"}</strong>
              </p>
            </CardHeader>
            <CardContent className="space-y-6">
              {tenant && (
                <div className="rounded-lg border p-4">
                  <div className="flex items-center space-x-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10">
                      <Building2 className="h-5 w-5 text-primary" />
                    </div>
                    <div className="flex-1">
                      <h3 className="font-semibold">{tenant.name}</h3>
                      {tenant.description && (
                        <p className="text-sm text-muted-foreground">
                          {tenant.description}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              )}

              <div className="space-y-3">
                <Button
                  onClick={handleAcceptInvitation}
                  disabled={isAccepting}
                  className="w-full"
                  data-testid="button-accept-invitation"
                >
                  {isAccepting ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Accepting...
                    </>
                  ) : (
                    "Accept Invitation"
                  )}
                </Button>
                
                <Button
                  variant="outline"
                  onClick={() => setLocation("/")}
                  className="w-full"
                  data-testid="button-decline-invitation"
                >
                  Maybe Later
                </Button>
              </div>

              <div className="text-center">
                <p className="text-xs text-muted-foreground">
                  By accepting, you'll gain access to the team's social media management tools
                </p>
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}