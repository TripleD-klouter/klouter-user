// Simplified test version to debug the blank screen issue
import { QueryClientProvider } from "@tanstack/react-query";
import { queryClient } from "./lib/queryClient";

function SimpleTest() {
  return (
    <div className="flex items-center justify-center h-screen bg-gray-100">
      <div className="text-center p-8 bg-white rounded-lg shadow">
        <h1 className="text-2xl font-bold mb-4">Test Page</h1>
        <p className="text-gray-600">If you see this, basic rendering works!</p>
        <div className="mt-4">
          <button 
            className="px-4 py-2 bg-blue-500 text-white rounded hover:bg-blue-600"
            onClick={() => alert('Button works!')}
          >
            Test Button
          </button>
        </div>
      </div>
    </div>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <SimpleTest />
    </QueryClientProvider>
  );
}

export default App;