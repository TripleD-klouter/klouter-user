// Debug version of App to isolate Clerk issue
import { Switch, Route } from "wouter";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import Dashboard from "@/pages/Dashboard";
import { useQuery } from "@tanstack/react-query";

function DebugClerkConfig() {
  const { data: config, isLoading, error } = useQuery({
    queryKey: ['/api/config/clerk'],
    queryFn: () => fetch('/api/config/clerk').then(res => res.json()),
    retry: 3,
    retryDelay: 1000,
  });

  console.log('Clerk config debug:', { config, isLoading, error });

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-screen">
        <div className="text-center">
          <h2 className="text-xl font-bold">Loading Authentication...</h2>
          <div className="mt-4 animate-pulse">
            <div className="h-4 w-32 bg-gray-300 rounded"></div>
          </div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex items-center justify-center h-screen">
        <div className="text-center bg-red-50 p-8 rounded-lg max-w-md">
          <h2 className="text-xl font-bold text-red-600 mb-4">Configuration Error</h2>
          <p className="text-red-800 mb-4">Failed to load authentication configuration:</p>
          <pre className="text-sm bg-red-100 p-2 rounded overflow-auto">
            {JSON.stringify(error, null, 2)}
          </pre>
          <button 
            onClick={() => window.location.reload()} 
            className="mt-4 px-4 py-2 bg-red-600 text-white rounded hover:bg-red-700"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  if (!config?.publishableKey) {
    return (
      <div className="flex items-center justify-center h-screen">
        <div className="text-center bg-yellow-50 p-8 rounded-lg max-w-md">
          <h2 className="text-xl font-bold text-yellow-600 mb-4">Missing Configuration</h2>
          <p className="text-yellow-800 mb-4">Authentication publishable key is missing.</p>
          <pre className="text-sm bg-yellow-100 p-2 rounded overflow-auto">
            Config: {JSON.stringify(config, null, 2)}
          </pre>
        </div>
      </div>
    );
  }

  return (
    <div className="p-8">
      <div className="bg-green-50 p-4 rounded-lg mb-8">
        <h2 className="font-bold text-green-600">✅ Configuration Loaded Successfully!</h2>
        <p className="text-sm text-green-800">Publishable Key: {config.publishableKey.substring(0, 20)}...</p>
      </div>
      <Dashboard />
    </div>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <DebugClerkConfig />
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;