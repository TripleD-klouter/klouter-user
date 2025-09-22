import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Check, Crown, Zap, Building } from "lucide-react";

interface BillingTierCardProps {
  tier: "basic" | "premium" | "enterprise";
  isCurrentTier?: boolean;
  accountLimits: {
    linkedin: number;
    twitter: number;
    instagram: number;
    facebook: number;
  };
  price: string;
  features: string[];
}

const tierConfig = {
  basic: {
    name: "Basic",
    icon: Zap,
    color: "text-blue-600",
    description: "Perfect for small businesses",
  },
  premium: {
    name: "Premium",
    icon: Crown,
    color: "text-purple-600",
    description: "Ideal for growing companies",
  },
  enterprise: {
    name: "Enterprise",
    icon: Building,
    color: "text-orange-600",
    description: "For large organizations",
  },
};

export function BillingTierCard({ 
  tier, 
  isCurrentTier = false, 
  accountLimits, 
  price, 
  features 
}: BillingTierCardProps) {
  const config = tierConfig[tier];
  const Icon = config.icon;

  const handleUpgrade = () => {
    console.log(`Upgrading to ${tier} tier`);
  };

  const handleManageBilling = () => {
    console.log("Opening billing management");
  };

  return (
    <Card 
      className={`relative hover-elevate ${
        isCurrentTier ? 'ring-2 ring-primary' : ''
      }`}
      data-testid={`card-billing-tier-${tier}`}
    >
      {isCurrentTier && (
        <div className="absolute -top-3 left-1/2 transform -translate-x-1/2">
          <Badge variant="default" className="bg-primary text-primary-foreground">
            Current Plan
          </Badge>
        </div>
      )}
      
      <CardHeader className="text-center pb-4">
        <div className="flex justify-center mb-2">
          <div className="p-3 rounded-full bg-muted">
            <Icon className={`h-6 w-6 ${config.color}`} />
          </div>
        </div>
        <CardTitle className="text-xl">{config.name}</CardTitle>
        <p className="text-sm text-muted-foreground">{config.description}</p>
        <div className="text-3xl font-bold" data-testid={`text-price-${tier}`}>
          {price}
        </div>
        <p className="text-sm text-muted-foreground">per month</p>
      </CardHeader>

      <CardContent className="space-y-4">
        {/* Account Limits */}
        <div className="space-y-2">
          <h4 className="font-medium text-sm">Social Account Limits:</h4>
          <div className="space-y-1 text-sm">
            <div className="flex justify-between">
              <span>LinkedIn:</span>
              <span className="font-medium" data-testid={`text-limit-linkedin-${tier}`}>
                {accountLimits.linkedin === -1 ? 'Unlimited' : accountLimits.linkedin}
              </span>
            </div>
            <div className="flex justify-between">
              <span>X (Twitter):</span>
              <span className="font-medium" data-testid={`text-limit-twitter-${tier}`}>
                {accountLimits.twitter === -1 ? 'Unlimited' : accountLimits.twitter}
              </span>
            </div>
            <div className="flex justify-between">
              <span>Instagram:</span>
              <span className="font-medium" data-testid={`text-limit-instagram-${tier}`}>
                {accountLimits.instagram === -1 ? 'Unlimited' : accountLimits.instagram}
              </span>
            </div>
            <div className="flex justify-between">
              <span>Facebook:</span>
              <span className="font-medium" data-testid={`text-limit-facebook-${tier}`}>
                {accountLimits.facebook === -1 ? 'Unlimited' : accountLimits.facebook}
              </span>
            </div>
          </div>
        </div>

        {/* Features */}
        <div className="space-y-2">
          <h4 className="font-medium text-sm">Features:</h4>
          <ul className="space-y-1">
            {features.map((feature, index) => (
              <li key={index} className="flex items-start gap-2 text-sm">
                <Check className="h-4 w-4 text-green-500 mt-0.5 flex-shrink-0" />
                <span>{feature}</span>
              </li>
            ))}
          </ul>
        </div>

        {/* Action Button */}
        <div className="pt-4">
          {isCurrentTier ? (
            <Button 
              variant="outline" 
              className="w-full"
              onClick={handleManageBilling}
              data-testid={`button-manage-billing-${tier}`}
            >
              Manage Billing
            </Button>
          ) : (
            <Button 
              className="w-full"
              onClick={handleUpgrade}
              data-testid={`button-upgrade-${tier}`}
            >
              {tier === "enterprise" ? "Contact Sales" : "Upgrade to " + config.name}
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}