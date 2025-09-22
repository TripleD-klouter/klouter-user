import { AppSidebar } from "../AppSidebar";
import { SidebarProvider } from "@/components/ui/sidebar";

export default function AppSidebarExample() {
  const style = {
    "--sidebar-width": "20rem",
    "--sidebar-width-icon": "4rem",
  };

  return (
    <SidebarProvider style={style as React.CSSProperties}>
      <div className="flex h-screen w-full">
        <AppSidebar 
          currentPath="/compose"
          connectedAccounts={{
            linkedin: 2,
            twitter: 1,
            instagram: 0,
            facebook: 1
          }}
          tier="premium"
        />
        <div className="flex-1 p-6">
          <div className="text-center text-muted-foreground">
            <h2 className="text-2xl font-semibold mb-2">Sidebar Navigation</h2>
            <p>Click on any navigation item to see console logs</p>
          </div>
        </div>
      </div>
    </SidebarProvider>
  );
}