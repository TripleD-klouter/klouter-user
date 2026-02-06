import { useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Calendar } from "@/components/ui/calendar";
import { Card, CardContent } from "@/components/ui/card";
import {
  Calendar as CalendarIcon,
  Sparkles,
  X,
  AlertCircle,
  Clock,
  CheckCircle2,
  Linkedin,
  Twitter,
  Instagram,
  Facebook,
  Users,
  ChevronRight,
  ChevronLeft,
  ArrowRight,
  Check,
  Pencil,
} from "lucide-react";
import { format, addDays, addWeeks, startOfWeek } from "date-fns";
import { useQuery } from "@tanstack/react-query";
import { ScrollArea } from "@/components/ui/scroll-area";

interface SocialProfile {
  id: string;
  platform: string;
  accountName: string;
  isConnected: boolean;
}

interface ScheduleBatchDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSchedule: (dates: Date[], postsPerDate: number, profileIds: string[]) => void;
  isScheduling?: boolean;
}

const platformConfig: Record<string, { icon: typeof Linkedin; name: string; color: string }> = {
  linkedin: { icon: Linkedin, name: "LinkedIn", color: "text-blue-600" },
  twitter: { icon: Twitter, name: "X (Twitter)", color: "text-gray-800 dark:text-gray-200" },
  instagram: { icon: Instagram, name: "Instagram", color: "text-pink-500" },
  facebook: { icon: Facebook, name: "Facebook", color: "text-blue-500" },
};

type QuickPreset = {
  id: string;
  label: string;
  description: string;
  getDates: () => Date[];
  postsPerDate: number;
};

const quickPresets: QuickPreset[] = [
  {
    id: "daily-week",
    label: "Daily (1 Week)",
    description: "1 post every day for 7 days",
    getDates: () => Array.from({ length: 7 }, (_, i) => addDays(new Date(), i + 1)),
    postsPerDate: 1,
  },
  {
    id: "3-week-3-weeks",
    label: "3/Week (3 Weeks)",
    description: "3 posts per week for 3 weeks",
    getDates: () => {
      const dates: Date[] = [];
      for (let week = 0; week < 3; week++) {
        const monday = addDays(startOfWeek(new Date(), { weekStartsOn: 1 }), week * 7 + 7);
        dates.push(monday);
        dates.push(addDays(monday, 2));
        dates.push(addDays(monday, 4));
      }
      return dates;
    },
    postsPerDate: 1,
  },
  {
    id: "weekly-month",
    label: "Weekly (4 Weeks)",
    description: "1 post per week for 4 weeks",
    getDates: () => Array.from({ length: 4 }, (_, i) => addWeeks(new Date(), i + 1)),
    postsPerDate: 1,
  },
  {
    id: "weekdays-2-weeks",
    label: "Weekdays (2 Weeks)",
    description: "1 post every weekday for 2 weeks",
    getDates: () => {
      const dates: Date[] = [];
      for (let day = 1; day <= 14; day++) {
        const date = addDays(new Date(), day);
        const dayOfWeek = date.getDay();
        if (dayOfWeek !== 0 && dayOfWeek !== 6) {
          dates.push(date);
        }
      }
      return dates;
    },
    postsPerDate: 1,
  },
];

type WizardStep = 1 | 2 | 3;

const STEP_LABELS = ["Schedule", "Profiles", "Review"];

