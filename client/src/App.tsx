import { Switch, Route, Redirect } from "wouter";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/AppSidebar";
import { ThemeToggle } from "@/components/ThemeToggle";
import { NotificationBell } from "@/components/NotificationBell";
import { ActivityTracker } from "@/components/ActivityTracker";
import Dashboard from "@/pages/Dashboard";
import Compose from "@/pages/Compose";
import Analytics from "@/pages/Analytics";
import Team from "@/pages/Team";
import Settings from "@/pages/Settings";
import SocialAccounts from "@/pages/SocialAccounts";
import Accounts from "@/pages/Accounts";
import Billing from "@/pages/Billing";
import Onboarding from "@/pages/Onboarding";
import AcceptInvite from "@/pages/AcceptInvite";
import Welcome from "@/pages/Welcome";
import Posts from "@/pages/Posts";
import NotFound from "@/pages/not-found";
import { useLocation } from "wouter";
import { ClerkProvider, SignedIn, SignedOut, useUser, SignIn, UserButton } from "@clerk/clerk-react";
import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";

function RedirectWithQuery({ to }: { to: string }) {
  const [, setLocation] = useLocation();
  useEffect(() => {
    setLocation(to, { replace: true });
  }, [to, setLocation]);
  return null;
}

function Router() {
  return (
    <Switch>
      <Route path="/" component={Dashboard} />
      <Route path="/compose" component={Compose} />
      <Route path="/posts" component={Posts} />
      <Route path="/analytics" component={Analytics} />
      <Route path="/team" component={Team} />
      <Route path="/settings" component={Settings} />
      <Route path="/accounts/:platform" component={SocialAccounts} />
      <Route path="/accounts" component={Accounts} />
      <Route path="/billing" component={Billing} />
      <Route path="/onboarding" component={Onboarding} />
      <Route path="/accept-invite/:tenantId" component={AcceptInvite} />
      <Route path="/welcome/:tenantId" component={Welcome} />
      <Route path="/calendar">{() => <RedirectWithQuery to="/posts?tab=calendar" />}</Route>
      <Route path="/history">{() => <RedirectWithQuery to="/posts?tab=list" />}</Route>
      <Route path="/approvals">{() => <RedirectWithQuery to="/posts?tab=approvals" />}</Route>
      <Route path="/privacy">{() => <Redirect to="/settings" />}</Route>
      <Route path="/my-connectors">{() => <RedirectWithQuery to="/accounts?tab=connectors" />}</Route>
      <Route path="/shared-profiles">{() => <RedirectWithQuery to="/accounts?tab=shared" />}</Route>
      <Route component={NotFound} />
    </Switch>
  );
}

function AuthenticatedApp() {
  const [location, setLocation] = useLocation();
  const { user } = useUser();
  
  // Check if user has a current tenant (includes onboarding status)
  const { data: tenantData, isLoading: tenantLoading } = useQuery({
    queryKey: ['/api/tenants/current'],
    enabled: !!user?.id,
  });

  const tenant = (tenantData as any)?.tenant;
  // Use onboardingCompleted directly from tenant object - no need for separate API call
  const isOnboardingComplete = tenant?.onboardingCompleted ?? false;
  const isLoading = tenantLoading;

  // If user doesn't have a tenant, redirect to onboarding (tenant creation)
  if (!tenantLoading && !tenant && location !== '/onboarding') {
    setLocation('/onboarding');
    return null;
  }

  // If user has a tenant but hasn't completed onboarding, redirect to onboarding wizard
  if (!isLoading && tenant && !isOnboardingComplete && location !== '/onboarding') {
    setLocation('/onboarding');
    return null;
  }

  // If user has completed onboarding but is on onboarding page, redirect to home
  if (!isLoading && tenant && isOnboardingComplete && location === '/onboarding') {
    setLocation('/');
    return null;
  }

  const sidebarStyle = {
    "--sidebar-width": "20rem",
    "--sidebar-width-icon": "4rem",
  };

  // Hide sidebar during onboarding to keep users focused
  // Show sidebar while loading if we don't know yet (better UX than blank screen)
  const shouldShowSidebar = isLoading || isOnboardingComplete;

  return (
    <SidebarProvider style={sidebarStyle as React.CSSProperties}>
      <div className="flex h-screen w-full">
        {shouldShowSidebar && <AppSidebar tier={tenant?.tier || 'basic'} />}
        <div className="flex flex-col flex-1">
          <header className="flex items-center justify-between p-2 border-b">
            {shouldShowSidebar && <SidebarTrigger data-testid="button-sidebar-toggle" />}
            {!shouldShowSidebar && <div />}
            <div className="flex items-center gap-2">
              <ThemeToggle />
              {shouldShowSidebar && <ActivityTracker />}
              {shouldShowSidebar && <NotificationBell />}
              <UserButton 
                afterSignOutUrl="/"
                appearance={{
                  elements: {
                    avatarBox: "h-9 w-9"
                  }
                }}
                data-testid="button-user-menu"
              />
            </div>
          </header>
          <main className="flex-1 overflow-auto">
            {isLoading ? (
              <div className="flex items-center justify-center h-full">
                <div className="text-center space-y-4">
                  <div className="animate-spin w-8 h-8 border-2 border-primary border-t-transparent rounded-full mx-auto"></div>
                  <p className="text-sm text-muted-foreground">Loading your dashboard...</p>
                </div>
              </div>
            ) : (
              <Router />
            )}
          </main>
        </div>
      </div>
    </SidebarProvider>
  );
}

function ClerkProviderWrapper({ children }: { children: React.ReactNode }) {
  const { data: config, isLoading, error } = useQuery({
    queryKey: ['/api/config/clerk'],
    queryFn: () => fetch('/api/config/clerk').then(res => res.json())
  });

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-background">
        <div className="text-center space-y-4">
          <div className="animate-spin w-6 h-6 border-2 border-primary border-t-transparent rounded-full mx-auto"></div>
          <p className="text-sm text-muted-foreground">Loading authentication...</p>
        </div>
      </div>
    );
  }

  if (error || !config?.publishableKey) {
    console.error('Clerk configuration error:', error);
    return (
      <div className="flex items-center justify-center min-h-screen bg-background">
        <div className="text-center space-y-4 p-8 max-w-md">
          <h1 className="text-2xl font-bold text-destructive">Configuration Error</h1>
          <p className="text-muted-foreground">
            Unable to load authentication configuration.
          </p>
          <button 
            onClick={() => window.location.reload()} 
            className="px-4 py-2 bg-primary text-primary-foreground rounded hover:bg-primary/90"
          >
            Try Again
          </button>
        </div>
      </div>
    );
  }

  return (
    <ClerkProvider 
      publishableKey={config.publishableKey}
      signInFallbackRedirectUrl="/"
      signUpFallbackRedirectUrl="/"
    >
      {children}
    </ClerkProvider>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <ClerkProviderWrapper>
          <SignedIn>
            <AuthenticatedApp />
          </SignedIn>
          <SignedOut>
            <div className="flex items-center justify-center min-h-screen bg-background">
              <div className="w-full max-w-md p-8">
                <div className="text-center mb-8">
                  <h1 className="text-4xl font-bold mb-2">klouter.ai</h1>
                  <p className="text-muted-foreground">
                    Sign in to manage your social media accounts
                  </p>
                </div>
                <div className="flex justify-center">
                  <SignIn 
                    appearance={{
                      elements: {
                        rootBox: "mx-auto",
                        card: "shadow-none border",
                      },
                    }}
                  />
                </div>
              </div>
            </div>
          </SignedOut>
        </ClerkProviderWrapper>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;