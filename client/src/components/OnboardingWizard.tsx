import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useState } from "react";
import { 
  Building, 
  Users, 
  Linkedin, 
  Twitter, 
  Instagram, 
  Facebook,
  CheckCircle,
  Circle,
  ArrowRight,
  ArrowLeft
} from "lucide-react";

interface OnboardingWizardProps {
  onComplete: (data: OnboardingData) => void;
}

interface OnboardingData {
  companyInfo: {
    name: string;
    industry: string;
    size: string;
    description: string;
  };
  platforms: {
    linkedin: boolean;
    twitter: boolean;
    instagram: boolean;
    facebook: boolean;
  };
  goals: string[];
}

const steps = [
  { id: 1, title: "Company Information", icon: Building },
  { id: 2, title: "Connect Platforms", icon: Users },
  { id: 3, title: "Set Goals", icon: CheckCircle },
];

const platformOptions = [
  { key: "linkedin" as const, name: "LinkedIn", icon: Linkedin, color: "text-blue-600" },
  { key: "twitter" as const, name: "X (Twitter)", icon: Twitter, color: "text-gray-800 dark:text-gray-200" },
  { key: "instagram" as const, name: "Instagram", icon: Instagram, color: "text-pink-600" },
  { key: "facebook" as const, name: "Facebook", icon: Facebook, color: "text-blue-700" },
];

const goalOptions = [
  "Increase brand awareness",
  "Generate leads",
  "Drive website traffic",
  "Improve customer engagement",
  "Build thought leadership",
  "Launch new products",
  "Recruit talent",
  "Share company updates",
];

