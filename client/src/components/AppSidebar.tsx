import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";
import { 
  Home, 
  PenTool, 
  Calendar, 
  BarChart3, 
  CreditCard, 
  Settings, 
  Linkedin, 
  Twitter, 
  Instagram, 
  Facebook,
  Users
} from "lucide-react";
import { Badge } from "@/components/ui/badge";

interface AppSidebarProps {
  currentPath?: string;
  connectedAccounts: {
    linkedin: number;
    twitter: number;
    instagram: number;
    facebook: number;
  };
  tier: "basic" | "premium" | "enterprise";
}

const mainNavItems = [
  { title: "Dashboard", url: "/", icon: Home },
  { title: "Compose", url: "/compose", icon: PenTool },
  { title: "Calendar", url: "/calendar", icon: Calendar },
  { title: "Analytics", url: "/analytics", icon: BarChart3 },
  { title: "Team", url: "/team", icon: Users },
];

const accountNavItems = [
  { title: "Billing", url: "/billing", icon: CreditCard },
  { title: "Settings", url: "/settings", icon: Settings },
];

const socialPlatforms = [
  { title: "LinkedIn", icon: Linkedin, color: "text-blue-600", key: "linkedin" as const },
  { title: "X (Twitter)", icon: Twitter, color: "text-gray-800 dark:text-gray-200", key: "twitter" as const },
  { title: "Instagram", icon: Instagram, color: "text-pink-600", key: "instagram" as const },
  { title: "Facebook", icon: Facebook, color: "text-blue-700", key: "facebook" as const },
];

export function AppSidebar({ currentPath = "/", connectedAccounts, tier }: AppSidebarProps) {
  const handleNavClick = (url: string) => {
    console.log(`Navigating to ${url}`);
  };

  const handleSocialPlatformClick = (platform: string) => {
    console.log(`Managing ${platform} accounts`);
  };

  return (
    <Sidebar data-testid="sidebar-app">
      <SidebarContent>
        {/* Main Navigation */}
        <SidebarGroup>
          <SidebarGroupLabel>SocialConnect</SidebarGroupLabel>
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
                    </button>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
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