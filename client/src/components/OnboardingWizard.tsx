import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useState, useEffect } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { 
  Building, 
  Globe,
  Users,
  Lightbulb,
  FileText,
  Loader2,
  X,
  Upload,
  AlertCircle
} from "lucide-react";

interface OnboardingWizardProps {
  onComplete: () => void;
  clerkOrgName?: string;
  tenantId?: string;
}

interface OnboardingData {
  companyName: string;
  industry: string;
  companySize: string;
  description: string;
  websiteUrl: string;
  brandVoiceSummary: string;
  toneTraits: string[];
  targetAudience: string;
  industries: string[];
  topics: string[];
  brandKeywords: string[];
  additionalContext: string;
  uploadedFiles: { name: string; url: string }[];
}

const INDUSTRY_OPTIONS = [
  "Technology/SaaS",
  "Healthcare",
  "Finance/FinTech",
  "E-commerce/Retail",
  "Education/EdTech",
  "Manufacturing",
  "Real Estate",
  "Marketing/Advertising",
  "Consulting",
  "Other"
];

const COMPANY_SIZE_OPTIONS = [
  "1-10",
  "11-50",
  "51-200",
  "201-500",
  "500+"
];

const TONE_TRAIT_OPTIONS = [
  "Professional",
  "Casual",
  "Friendly",
  "Authoritative",
  "Playful",
  "Bold",
  "Innovative",
  "Trustworthy",
  "Data-driven",
  "Empathetic"
];

const TOPIC_OPTIONS = [
  "AI & ML",
  "Digital Transformation",
  "Customer Success",
  "Product Innovation",
  "Industry Trends",
  "Thought Leadership",
  "Company Culture",
  "Case Studies",
  "Best Practices",
  "News & Updates"
];

const steps = [
  { id: 0, title: "Company Information", icon: Building },
  { id: 1, title: "Website Analysis", icon: Globe },
  { id: 2, title: "Tone & Audience", icon: Users },
  { id: 3, title: "Industries & Topics", icon: Lightbulb },
  { id: 4, title: "Context & Documents", icon: FileText },
];

