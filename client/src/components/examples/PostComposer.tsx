import { PostComposer } from "../PostComposer";

export default function PostComposerExample() {
  const connectedAccounts = [
    { platform: "linkedin" as const, accountName: "TechCorp Official", isConnected: true },
    { platform: "twitter" as const, accountName: "@techcorp", isConnected: true },
    { platform: "instagram" as const, accountName: "techcorp_official", isConnected: false },
    { platform: "facebook" as const, accountName: "TechCorp Page", isConnected: true },
  ];

  return <PostComposer connectedAccounts={connectedAccounts} />;
}