function StepIndicator({ currentStep }: { currentStep: WizardStep }) {
  return (
    <div className="flex items-center justify-center gap-2 py-2">
      {STEP_LABELS.map((label, idx) => {
        const stepNum = (idx + 1) as WizardStep;
        const isActive = stepNum === currentStep;
        const isComplete = stepNum < currentStep;

        return (
          <div key={label} className="flex items-center gap-2">
            {idx > 0 && (
              <div
                className={`h-px w-8 transition-colors duration-300 ${
                  isComplete ? "bg-primary" : "bg-border"
                }`}
              />
            )}
            <div className="flex items-center gap-1.5">
              <div
                className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-medium transition-all duration-300 ${
                  isActive
                    ? "bg-primary text-primary-foreground"
                    : isComplete
                    ? "bg-primary/15 text-primary"
                    : "bg-muted text-muted-foreground"
                }`}
              >
                {isComplete ? <Check className="h-3.5 w-3.5" /> : stepNum}
              </div>
              <span
                className={`text-xs font-medium transition-colors duration-300 ${
                  isActive
                    ? "text-foreground"
                    : isComplete
                    ? "text-primary"
                    : "text-muted-foreground"
                }`}
              >
                {label}
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function ScheduleBatchDialog({ open, onOpenChange, onSchedule, isScheduling = false }: ScheduleBatchDialogProps) {
  const [step, setStep] = useState<WizardStep>(1);
  const [selectedDates, setSelectedDates] = useState<Date[]>([]);
  const [postsPerDate, setPostsPerDate] = useState<number>(1);
  const [activePreset, setActivePreset] = useState<string | null>(null);
  const [selectedProfileIds, setSelectedProfileIds] = useState<string[]>([]);
  const [showCustomCalendar, setShowCustomCalendar] = useState(false);

  const { data: tenantData } = useQuery<{ tenant: { autoApproveAIPosts: boolean } }>({
    queryKey: ["/api/tenants/current"],
  });

  const { data: accountsData } = useQuery<{ accounts: SocialProfile[] }>({
    queryKey: ["/api/social/accounts"],
  });

  const connectedProfiles = accountsData?.accounts?.filter((p) => p.isConnected) || [];
  const autoApprove = tenantData?.tenant?.autoApproveAIPosts ?? false;
  const totalPosts = selectedDates.length * postsPerDate * selectedProfileIds.length;

  const toggleProfile = (profileId: string) => {
    setSelectedProfileIds((prev) =>
      prev.includes(profileId) ? prev.filter((id) => id !== profileId) : [...prev, profileId]
    );
  };

  const selectAllProfiles = () => {
    if (selectedProfileIds.length === connectedProfiles.length) {
      setSelectedProfileIds([]);
    } else {
      setSelectedProfileIds(connectedProfiles.map((p) => p.id));
    }
  };

  const handlePresetClick = (preset: QuickPreset) => {
    setActivePreset(preset.id);
    setSelectedDates(preset.getDates());
    setPostsPerDate(preset.postsPerDate);
    setShowCustomCalendar(false);
  };

  const handleSchedule = () => {
    if (selectedDates.length === 0 || postsPerDate < 1 || selectedProfileIds.length === 0) return;
    onSchedule(selectedDates, postsPerDate, selectedProfileIds);
  };

  const resetForm = () => {
    setSelectedDates([]);
    setPostsPerDate(1);
    setActivePreset(null);
    setSelectedProfileIds([]);
    setShowCustomCalendar(false);
    setStep(1);
  };

  const handleClose = (open: boolean) => {
    if (!open && !isScheduling) {
      resetForm();
    }
    onOpenChange(open);
  };

  const canAdvanceFromStep1 = selectedDates.length > 0;
  const canAdvanceFromStep2 = selectedProfileIds.length > 0;

  const renderStep1 = () => (
    <div className="space-y-5 px-6 py-4">
      <div className="space-y-1">
        <h3 className="text-sm font-medium text-foreground">Quick Start</h3>
        <p className="text-xs text-muted-foreground">Pick a preset or build a custom schedule</p>
      </div>

      <div className="grid grid-cols-2 gap-3" role="radiogroup" aria-label="Schedule presets">
        {quickPresets.map((preset) => {
          const isSelected = activePreset === preset.id;
          return (
            <Card
              key={preset.id}
              className={`relative cursor-pointer overflow-visible hover-elevate transition-all duration-200 ${
                isSelected
                  ? "border-primary ring-1 ring-primary/30"
                  : ""
              }`}
              onClick={() => handlePresetClick(preset)}
              role="radio"
              aria-checked={isSelected}
              tabIndex={0}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handlePresetClick(preset); } }}
              data-testid={`button-preset-${preset.id}`}
            >
              <CardContent className="flex flex-col items-start gap-1.5 p-3">
                {isSelected && (
                  <div className="absolute right-2 top-2">
                    <Check className="h-3.5 w-3.5 text-primary" />
                  </div>
                )}
                <span className="text-sm font-medium text-foreground">{preset.label}</span>
                <span className="text-xs text-muted-foreground">{preset.description}</span>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <div className="relative flex items-center gap-3 py-1">
        <div className="flex-1 border-t" />
        <span className="text-xs text-muted-foreground">or</span>
        <div className="flex-1 border-t" />
      </div>

      {!showCustomCalendar ? (
        <Button
          variant="outline"
          className="w-full justify-between"
          onClick={() => {
            setShowCustomCalendar(true);
            setActivePreset(null);
          }}
          data-testid="button-custom-dates"
        >
          <span className="flex items-center gap-2">
            <CalendarIcon className="h-4 w-4" />
            Pick custom dates
          </span>
          <ChevronRight className="h-4 w-4" />
        </Button>
      ) : (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <Label className="text-sm font-medium">Custom Dates</Label>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setShowCustomCalendar(false);
                if (selectedDates.length === 0) setActivePreset(null);
              }}
            >
              <X className="h-3.5 w-3.5 mr-1" />
              Close
            </Button>
          </div>
          <div className="flex justify-center">
            <Calendar
              mode="multiple"
              selected={selectedDates}
              onSelect={(dates) => {
                setActivePreset(null);
                setSelectedDates(dates || []);
              }}
              disabled={(date) => date < new Date(new Date().setHours(0, 0, 0, 0))}
              className="rounded-md border"
              data-testid="calendar-date-picker"
            />
          </div>
        </div>
      )}

      {selectedDates.length > 0 && (
        <Card>
          <CardContent className="space-y-3 p-3">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-2">
                <CalendarIcon className="h-4 w-4 text-primary" />
                <span className="text-sm font-medium">{selectedDates.length} date{selectedDates.length !== 1 ? "s" : ""} selected</span>
              </div>
              <div className="flex flex-wrap gap-1">
                {selectedDates.slice(0, 3).map((date, i) => (
                  <Badge key={i} variant="secondary" className="text-xs">
                    {format(date, "MMM d")}
                  </Badge>
                ))}
                {selectedDates.length > 3 && (
                  <Badge variant="secondary" className="text-xs">
                    +{selectedDates.length - 3}
                  </Badge>
                )}
              </div>
            </div>

            <div className="flex items-center gap-3">
              <Label htmlFor="posts-per-date" className="text-sm whitespace-nowrap">
                Posts per date
              </Label>
              <Input
                id="posts-per-date"
                data-testid="input-posts-per-date"
                type="number"
                min="1"
                max="10"
                value={postsPerDate}
                onChange={(e) => setPostsPerDate(Math.max(1, parseInt(e.target.value) || 1))}
                className="w-20"
              />
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );

  const renderStep2 = () => (
    <div className="space-y-5 px-6 py-4">
      <div className="space-y-1">
        <h3 className="text-sm font-medium text-foreground">Where should we post?</h3>
        <p className="text-xs text-muted-foreground">
          Select the social profiles that will receive your {selectedDates.length * postsPerDate} scheduled post{selectedDates.length * postsPerDate !== 1 ? "s" : ""}
        </p>
      </div>

      {connectedProfiles.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-8 text-center">
          <Users className="h-10 w-10 text-muted-foreground/50 mb-3" />
          <p className="text-sm font-medium text-foreground">No connected profiles</p>
          <p className="text-xs text-muted-foreground mt-1">Connect a social account first to start posting</p>
        </div>
      ) : (
        <>
          <div className="flex items-center justify-between flex-wrap gap-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={selectAllProfiles}
              data-testid="button-select-all-profiles"
            >
              {selectedProfileIds.length === connectedProfiles.length ? "Deselect All" : "Select All"}
            </Button>
            <span className="text-xs text-muted-foreground">
              {selectedProfileIds.length} of {connectedProfiles.length} selected
            </span>
          </div>

          <div className="space-y-2" role="group" aria-label="Social profiles">
            {connectedProfiles.map((profile) => {
              const config = platformConfig[profile.platform as keyof typeof platformConfig];
              const Icon = config?.icon || Users;
              const isSelected = selectedProfileIds.includes(profile.id);

              return (
                <Card
                  key={profile.id}
                  className={`cursor-pointer overflow-visible hover-elevate transition-all duration-200 ${
                    isSelected
                      ? "border-primary ring-1 ring-primary/30"
                      : ""
                  }`}
                  onClick={() => toggleProfile(profile.id)}
                  role="checkbox"
                  aria-checked={isSelected}
                  aria-label={`${profile.accountName} on ${config?.name || profile.platform}`}
                  tabIndex={0}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleProfile(profile.id); } }}
                  data-testid={`profile-item-${profile.id}`}
                >
                  <CardContent className="flex items-center gap-3 p-3">
                    <div
                      className={`flex h-8 w-8 items-center justify-center rounded-full shrink-0 ${
                        isSelected ? "bg-primary/10" : "bg-muted"
                      }`}
                    >
                      <Icon className={`h-4 w-4 ${config?.color || "text-muted-foreground"}`} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium truncate text-foreground">{profile.accountName}</p>
                      <p className="text-xs text-muted-foreground">{config?.name || profile.platform}</p>
                    </div>
                    <div
                      className={`flex h-5 w-5 items-center justify-center rounded-full border-2 shrink-0 transition-all duration-200 ${
                        isSelected ? "border-primary bg-primary" : "border-muted-foreground/30"
                      }`}
                    >
                      {isSelected && <Check className="h-3 w-3 text-primary-foreground" />}
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </>
      )}
    </div>
  );

  const renderStep3 = () => {
    const contentPosts = selectedDates.length * postsPerDate;

    return (
      <div className="space-y-4 px-6 py-4">
        <div className="space-y-1">
          <h3 className="text-sm font-medium text-foreground">Review your batch</h3>
          <p className="text-xs text-muted-foreground">
            Confirm everything looks right before scheduling
          </p>
        </div>

        <div className="space-y-3">
          <Card>
            <CardContent className="p-3 space-y-2">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div className="flex items-center gap-2">
                  <Clock className="h-4 w-4 text-primary" />
                  <span className="text-sm font-medium">Schedule</span>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setStep(1)}
                  data-testid="button-edit-schedule"
                >
                  <Pencil className="h-3 w-3 mr-1" />
                  Edit
                </Button>
              </div>
              <div className="flex flex-wrap gap-1.5 pl-6">
                {selectedDates.slice(0, 8).map((date, index) => (
                  <Badge key={index} variant="secondary" className="text-xs" data-testid={`badge-date-${index}`}>
                    {format(date, "MMM d, yyyy")}
                  </Badge>
                ))}
                {selectedDates.length > 8 && (
                  <Badge variant="secondary" className="text-xs">+{selectedDates.length - 8} more</Badge>
                )}
              </div>
              <p className="text-xs text-muted-foreground pl-6">
                {postsPerDate} post{postsPerDate !== 1 ? "s" : ""} per date
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-3 space-y-2">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div className="flex items-center gap-2">
                  <Users className="h-4 w-4 text-primary" />
                  <span className="text-sm font-medium">
                    {selectedProfileIds.length} Profile{selectedProfileIds.length !== 1 ? "s" : ""}
                  </span>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setStep(2)}
                  data-testid="button-edit-profiles"
                >
                  <Pencil className="h-3 w-3 mr-1" />
                  Edit
                </Button>
              </div>
              <div className="flex flex-wrap gap-1.5 pl-6">
                {selectedProfileIds.map((profileId) => {
                  const profile = connectedProfiles.find((p) => p.id === profileId);
                  if (!profile) return null;
                  const config = platformConfig[profile.platform as keyof typeof platformConfig];
                  const Icon = config?.icon || Users;
                  return (
                    <Badge key={profileId} variant="secondary" className="text-xs gap-1">
                      <Icon className={`h-3 w-3 ${config?.color || "text-muted-foreground"}`} />
                      {profile.accountName}
                    </Badge>
                  );
                })}
              </div>
            </CardContent>
          </Card>

          <Card className="border-primary/20">
            <CardContent className="p-3">
              <div className="flex items-center gap-3">
                <Sparkles className="h-5 w-5 text-primary shrink-0" />
                <div className="flex-1">
                  <p className="text-sm font-medium text-foreground">
                    {totalPosts} AI post{totalPosts !== 1 ? "s" : ""} will be generated
                  </p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {contentPosts} content piece{contentPosts !== 1 ? "s" : ""} across {selectedProfileIds.length} profile{selectedProfileIds.length !== 1 ? "s" : ""}
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>

          <div
            className={`flex items-center gap-2.5 rounded-md border p-3 ${
              autoApprove
                ? "border-green-500/20 bg-green-500/5"
                : "border-orange-500/20 bg-orange-500/5"
            }`}
          >
            {autoApprove ? (
              <CheckCircle2 className="h-4 w-4 text-green-600 dark:text-green-400 shrink-0" />
            ) : (
              <AlertCircle className="h-4 w-4 text-orange-600 dark:text-orange-400 shrink-0" />
            )}
            <div>
              <p
                className={`text-sm font-medium ${
                  autoApprove
                    ? "text-green-700 dark:text-green-300"
                    : "text-orange-700 dark:text-orange-300"
                }`}
              >
                {autoApprove ? "Auto-Schedule Enabled" : "Approval Required"}
              </p>
              <p className="text-xs text-muted-foreground mt-0.5">
                {autoApprove
                  ? "Posts will be automatically scheduled once generated"
                  : "Posts will be added to approval queue for review"}
              </p>
            </div>
          </div>
        </div>
      </div>
    );
  };

  const renderSchedulingState = () => (
    <div className="flex flex-col items-center justify-center py-12 space-y-6 px-6" data-testid="loading-animation">
      <div className="relative">
        <div className="absolute inset-0 flex items-center justify-center">
          <Sparkles className="h-12 w-12 text-primary animate-pulse" />
        </div>
        <CalendarIcon className="h-20 w-20 text-primary/30 animate-pulse" />
      </div>
      <div className="text-center space-y-2">
        <p className="text-lg font-medium">Creating Batch Schedule...</p>
        <p className="text-sm text-muted-foreground">
          Scheduling {totalPosts} AI-generated post{totalPosts !== 1 ? "s" : ""}
        </p>
      </div>
      <div className="flex gap-1">
        <div className="h-2 w-2 bg-primary rounded-full animate-bounce" style={{ animationDelay: "0ms" }} />
        <div className="h-2 w-2 bg-primary rounded-full animate-bounce" style={{ animationDelay: "150ms" }} />
        <div className="h-2 w-2 bg-primary rounded-full animate-bounce" style={{ animationDelay: "300ms" }} />
      </div>
    </div>
  );

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-[520px] max-h-[85vh] gap-0 p-0 flex flex-col overflow-hidden">
        <div className="px-6 pt-6 pb-2 space-y-2 shrink-0">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <CalendarIcon className="h-5 w-5 text-primary" />
              Schedule Batch Posts
            </DialogTitle>
            <DialogDescription className="text-xs">
              The AI will create unique content for each scheduled post.
            </DialogDescription>
          </DialogHeader>

          {!isScheduling && <StepIndicator currentStep={step} />}
        </div>

        <ScrollArea className="flex-1 min-h-0">
          {isScheduling ? (
            renderSchedulingState()
          ) : (
            <>
              {step === 1 && renderStep1()}
              {step === 2 && renderStep2()}
              {step === 3 && renderStep3()}
            </>
          )}
        </ScrollArea>

        {!isScheduling && (
          <div className="flex items-center justify-between border-t px-6 py-4 shrink-0">
            {step === 1 ? (
              <Button
                variant="ghost"
                onClick={() => handleClose(false)}
                data-testid="button-cancel"
              >
                Cancel
              </Button>
            ) : (
              <Button
                variant="ghost"
                onClick={() => setStep((step - 1) as WizardStep)}
                data-testid="button-back"
              >
                <ChevronLeft className="h-4 w-4 mr-1" />
                Back
              </Button>
            )}

            {step < 3 ? (
              <Button
                onClick={() => setStep((step + 1) as WizardStep)}
                disabled={step === 1 ? !canAdvanceFromStep1 : !canAdvanceFromStep2}
                data-testid="button-next"
              >
                Continue
                <ArrowRight className="h-4 w-4 ml-1" />
              </Button>
            ) : (
              <Button
                onClick={handleSchedule}
                disabled={selectedDates.length === 0 || postsPerDate < 1 || selectedProfileIds.length === 0}
                data-testid="button-schedule-batch"
              >
                <Sparkles className="mr-2 h-4 w-4" />
                Schedule {totalPosts} Post{totalPosts !== 1 ? "s" : ""}
              </Button>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