export function OnboardingWizard({ onComplete, clerkOrgName, tenantId }: OnboardingWizardProps) {
  const { toast } = useToast();
  const [currentStep, setCurrentStep] = useState(0);
  const [keywordInput, setKeywordInput] = useState("");
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [isUploadingFiles, setIsUploadingFiles] = useState(false);
  
  const [data, setData] = useState<OnboardingData>({
    companyName: clerkOrgName || "",
    industry: "",
    companySize: "",
    description: "",
    websiteUrl: "",
    brandVoiceSummary: "",
    toneTraits: [],
    targetAudience: "",
    industries: [],
    topics: [],
    brandKeywords: [],
    additionalContext: "",
    uploadedFiles: []
  });

  // Load saved onboarding data on mount
  const { data: onboardingStatus } = useQuery<{
    completed: boolean;
    currentStep: number;
    savedData: Partial<OnboardingData> | null;
  }>({
    queryKey: ["/api/tenants/onboarding-status"],
    enabled: true,
  });

  useEffect(() => {
    if (onboardingStatus?.savedData) {
      setData(prev => ({ ...prev, ...onboardingStatus.savedData }));
      setCurrentStep(onboardingStatus.currentStep || 0);
    }
  }, [onboardingStatus]);

  // Save progress mutation
  const saveProgressMutation = useMutation({
    mutationFn: async (step: number) => {
      const response = await apiRequest("PATCH", "/api/tenants/onboarding-progress", {
        step,
        data
      });
      return response.json();
    },
    onError: (error) => {
      toast({
        title: "Error",
        description: "Failed to save progress",
        variant: "destructive"
      });
    }
  });

  // Update tenant name mutation
  const updateTenantNameMutation = useMutation({
    mutationFn: async (name: string) => {
      if (!tenantId) return;
      const response = await apiRequest("PATCH", `/api/tenants/${tenantId}/name`, { name });
      return response.json();
    }
  });

  // Complete onboarding mutation
  const completeOnboardingMutation = useMutation({
    mutationFn: async () => {
      const response = await apiRequest("POST", "/api/tenants/complete-onboarding");
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/tenants/current"] });
      onComplete();
    },
    onError: () => {
      toast({
        title: "Error",
        description: "Failed to complete onboarding",
        variant: "destructive"
      });
    }
  });

  // Website analysis
  const analyzeWebsite = async () => {
    if (!data.websiteUrl) return;

    // Validate URL
    try {
      const url = new URL(data.websiteUrl);
      if (url.protocol === "file:" || url.hostname === "localhost" || url.hostname === "127.0.0.1") {
        setAnalysisError("Please enter a valid public website URL");
        return;
      }
    } catch {
      setAnalysisError("Please enter a valid URL");
      return;
    }

    setIsAnalyzing(true);
    setAnalysisError(null);

    try {
      const response = await apiRequest("POST", "/api/brand-profiles/analyze", {
        websiteUrl: data.websiteUrl
      });
      const analysis = await response.json();

      setData(prev => ({
        ...prev,
        brandVoiceSummary: analysis.brandVoiceSummary || "",
        toneTraits: analysis.toneTraits || [],
        targetAudience: analysis.targetAudience || "",
        industries: analysis.industries || [],
        topics: analysis.topics || [],
        brandKeywords: analysis.brandKeywords || []
      }));

      toast({
        title: "Success",
        description: "Website analyzed successfully"
      });
    } catch (error) {
      setAnalysisError(error instanceof Error ? error.message : "Failed to analyze website");
      toast({
        title: "Analysis Failed",
        description: "You can still enter the information manually",
        variant: "destructive"
      });
    } finally {
      setIsAnalyzing(false);
    }
  };

  const progress = ((currentStep + 1) / steps.length) * 100;

  const isStepValid = () => {
    switch (currentStep) {
      case 0:
        return data.companyName && data.industry && data.companySize;
      case 1:
        return data.websiteUrl || data.brandVoiceSummary;
      case 2:
        return true; // Optional fields
      case 3:
        return true; // Optional fields
      case 4:
        return true; // Optional step
      default:
        return false;
    }
  };

  const handleNext = async () => {
    if (!isStepValid()) {
      toast({
        title: "Required Fields",
        description: "Please fill in all required fields",
        variant: "destructive"
      });
      return;
    }

    // Update tenant name if changed on screen 0
    if (currentStep === 0 && data.companyName !== clerkOrgName) {
      await updateTenantNameMutation.mutateAsync(data.companyName);
    }

    if (currentStep < steps.length - 1) {
      // Save progress and move to next step
      await saveProgressMutation.mutateAsync(currentStep + 1);
      setCurrentStep(currentStep + 1);
    } else {
      // On last step - save current progress and complete onboarding
      await saveProgressMutation.mutateAsync(currentStep);
      await completeOnboardingMutation.mutateAsync();
    }
  };

  const handleBack = async () => {
    if (currentStep > 0) {
      await saveProgressMutation.mutateAsync(currentStep - 1);
      setCurrentStep(currentStep - 1);
    }
  };

  const toggleArrayItem = (array: string[], item: string, setter: (value: string[]) => void) => {
    if (array.includes(item)) {
      setter(array.filter(i => i !== item));
    } else {
      setter([...array, item]);
    }
  };

  const addKeyword = () => {
    if (keywordInput && !data.brandKeywords.includes(keywordInput)) {
      setData(prev => ({
        ...prev,
        brandKeywords: [...prev.brandKeywords, keywordInput]
      }));
      setKeywordInput("");
    }
  };

  const removeKeyword = (keyword: string) => {
    setData(prev => ({
      ...prev,
      brandKeywords: prev.brandKeywords.filter(k => k !== keyword)
    }));
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files) return;

    setIsUploadingFiles(true);
    let uploadCount = 0;
    const currentCount = data.uploadedFiles.length;

    try {
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        
        // Check total count with running counter
        if (currentCount + uploadCount >= 5) {
          toast({
            title: "Too Many Files",
            description: "Maximum 5 files allowed",
            variant: "destructive"
          });
          break;
        }
        
        // Validate file type
        if (!file.name.endsWith('.md')) {
          toast({
            title: "Invalid File",
            description: `${file.name} is not a .md file`,
            variant: "destructive"
          });
          continue;
        }

        // Validate file size (5MB)
        if (file.size > 5 * 1024 * 1024) {
          toast({
            title: "File Too Large",
            description: `${file.name} exceeds 5MB`,
            variant: "destructive"
          });
          continue;
        }

        // Upload file to server
        try {
          const formData = new FormData();
          formData.append('file', file);

          const token = await window.Clerk?.session?.getToken();
          const headers: HeadersInit = {};
          if (token) {
            headers['Authorization'] = `Bearer ${token}`;
          }

          const response = await fetch('/api/brand-documents/upload', {
            method: 'POST',
            headers,
            body: formData,
          });

          if (!response.ok) {
            const errorData = await response.json();
            throw new Error(errorData.error || 'Upload failed');
          }

          const result = await response.json();
          
          // Add to uploaded files list
          setData(prev => ({
            ...prev,
            uploadedFiles: [...prev.uploadedFiles, {
              name: result.filename,
              url: result.url
            }]
          }));
          uploadCount++; // Increment successful upload count

          toast({
            title: "File Uploaded",
            description: `${file.name} uploaded successfully`,
          });
        } catch (error) {
          console.error('File upload error:', error);
          toast({
            title: "Upload Failed",
            description: error instanceof Error ? error.message : 'Failed to upload file',
            variant: "destructive"
          });
        }
      }
    } finally {
      setIsUploadingFiles(false);
      // Reset file input
      e.target.value = '';
    }
  };

  const removeFile = async (fileName: string) => {
    try {
      const token = await window.Clerk?.session?.getToken();
      const headers: HeadersInit = {};
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      }

      const response = await fetch(`/api/brand-documents/${encodeURIComponent(fileName)}`, {
        method: 'DELETE',
        headers,
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || 'Delete failed');
      }

      setData(prev => ({
        ...prev,
        uploadedFiles: prev.uploadedFiles.filter(f => f.name !== fileName)
      }));

      toast({
        title: "File Deleted",
        description: `${fileName} removed successfully`,
      });
    } catch (error) {
      console.error('File delete error:', error);
      toast({
        title: "Delete Failed",
        description: error instanceof Error ? error.message : 'Failed to delete file',
        variant: "destructive"
      });
    }
  };

  return (
    <div className="max-w-3xl mx-auto p-6" data-testid="onboarding-wizard">
      {/* Progress Header */}
      <div className="mb-8">
        <div className="flex items-center justify-between mb-4">
          <h1 className="text-2xl font-bold">Setup Your Account</h1>
          <Badge variant="outline" data-testid="badge-step-indicator">
            Step {currentStep + 1} of {steps.length}
          </Badge>
        </div>
        <Progress value={progress} className="mb-6" data-testid="progress-onboarding" />
        
        {/* Step indicators */}
        <div className="flex justify-between gap-2">
          {steps.map((step) => {
            const Icon = step.icon;
            const isActive = step.id === currentStep;
            const isCompleted = step.id < currentStep;
            
            return (
              <div key={step.id} className="flex flex-col items-center flex-1 min-w-0">
                <div className={`
                  flex items-center justify-center w-10 h-10 rounded-full border-2 mb-2
                  ${isCompleted ? 'bg-primary border-primary text-primary-foreground' :
                    isActive ? 'border-primary text-primary' : 'border-muted text-muted-foreground'}
                `}>
                  <Icon className="h-5 w-5" />
                </div>
                <span className={`text-xs text-center ${isActive ? 'font-medium' : 'text-muted-foreground'}`}>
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
          <CardTitle>{steps[currentStep].title}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          {/* Screen 0: Company Information */}
          {currentStep === 0 && (
            <div className="space-y-4">
              <div>
                <Label htmlFor="company-name">Company Name *</Label>
                <Input
                  id="company-name"
                  value={data.companyName}
                  onChange={(e) => setData(prev => ({ ...prev, companyName: e.target.value }))}
                  placeholder="Enter your company name"
                  data-testid="input-company-name"
                />
              </div>
              
              <div>
                <Label htmlFor="industry">Industry *</Label>
                <Select
                  value={data.industry}
                  onValueChange={(value) => setData(prev => ({ ...prev, industry: value }))}
                >
                  <SelectTrigger id="industry" data-testid="select-industry">
                    <SelectValue placeholder="Select your industry" />
                  </SelectTrigger>
                  <SelectContent>
                    {INDUSTRY_OPTIONS.map(option => (
                      <SelectItem key={option} value={option} data-testid={`option-industry-${option}`}>
                        {option}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              
              <div>
                <Label htmlFor="company-size">Company Size *</Label>
                <Select
                  value={data.companySize}
                  onValueChange={(value) => setData(prev => ({ ...prev, companySize: value }))}
                >
                  <SelectTrigger id="company-size" data-testid="select-company-size">
                    <SelectValue placeholder="Select company size" />
                  </SelectTrigger>
                  <SelectContent>
                    {COMPANY_SIZE_OPTIONS.map(option => (
                      <SelectItem key={option} value={option} data-testid={`option-size-${option}`}>
                        {option}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              
              <div>
                <Label htmlFor="description">Company Description (Optional)</Label>
                <Textarea
                  id="description"
                  value={data.description}
                  onChange={(e) => setData(prev => ({ ...prev, description: e.target.value }))}
                  placeholder="Tell us about your company..."
                  rows={4}
                  data-testid="textarea-description"
                />
              </div>
            </div>
          )}

          {/* Screen 1: Website Analysis */}
          {currentStep === 1 && (
            <div className="space-y-4">
              <div>
                <Label htmlFor="website-url">Website URL *</Label>
                <div className="flex gap-2">
                  <Input
                    id="website-url"
                    type="url"
                    value={data.websiteUrl}
                    onChange={(e) => {
                      setData(prev => ({ ...prev, websiteUrl: e.target.value }));
                      setAnalysisError(null);
                    }}
                    placeholder="https://example.com"
                    data-testid="input-website-url"
                  />
                  <Button
                    onClick={analyzeWebsite}
                    disabled={!data.websiteUrl || isAnalyzing}
                    data-testid="button-analyze-website"
                  >
                    {isAnalyzing ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        Analyzing...
                      </>
                    ) : (
                      "Analyze Website"
                    )}
                  </Button>
                </div>
                {analysisError && (
                  <div className="flex items-center gap-2 mt-2 text-sm text-destructive">
                    <AlertCircle className="h-4 w-4" />
                    <span data-testid="text-analysis-error">{analysisError}</span>
                  </div>
                )}
              </div>

              <div>
                <Label htmlFor="brand-voice">Brand Voice Summary</Label>
                <Textarea
                  id="brand-voice"
                  value={data.brandVoiceSummary}
                  onChange={(e) => setData(prev => ({ ...prev, brandVoiceSummary: e.target.value }))}
                  placeholder="Describe your brand's personality and communication style..."
                  rows={4}
                  data-testid="textarea-brand-voice"
                />
                <p className="text-sm text-muted-foreground mt-1">
                  {data.brandVoiceSummary ? "Edit as needed" : "Will be auto-filled after website analysis or enter manually"}
                </p>
              </div>
            </div>
          )}

          {/* Screen 2: Tone & Audience */}
          {currentStep === 2 && (
            <div className="space-y-4">
              <div>
                <Label>Tone Traits</Label>
                <p className="text-sm text-muted-foreground mb-3">
                  Select traits that describe your brand's tone
                </p>
                <div className="flex flex-wrap gap-2">
                  {TONE_TRAIT_OPTIONS.map(trait => (
                    <Badge
                      key={trait}
                      variant={data.toneTraits.includes(trait) ? "default" : "outline"}
                      className="cursor-pointer hover-elevate"
                      onClick={() => toggleArrayItem(
                        data.toneTraits,
                        trait,
                        (newTraits) => setData(prev => ({ ...prev, toneTraits: newTraits }))
                      )}
                      data-testid={`badge-tone-${trait}`}
                    >
                      {trait}
                    </Badge>
                  ))}
                </div>
              </div>

              <div>
                <Label htmlFor="target-audience">Target Audience</Label>
                <Textarea
                  id="target-audience"
                  value={data.targetAudience}
                  onChange={(e) => setData(prev => ({ ...prev, targetAudience: e.target.value }))}
                  placeholder="Describe who you're speaking to..."
                  rows={4}
                  data-testid="textarea-target-audience"
                />
              </div>
            </div>
          )}

          {/* Screen 3: Industries, Topics & Keywords */}
          {currentStep === 3 && (
            <div className="space-y-6">
              <div>
                <Label>Industries</Label>
                <p className="text-sm text-muted-foreground mb-3">
                  Select relevant industries
                </p>
                <div className="flex flex-wrap gap-2">
                  {INDUSTRY_OPTIONS.map(industry => (
                    <Badge
                      key={industry}
                      variant={data.industries.includes(industry) ? "default" : "outline"}
                      className="cursor-pointer hover-elevate"
                      onClick={() => toggleArrayItem(
                        data.industries,
                        industry,
                        (newIndustries) => setData(prev => ({ ...prev, industries: newIndustries }))
                      )}
                      data-testid={`badge-industry-${industry}`}
                    >
                      {industry}
                    </Badge>
                  ))}
                </div>
              </div>

              <div>
                <Label>Topics</Label>
                <p className="text-sm text-muted-foreground mb-3">
                  Select topics you focus on
                </p>
                <div className="flex flex-wrap gap-2">
                  {TOPIC_OPTIONS.map(topic => (
                    <Badge
                      key={topic}
                      variant={data.topics.includes(topic) ? "default" : "outline"}
                      className="cursor-pointer hover-elevate"
                      onClick={() => toggleArrayItem(
                        data.topics,
                        topic,
                        (newTopics) => setData(prev => ({ ...prev, topics: newTopics }))
                      )}
                      data-testid={`badge-topic-${topic}`}
                    >
                      {topic}
                    </Badge>
                  ))}
                </div>
              </div>

              <div>
                <Label htmlFor="keywords">Brand Keywords</Label>
                <p className="text-sm text-muted-foreground mb-2">
                  Enter keywords and press Enter to add
                </p>
                <Input
                  id="keywords"
                  value={keywordInput}
                  onChange={(e) => setKeywordInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addKeyword();
                    }
                  }}
                  placeholder="Type a keyword and press Enter"
                  data-testid="input-keyword"
                />
                <div className="flex flex-wrap gap-2 mt-3">
                  {data.brandKeywords.map(keyword => (
                    <Badge
                      key={keyword}
                      variant="secondary"
                      className="gap-1"
                      data-testid={`badge-keyword-${keyword}`}
                    >
                      {keyword}
                      <X
                        className="h-3 w-3 cursor-pointer hover:text-destructive"
                        onClick={() => removeKeyword(keyword)}
                        data-testid={`button-remove-keyword-${keyword}`}
                      />
                    </Badge>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Screen 4: Context & Documents */}
          {currentStep === 4 && (
            <div className="space-y-6">
              <div>
                <Label htmlFor="additional-context">Additional Context (Optional)</Label>
                <Textarea
                  id="additional-context"
                  value={data.additionalContext}
                  onChange={(e) => setData(prev => ({ ...prev, additionalContext: e.target.value }))}
                  placeholder="Any other relevant information about your brand..."
                  rows={4}
                  data-testid="textarea-additional-context"
                />
              </div>

              <div>
                <Label>Brand Documents (Optional)</Label>
                <p className="text-sm text-muted-foreground mb-3">
                  Upload .md files (max 5 files, 5MB each)
                </p>
                <div className="space-y-3">
                  <div className="flex items-center gap-2">
                    <Input
                      type="file"
                      accept=".md"
                      multiple
                      onChange={handleFileUpload}
                      disabled={data.uploadedFiles.length >= 5 || isUploadingFiles}
                      className="hidden"
                      id="file-upload"
                      data-testid="input-file-upload"
                    />
                    <Button
                      variant="outline"
                      onClick={() => document.getElementById("file-upload")?.click()}
                      disabled={data.uploadedFiles.length >= 5 || isUploadingFiles}
                      data-testid="button-upload-files"
                    >
                      {isUploadingFiles ? (
                        <>
                          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                          Uploading...
                        </>
                      ) : (
                        <>
                          <Upload className="mr-2 h-4 w-4" />
                          Upload Files
                        </>
                      )}
                    </Button>
                    <span className="text-sm text-muted-foreground">
                      {data.uploadedFiles.length}/5 files
                    </span>
                  </div>

                  {data.uploadedFiles.length > 0 && (
                    <div className="space-y-2">
                      {data.uploadedFiles.map((file, index) => (
                        <div
                          key={index}
                          className="flex items-center justify-between p-3 border rounded-md"
                          data-testid={`file-item-${index}`}
                        >
                          <div className="flex items-center gap-2">
                            <FileText className="h-4 w-4 text-muted-foreground" />
                            <span className="text-sm">{file.name}</span>
                          </div>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => removeFile(file.name)}
                            data-testid={`button-remove-file-${index}`}
                          >
                            <X className="h-4 w-4" />
                          </Button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Navigation Buttons */}
          <div className="flex justify-between pt-6 border-t">
            <Button
              variant="outline"
              onClick={handleBack}
              disabled={currentStep === 0 || saveProgressMutation.isPending}
              data-testid="button-back"
            >
              Back
            </Button>
            <Button
              onClick={handleNext}
              disabled={!isStepValid() || saveProgressMutation.isPending || completeOnboardingMutation.isPending}
              data-testid="button-next"
            >
              {saveProgressMutation.isPending || completeOnboardingMutation.isPending ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Saving...
                </>
              ) : currentStep === steps.length - 1 ? (
                "Complete Setup"
              ) : (
                "Next"
              )}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