export function OnboardingWizard({ onComplete }: OnboardingWizardProps) {
  const [currentStep, setCurrentStep] = useState(1);
  const [data, setData] = useState<OnboardingData>({
    companyInfo: {
      name: "",
      industry: "",
      size: "",
      description: "",
    },
    platforms: {
      linkedin: false,
      twitter: false,
      instagram: false,
      facebook: false,
    },
    goals: [],
  });

  const progress = (currentStep / steps.length) * 100;

  const handleNext = () => {
    if (currentStep < steps.length) {
      setCurrentStep(currentStep + 1);
    } else {
      onComplete(data);
    }
  };

  const handleBack = () => {
    if (currentStep > 1) {
      setCurrentStep(currentStep - 1);
    }
  };

  const isStepValid = () => {
    switch (currentStep) {
      case 1:
        return data.companyInfo.name && data.companyInfo.industry && data.companyInfo.size;
      case 2:
        return Object.values(data.platforms).some(Boolean);
      case 3:
        return data.goals.length > 0;
      default:
        return false;
    }
  };

  const handlePlatformToggle = (platform: keyof typeof data.platforms) => {
    setData(prev => ({
      ...prev,
      platforms: {
        ...prev.platforms,
        [platform]: !prev.platforms[platform],
      },
    }));
  };

  const handleGoalToggle = (goal: string) => {
    setData(prev => ({
      ...prev,
      goals: prev.goals.includes(goal)
        ? prev.goals.filter(g => g !== goal)
        : [...prev.goals, goal],
    }));
  };

  return (
    <div className="max-w-2xl mx-auto p-6" data-testid="onboarding-wizard">
      {/* Progress Header */}
      <div className="mb-8">
        <div className="flex items-center justify-between mb-4">
          <h1 className="text-2xl font-bold">Welcome to SocialConnect</h1>
          <Badge variant="outline">
            Step {currentStep} of {steps.length}
          </Badge>
        </div>
        <Progress value={progress} className="mb-4" data-testid="progress-onboarding" />
        <div className="flex justify-between">
          {steps.map((step) => {
            const Icon = step.icon;
            const isActive = step.id === currentStep;
            const isCompleted = step.id < currentStep;
            
            return (
              <div key={step.id} className="flex items-center">
                <div className={`
                  flex items-center justify-center w-8 h-8 rounded-full border-2
                  ${isCompleted ? 'bg-primary border-primary text-primary-foreground' :
                    isActive ? 'border-primary text-primary' : 'border-muted text-muted-foreground'}
                `}>
                  {isCompleted ? (
                    <CheckCircle className="h-4 w-4" />
                  ) : (
                    <Icon className="h-4 w-4" />
                  )}
                </div>
                <span className={`ml-2 text-sm ${isActive ? 'font-medium' : 'text-muted-foreground'}`}>
                  {step.title}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Step Content */}
      <Card>
        <CardHeader>
          <CardTitle>{steps[currentStep - 1].title}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          {/* Step 1: Company Information */}
          {currentStep === 1 && (
            <div className="space-y-4">
              <div>
                <Label htmlFor="company-name">Company Name *</Label>
                <Input
                  id="company-name"
                  value={data.companyInfo.name}
                  onChange={(e) => setData(prev => ({
                    ...prev,
                    companyInfo: { ...prev.companyInfo, name: e.target.value }
                  }))}
                  placeholder="Enter your company name"
                  data-testid="input-company-name"
                />
              </div>
              
              <div>
                <Label htmlFor="industry">Industry *</Label>
                <Input
                  id="industry"
                  value={data.companyInfo.industry}
                  onChange={(e) => setData(prev => ({
                    ...prev,
                    companyInfo: { ...prev.companyInfo, industry: e.target.value }
                  }))}
                  placeholder="e.g., Technology, Healthcare, Finance"
                  data-testid="input-industry"
                />
              </div>
              
              <div>
                <Label htmlFor="company-size">Company Size *</Label>
                <Input
                  id="company-size"
                  value={data.companyInfo.size}
                  onChange={(e) => setData(prev => ({
                    ...prev,
                    companyInfo: { ...prev.companyInfo, size: e.target.value }
                  }))}
                  placeholder="e.g., 1-10, 11-50, 51-200, 200+"
                  data-testid="input-company-size"
                />
              </div>
              
              <div>
                <Label htmlFor="description">Company Description</Label>
                <Textarea
                  id="description"
                  value={data.companyInfo.description}
                  onChange={(e) => setData(prev => ({
                    ...prev,
                    companyInfo: { ...prev.companyInfo, description: e.target.value }
                  }))}
                  placeholder="Tell us about your company..."
                  data-testid="textarea-description"
                />
              </div>
            </div>
          )}

          {/* Step 2: Connect Platforms */}
          {currentStep === 2 && (
            <div className="space-y-4">
              <p className="text-muted-foreground">
                Select the social media platforms you'd like to connect:
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {platformOptions.map((platform) => {
                  const Icon = platform.icon;
                  const isSelected = data.platforms[platform.key];
                  
                  return (
                    <Card
                      key={platform.key}
                      className={`cursor-pointer hover-elevate ${
                        isSelected ? 'ring-2 ring-primary' : ''
                      }`}
                      onClick={() => handlePlatformToggle(platform.key)}
                      data-testid={`card-platform-${platform.key}`}
                    >
                      <CardContent className="flex items-center p-4">
                        <Icon className={`h-6 w-6 mr-3 ${platform.color}`} />
                        <span className="font-medium flex-1">{platform.name}</span>
                        {isSelected ? (
                          <CheckCircle className="h-5 w-5 text-primary" />
                        ) : (
                          <Circle className="h-5 w-5 text-muted-foreground" />
                        )}
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            </div>
          )}

          {/* Step 3: Set Goals */}
          {currentStep === 3 && (
            <div className="space-y-4">
              <p className="text-muted-foreground">
                What are your main social media goals? (Select all that apply)
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {goalOptions.map((goal) => {
                  const isSelected = data.goals.includes(goal);
                  
                  return (
                    <Card
                      key={goal}
                      className={`cursor-pointer hover-elevate ${
                        isSelected ? 'ring-2 ring-primary' : ''
                      }`}
                      onClick={() => handleGoalToggle(goal)}
                      data-testid={`card-goal-${goal.toLowerCase().replace(/\s+/g, '-')}`}
                    >
                      <CardContent className="flex items-center p-3">
                        <span className="flex-1">{goal}</span>
                        {isSelected ? (
                          <CheckCircle className="h-4 w-4 text-primary" />
                        ) : (
                          <Circle className="h-4 w-4 text-muted-foreground" />
                        )}
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            </div>
          )}

          {/* Navigation Buttons */}
          <div className="flex justify-between pt-6">
            <Button
              variant="outline"
              onClick={handleBack}
              disabled={currentStep === 1}
              data-testid="button-back"
            >
              <ArrowLeft className="h-4 w-4 mr-2" />
              Back
            </Button>
            
            <Button
              onClick={handleNext}
              disabled={!isStepValid()}
              data-testid="button-next"
            >
              {currentStep === steps.length ? 'Complete Setup' : 'Next'}
              {currentStep < steps.length && <ArrowRight className="h-4 w-4 ml-2" />}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}