import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarHeader,
} from "@/components/ui/sidebar";
import { 
  Home, 
  PenTool, 
  Calendar, 
  BarChart3, 
  CreditCard, 
  Settings, 
  Shield,
  Linkedin, 
  Twitter, 
  Instagram, 
  Facebook,
  Users,
  Link2,
  Share2,
  Video,
  MessageCircle,
  CheckCircle,
  History
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { useQuery } from "@tanstack/react-query";
import { useUser } from "@clerk/clerk-react";
import { useLocation } from "wouter";

interface AppSidebarProps {
  currentPath?: string;
  tier: "basic" | "premium" | "enterprise";
}

const mainNavItems = [
  { title: "Dashboard", url: "/", icon: Home },
  { title: "Compose", url: "/compose", icon: PenTool },
  { title: "Calendar", url: "/calendar", icon: Calendar },
  { title: "Analytics", url: "/analytics", icon: BarChart3 },
  { title: "History", url: "/history", icon: History },
  { title: "Approvals", url: "/approvals", icon: CheckCircle },
  { title: "Team", url: "/team", icon: Users },
];

const accountNavItems = [
  { title: "Billing", url: "/billing", icon: CreditCard },
  { title: "Settings", url: "/settings", icon: Settings },
  { title: "Privacy", url: "/privacy", icon: Shield },
];

const socialPlatforms = [
  { title: "LinkedIn", icon: Linkedin, color: "text-blue-600", key: "linkedin" as const },
  { title: "X (Twitter)", icon: Twitter, color: "text-gray-800 dark:text-gray-200", key: "twitter" as const },
  { title: "Instagram", icon: Instagram, color: "text-pink-600", key: "instagram" as const },
  { title: "Facebook", icon: Facebook, color: "text-blue-700", key: "facebook" as const },
  { title: "TikTok", icon: Video, color: "text-gray-900 dark:text-gray-100", key: "tiktok" as const },
  { title: "Threads", icon: MessageCircle, color: "text-gray-800 dark:text-gray-200", key: "threads" as const },
];

export function AppSidebar({ currentPath = "/", tier }: AppSidebarProps) {
  const { user } = useUser();
  const [, setLocation] = useLocation();
  
  // Fetch real social accounts for sidebar counts
  const { data: accountsData } = useQuery<{accounts: Array<{platform: string, isConnected: boolean}>}>({
    queryKey: ['/api/social/accounts'],
    enabled: !!user?.id,
  });
  
  // Fetch pending approval count with long stale time to avoid constant refetching
  const { data: approvalCountData } = useQuery<{ count: number }>({
    queryKey: ['/api/post-approvals/count'],
    enabled: !!user?.id,
    staleTime: 5 * 60 * 1000, // 5 minutes - only refetch on mutation invalidation
    refetchOnWindowFocus: false,
  });
  const pendingApprovalCount = approvalCountData?.count || 0;
  
  // Calculate connected account counts by platform
  const connectedAccounts = {
    linkedin: 0,
    twitter: 0,
    instagram: 0,
    facebook: 0,
    tiktok: 0,
    threads: 0,
  };
  
  if (accountsData?.accounts) {
    accountsData.accounts.forEach((account) => {
      if (account.isConnected) {
        connectedAccounts[account.platform as keyof typeof connectedAccounts]++;
      }
    });
  }
  
  const handleNavClick = (url: string) => {
    setLocation(url);
  };

  const handleSocialPlatformClick = (platform: string) => {
    setLocation(`/accounts/${platform}`);
  };

  return (
    <Sidebar data-testid="sidebar-app">
      <SidebarHeader className="p-4">
        <h2 className="text-xl font-bold text-sidebar-foreground">klouter.ai</h2>
      </SidebarHeader>
      <SidebarContent>
        {/* Main Navigation */}
        <SidebarGroup>
          <SidebarGroupLabel>Navigation</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {mainNavItems.map((item) => (
                <SidebarMenuItem key={item.title}>
                  <SidebarMenuButton 
                    asChild
                    data-active={currentPath === item.url}
                    data-testid={`nav-${item.title.toLowerCase()}`}
                  >
                    <button 
                      onClick={() => handleNavClick(item.url)}
                      className="w-full"
                    >
                      <item.icon />
                      <span>{item.title}</span>
                      {item.title === "Approvals" && pendingApprovalCount > 0 && (
                        <Badge 
                          variant="default" 
                          className="ml-auto"
                          data-testid="badge-pending-approvals"
                        >
                          {pendingApprovalCount}
                        </Badge>
                      )}
                    </button>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        {/* Connectors */}
        <SidebarGroup>
          <SidebarGroupLabel>Connectors</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton 
                  asChild
                  data-active={currentPath === "/my-connectors"}
                  data-testid="nav-my-connectors"
                >
                  <button 
                    onClick={() => handleNavClick("/my-connectors")}
                    className="w-full"
                  >
                    <Link2 />
                    <span>My Connectors</span>
                  </button>
                </SidebarMenuButton>
              </SidebarMenuItem>
              <SidebarMenuItem>
                <SidebarMenuButton 
                  asChild
                  data-active={currentPath === "/shared-profiles"}
                  data-testid="nav-shared-profiles"
                >
                  <button 
                    onClick={() => handleNavClick("/shared-profiles")}
                    className="w-full"
                  >
                    <Share2 />
                    <span>Shared Profiles</span>
                  </button>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        {/* Connected Platforms */}
        <SidebarGroup>
          <SidebarGroupLabel>Connected Platforms</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {socialPlatforms.map((platform) => {
                const count = connectedAccounts[platform.key];
                const hasAccounts = count > 0;
                
                return (
                  <SidebarMenuItem key={platform.title}>
                    <SidebarMenuButton 
                      asChild
                      data-testid={`nav-platform-${platform.key}`}
                    >
                      <button 
                        onClick={() => handleSocialPlatformClick(platform.key)}
                        className="w-full"
                      >
                        <platform.icon className={platform.color} />
                        <span>{platform.title}</span>
                        {hasAccounts && (
                          <Badge 
                            variant={hasAccounts ? "default" : "secondary"}
                            className="ml-auto"
                            data-testid={`badge-count-${platform.key}`}
                          >
                            {count}
                          </Badge>
                        )}
                        {!hasAccounts && (
                          <Badge variant="outline" className="ml-auto text-xs">
                            None
                          </Badge>
                        )}
                      </button>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        {/* Account Management */}
        <SidebarGroup>
          <SidebarGroupLabel>Account</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {accountNavItems.map((item) => (
                <SidebarMenuItem key={item.title}>
                  <SidebarMenuButton 
                    asChild
                    data-active={currentPath === item.url}
                    data-testid={`nav-${item.title.toLowerCase()}`}
                  >
                    <button 
                      onClick={() => handleNavClick(item.url)}
                      className="w-full"
                    >
                      <item.icon />
                      <span>{item.title}</span>
                      {item.title === "Billing" && (
                        <Badge variant="secondary" className="ml-auto capitalize">
                          {tier}
                        </Badge>
                      )}
                    </button>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
    </Sidebar>
  );
}