import { BillingTierCard } from "@/components/BillingTierCard";

export default function Billing() {
  return (
    <div className="p-6">
      <div className="mb-6">
        <h1 className="text-3xl font-bold">Billing & Plans</h1>
        <p className="text-muted-foreground">Choose the plan that fits your needs.</p>
      </div>
      
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <BillingTierCard
          tier="basic"
          accountLimits={{ linkedin: 1, twitter: 1, instagram: 1, facebook: 1 }}
          price="$19"
          features={[
            "1 account per platform",
            "Basic post scheduling",
            "Email support",
            "Monthly analytics"
          ]}
        />
        
        <BillingTierCard
          tier="premium"
          isCurrentTier={true}
          accountLimits={{ linkedin: 5, twitter: 5, instagram: 3, facebook: 3 }}
          price="$49"
          features={[
            "Multiple accounts per platform",
            "Advanced scheduling",
            "Priority support",
            "Real-time analytics",
            "Team collaboration",
            "Custom branding"
          ]}
        />
        
        <BillingTierCard
          tier="enterprise"
          accountLimits={{ linkedin: -1, twitter: -1, instagram: -1, facebook: -1 }}
          price="$149"
          features={[
            "Unlimited accounts",
            "Advanced automation",
            "Dedicated support",
            "White-label solution",
            "API access",
            "Custom integrations",
            "Advanced reporting",
            "SSO support"
          ]}
        />
      </div>
    </div>
  );
}