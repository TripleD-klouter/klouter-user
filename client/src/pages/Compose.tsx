import { PostComposer } from "@/components/PostComposer";

export default function Compose() {
  const connectedAccounts = [
    { platform: "linkedin" as const, accountName: "TechCorp Official", isConnected: true },
    { platform: "twitter" as const, accountName: "@techcorp", isConnected: true },
    { platform: "instagram" as const, accountName: "techcorp_official", isConnected: false },
    { platform: "facebook" as const, accountName: "TechCorp Page", isConnected: true },
  ];

  return (
    <div className="p-6">
      <div className="mb-6">
        <h1 className="text-3xl font-bold">Compose Post</h1>
        <p className="text-muted-foreground">Create and schedule your social media content.</p>
      </div>
      <PostComposer connectedAccounts={connectedAccounts} />
    </div>
  );
}