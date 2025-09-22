import { SocialAccountCard } from "../SocialAccountCard";

export default function SocialAccountCardExample() {
  return (
    <div className="space-y-4 p-4">
      <SocialAccountCard
        platform="linkedin"
        accountName="TechCorp Official"
        followers={15420}
        isConnected={true}
        isPrimary={true}
        tier="premium"
      />
      
      <SocialAccountCard
        platform="twitter"
        accountName="@techcorp"
        followers={8250}
        isConnected={true}
        tier="premium"
      />
      
      <SocialAccountCard
        platform="instagram"
        isConnected={false}
        tier="basic"
      />
      
      <SocialAccountCard
        platform="facebook"
        accountName="TechCorp Page"
        followers={3100}
        isConnected={true}
        hasErrors={true}
        tier="premium"
      />
    </div>
  );
}