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
  FileText,
  BarChart3, 
  CreditCard, 
  Settings, 
  Users,
  Link2,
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
  { title: "Posts", url: "/posts", icon: FileText },
  { title: "Analytics", url: "/analytics", icon: BarChart3 },
  { title: "Team", url: "/team", icon: Users },
];

const accountNavItems = [
  { title: "Accounts", url: "/accounts", icon: Link2 },
  { title: "Billing", url: "/billing", icon: CreditCard },
  { title: "Settings", url: "/settings", icon: Settings },
];

export function AppSidebar({ currentPath = "/", tier }: AppSidebarProps) {
  const { user } = useUser();
  const [location, setLocation] = useLocation();
  
  const activePath = location || currentPath;
  
  const { data: approvalCountData } = useQuery<{ count: number }>({
    queryKey: ['/api/post-approvals/count'],
    enabled: !!user?.id,
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
  });
  const pendingApprovalCount = approvalCountData?.count || 0;

  const { data: accountsData } = useQuery<{accounts: Array<{platform: string, isConnected: boolean}>}>({
    queryKey: ['/api/social/accounts'],
    enabled: !!user?.id,
  });
  const connectedCount = accountsData?.accounts?.filter(a => a.isConnected).length || 0;
  
  const handleNavClick = (url: string) => {
    setLocation(url);
  };

  const isActive = (url: string) => {
    if (url === '/') return activePath === '/';
    return activePath.startsWith(url);
  };

  return (
    <Sidebar data-testid="sidebar-app">
      <SidebarHeader className="p-4">
        <h2 className="text-xl font-bold text-sidebar-foreground">klouter.ai</h2>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>Navigation</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {mainNavItems.map((item) => (
                <SidebarMenuItem key={item.title}>
                  <SidebarMenuButton 
                    asChild
                    data-active={isActive(item.url)}
                    data-testid={`nav-${item.title.toLowerCase()}`}
                  >
                    <button 
                      onClick={() => handleNavClick(item.url)}
                      className="w-full"
                    >
                      <item.icon />
                      <span>{item.title}</span>
                      {item.title === "Posts" && pendingApprovalCount > 0 && (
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

        <SidebarGroup>
          <SidebarGroupLabel>Account</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {accountNavItems.map((item) => (
                <SidebarMenuItem key={item.title}>
                  <SidebarMenuButton 
                    asChild
                    data-active={isActive(item.url)}
                    data-testid={`nav-${item.title.toLowerCase()}`}
                  >
                    <button 
                      onClick={() => handleNavClick(item.url)}
                      className="w-full"
                    >
                      <item.icon />
                      <span>{item.title}</span>
                      {item.title === "Accounts" && connectedCount > 0 && (
                        <Badge variant="secondary" className="ml-auto">
                          {connectedCount}
                        </Badge>
                      )}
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