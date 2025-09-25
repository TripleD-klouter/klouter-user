import { Switch, Route } from "wouter";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/AppSidebar";
import { ThemeToggle } from "@/components/ThemeToggle";
import Dashboard from "@/pages/Dashboard";
import Compose from "@/pages/Compose";
import Calendar from "@/pages/Calendar";
import Analytics from "@/pages/Analytics";
import Team from "@/pages/Team";
import Settings from "@/pages/Settings";
import SocialAccounts from "@/pages/SocialAccounts";
import Billing from "@/pages/Billing";
import Onboarding from "@/pages/Onboarding";
import NotFound from "@/pages/not-found";
import { useLocation } from "wouter";
import { ClerkProvider, SignedIn, SignedOut, RedirectToSignIn, useUser } from "@clerk/clerk-react";
import { useQuery } from "@tanstack/react-query";

function Router() {
  return (
    <Switch>
      <Route path="/" component={Dashboard} />
      <Route path="/compose" component={Compose} />
      <Route path="/calendar" component={Calendar} />
      <Route path="/analytics" component={Analytics} />
      <Route path="/team" component={Team} />
      <Route path="/settings" component={Settings} />
      <Route path="/accounts/:platform" component={SocialAccounts} />
      <Route path="/billing" component={Billing} />
      <Route path="/onboarding" component={Onboarding} />
      <Route component={NotFound} />
    </Switch>
  );
}

function AuthenticatedApp() {
  const [location, setLocation] = useLocation();
  const { user } = useUser();
  
  // Check if user has a current tenant
  const { data: tenantData, isLoading: tenantLoading } = useQuery({
    queryKey: ['/api/tenants/current'],
    enabled: !!user?.id, // Only run when user is available
  });
  
  // Custom sidebar width for social media management platform
  const style = {
    "--sidebar-width": "20rem",       // 320px for better content
    "--sidebar-width-icon": "4rem",   // default icon width
  };

  // Check if we're on the onboarding page to hide sidebar
  const isOnboardingPage = location === "/onboarding";
  
  // Redirect to onboarding if user has no tenant (and not already on onboarding)
  if (!tenantLoading && tenantData && (tenantData as any)?.tenant === null && !isOnboardingPage) {
    setLocation("/onboarding");
    return null; // Don't render anything while redirecting
  }
  
  // Show loading state while checking tenant
  if (tenantLoading) {
    return (
      <div className="flex items-center justify-center h-screen">
        <div className="text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto mb-4"></div>
          <p>Loading your workspace...</p>
        </div>
      </div>
    );
  }

  if (isOnboardingPage) {
    return (
      <div className="w-full h-screen">
        <Router />
      </div>
    );
  }

  return (
    <SidebarProvider style={style as React.CSSProperties}>
      <div className="flex h-screen w-full">
        <AppSidebar 
          currentPath={location}
          tier="premium"
        />
        <div className="flex flex-col flex-1">
          <header className="flex items-center justify-between p-2 border-b">
            <SidebarTrigger data-testid="button-sidebar-toggle" />
            <div className="flex items-center gap-4">
              <span className="text-sm text-muted-foreground">
                {user?.emailAddresses[0]?.emailAddress}
              </span>
              <ThemeToggle />
            </div>
          </header>
          <main className="flex-1 overflow-auto">
            <Router />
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
      afterSignInUrl="/"
      afterSignUpUrl="/"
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
              <div className="text-center space-y-4 p-8">
                <h1 className="text-3xl font-bold">Welcome to SocialConnect</h1>
                <p className="text-muted-foreground">Please sign in to continue</p>
                <div className="animate-spin w-6 h-6 border-2 border-primary border-t-transparent rounded-full mx-auto"></div>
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