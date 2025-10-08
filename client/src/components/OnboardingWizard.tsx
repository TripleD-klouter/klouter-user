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
  ArrowLeft,
  Globe,
  Lightbulb,
  FileText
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
  brandProfile: {
    websiteUrl: string;
    brandVoiceSummary: string;
    toneTraits: string[];
    targetAudience: string;
    industries: string[];
    topics: string[];
    brandKeywords: string[];
    communicationGoals: string[];
    additionalContext: string;
    brandDocumentUrls: string[];
  };
}

const steps = [
  { id: 1, title: "Company Information", icon: Building },
  { id: 2, title: "Connect Platforms", icon: Users },
  { id: 3, title: "Set Goals", icon: CheckCircle },
  { id: 4, title: "Brand Voice", icon: Globe },
  { id: 5, title: "Topics & Industries", icon: Lightbulb },
  { id: 6, title: "Brand Resources", icon: FileText },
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

const toneTraitOptions = [
  "Professional",
  "Casual",
  "Friendly",
  "Authoritative",
  "Playful",
  "Bold",
  "Innovative",
  "Trustworthy",
  "Data-driven",
  "Empathetic",
];

const industryOptions = [
  "Technology/SaaS",
  "Healthcare",
  "Finance/FinTech",
  "E-commerce/Retail",
  "Education/EdTech",
  "Manufacturing",
  "Real Estate",
  "Marketing/Advertising",
  "Consulting",
  "Other",
];

const topicOptions = [
  "AI & Machine Learning",
  "Digital Transformation",
  "Customer Success",
  "Product Innovation",
  "Industry Trends",
  "Thought Leadership",
  "Company Culture",
  "Case Studies",
  "Best Practices",
  "News & Updates",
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
    brandProfile: {
      websiteUrl: "",
      brandVoiceSummary: "",
      toneTraits: [],
      targetAudience: "",
      industries: [],
      topics: [],
      brandKeywords: [],
      communicationGoals: [],
      additionalContext: "",
      brandDocumentUrls: [],
    },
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
      case 4:
        return data.brandProfile.websiteUrl || data.brandProfile.brandVoiceSummary;
      case 5:
        return data.brandProfile.industries.length > 0 || data.brandProfile.topics.length > 0;
      case 6:
        return true; // Optional step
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

  const handleToneTraitToggle = (trait: string) => {
    setData(prev => ({
      ...prev,
      brandProfile: {
        ...prev.brandProfile,
        toneTraits: prev.brandProfile.toneTraits.includes(trait)
          ? prev.brandProfile.toneTraits.filter(t => t !== trait)
          : [...prev.brandProfile.toneTraits, trait],
      },
    }));
  };

  const handleIndustryToggle = (industry: string) => {
    setData(prev => ({
      ...prev,
      brandProfile: {
        ...prev.brandProfile,
        industries: prev.brandProfile.industries.includes(industry)
          ? prev.brandProfile.industries.filter(i => i !== industry)
          : [...prev.brandProfile.industries, industry],
      },
    }));
  };

  const handleTopicToggle = (topic: string) => {
    setData(prev => ({
      ...prev,
      brandProfile: {
        ...prev.brandProfile,
        topics: prev.brandProfile.topics.includes(topic)
          ? prev.brandProfile.topics.filter(t => t !== topic)
          : [...prev.brandProfile.topics, topic],
      },
    }));
  };

  const handleKeywordAdd = (keyword: string) => {
    if (keyword && !data.brandProfile.brandKeywords.includes(keyword)) {
      setData(prev => ({
        ...prev,
        brandProfile: {
          ...prev.brandProfile,
          brandKeywords: [...prev.brandProfile.brandKeywords, keyword],
        },
      }));
    }
  };

  const handleKeywordRemove = (keyword: string) => {
    setData(prev => ({
      ...prev,
      brandProfile: {
        ...prev.brandProfile,
        brandKeywords: prev.brandProfile.brandKeywords.filter(k => k !== keyword),
      },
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

          {/* Step 4: Brand Voice */}
          {currentStep === 4 && (
            <div className="space-y-4">
              <p className="text-muted-foreground">
                Help us understand your brand voice and style
              </p>
              
              <div>
                <Label htmlFor="website-url">Website URL</Label>
                <Input
                  id="website-url"
                  type="url"
                  value={data.brandProfile.websiteUrl}
                  onChange={(e) => setData(prev => ({
                    ...prev,
                    brandProfile: { ...prev.brandProfile, websiteUrl: e.target.value }
                  }))}
                  placeholder="https://yourcompany.com"
                  data-testid="input-website-url"
                />
                <p className="text-xs text-muted-foreground mt-1">
                  We'll analyze your website to understand your brand voice
                </p>
              </div>

              <div>
                <Label htmlFor="brand-voice">Brand Voice Description</Label>
                <Textarea
                  id="brand-voice"
                  value={data.brandProfile.brandVoiceSummary}
                  onChange={(e) => setData(prev => ({
                    ...prev,
                    brandProfile: { ...prev.brandProfile, brandVoiceSummary: e.target.value }
                  }))}
                  placeholder="Describe your brand's communication style (e.g., We're innovative and customer-focused...)"
                  data-testid="textarea-brand-voice"
                />
              </div>

              <div>
                <Label htmlFor="target-audience">Target Audience</Label>
                <Input
                  id="target-audience"
                  value={data.brandProfile.targetAudience}
                  onChange={(e) => setData(prev => ({
                    ...prev,
                    brandProfile: { ...prev.brandProfile, targetAudience: e.target.value }
                  }))}
                  placeholder="e.g., B2B decision makers, Small business owners"
                  data-testid="input-target-audience"
                />
              </div>

              <div>
                <Label>Tone Traits (Select all that apply)</Label>
                <div className="grid grid-cols-2 md:grid-cols-3 gap-2 mt-2">
                  {toneTraitOptions.map((trait) => {
                    const isSelected = data.brandProfile.toneTraits.includes(trait);
                    return (
                      <Badge
                        key={trait}
                        variant={isSelected ? "default" : "outline"}
                        className="cursor-pointer justify-center hover-elevate"
                        onClick={() => handleToneTraitToggle(trait)}
                        data-testid={`badge-tone-${trait.toLowerCase()}`}
                      >
                        {trait}
                      </Badge>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* Step 5: Topics & Industries */}
          {currentStep === 5 && (
            <div className="space-y-4">
              <p className="text-muted-foreground">
                Select your industries and key topics
              </p>
              
              <div>
                <Label>Industries (Select all that apply)</Label>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2 mt-2">
                  {industryOptions.map((industry) => {
                    const isSelected = data.brandProfile.industries.includes(industry);
                    return (
                      <Card
                        key={industry}
                        className={`cursor-pointer hover-elevate ${
                          isSelected ? 'ring-2 ring-primary' : ''
                        }`}
                        onClick={() => handleIndustryToggle(industry)}
                        data-testid={`card-industry-${industry.toLowerCase().replace(/\s+/g, '-')}`}
                      >
                        <CardContent className="flex items-center p-3">
                          <span className="flex-1">{industry}</span>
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

              <div>
                <Label>Key Topics (Select all that apply)</Label>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2 mt-2">
                  {topicOptions.map((topic) => {
                    const isSelected = data.brandProfile.topics.includes(topic);
                    return (
                      <Card
                        key={topic}
                        className={`cursor-pointer hover-elevate ${
                          isSelected ? 'ring-2 ring-primary' : ''
                        }`}
                        onClick={() => handleTopicToggle(topic)}
                        data-testid={`card-topic-${topic.toLowerCase().replace(/\s+/g, '-')}`}
                      >
                        <CardContent className="flex items-center p-3">
                          <span className="flex-1 text-sm">{topic}</span>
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
            </div>
          )}

          {/* Step 6: Brand Resources */}
          {currentStep === 6 && (
            <div className="space-y-4">
              <p className="text-muted-foreground">
                Add brand keywords to help personalize your content (optional)
              </p>
              
              <div>
                <Label htmlFor="brand-keywords">Brand Keywords</Label>
                <Input
                  id="brand-keywords"
                  placeholder="Enter a keyword and press Enter"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      const value = e.currentTarget.value.trim();
                      if (value) {
                        handleKeywordAdd(value);
                        e.currentTarget.value = '';
                      }
                    }
                  }}
                  data-testid="input-brand-keywords"
                />
                <p className="text-xs text-muted-foreground mt-1">
                  e.g., innovation, customer-first, digital transformation
                </p>
                
                {data.brandProfile.brandKeywords.length > 0 && (
                  <div className="flex flex-wrap gap-2 mt-3">
                    {data.brandProfile.brandKeywords.map((keyword) => (
                      <Badge
                        key={keyword}
                        variant="secondary"
                        className="cursor-pointer"
                        onClick={() => handleKeywordRemove(keyword)}
                        data-testid={`badge-keyword-${keyword}`}
                      >
                        {keyword} ×
                      </Badge>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <Label htmlFor="brand-document-url">Brand Document URLs (Optional)</Label>
                <Input
                  id="brand-document-url"
                  placeholder="Enter document URL and press Enter"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      const value = e.currentTarget.value.trim();
                      if (value) {
                        setData(prev => ({
                          ...prev,
                          brandProfile: {
                            ...prev.brandProfile,
                            brandDocumentUrls: [...prev.brandProfile.brandDocumentUrls, value],
                          },
                        }));
                        e.currentTarget.value = '';
                      }
                    }
                  }}
                  data-testid="input-brand-document-url"
                />
                <p className="text-xs text-muted-foreground mt-1">
                  Add URLs to brand guidelines, style guides, or marketing documents
                </p>
                
                {data.brandProfile.brandDocumentUrls.length > 0 && (
                  <div className="flex flex-wrap gap-2 mt-3">
                    {data.brandProfile.brandDocumentUrls.map((url, index) => (
                      <Badge
                        key={url}
                        variant="secondary"
                        className="cursor-pointer"
                        onClick={() => {
                          setData(prev => ({
                            ...prev,
                            brandProfile: {
                              ...prev.brandProfile,
                              brandDocumentUrls: prev.brandProfile.brandDocumentUrls.filter((_, i) => i !== index),
                            },
                          }));
                        }}
                        data-testid={`badge-document-url-${index}`}
                      >
                        {url.length > 30 ? url.substring(0, 30) + '...' : url} ×
                      </Badge>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <Label htmlFor="additional-context">Additional Context</Label>
                <Textarea
                  id="additional-context"
                  value={data.brandProfile.additionalContext}
                  onChange={(e) => setData(prev => ({
                    ...prev,
                    brandProfile: { ...prev.brandProfile, additionalContext: e.target.value }
                  }))}
                  placeholder="Any other information about your brand, messaging guidelines, or content preferences..."
                  data-testid="textarea-additional-context"
                />
              </div>

              <div className="bg-muted p-4 rounded-lg">
                <p className="text-sm text-muted-foreground">
                  💡 <strong>Tip:</strong> You can upload files to object storage later from your settings.
                </p>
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