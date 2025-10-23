import { useState, useEffect } from "react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Calendar } from "@/components/ui/calendar";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Calendar as CalendarIcon, Sparkles, X, AlertCircle, Clock, CheckCircle2 } from "lucide-react";
import { format, addDays, addWeeks, startOfWeek, endOfWeek, isSameDay } from "date-fns";
import { useQuery } from "@tanstack/react-query";

interface ScheduleBatchDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSchedule: (dates: Date[], postsPerDate: number) => void;
  isScheduling?: boolean;
}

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

export function ScheduleBatchDialog({ open, onOpenChange, onSchedule, isScheduling = false }: ScheduleBatchDialogProps) {
  const [selectedDates, setSelectedDates] = useState<Date[]>([]);
  const [postsPerDate, setPostsPerDate] = useState<number>(1);
  const [activePreset, setActivePreset] = useState<string | null>(null);

  const { data: tenantData } = useQuery<{ tenant: { autoApproveAIPosts: boolean } }>({
    queryKey: ['/api/tenants/current'],
  });

  const autoApprove = tenantData?.tenant?.autoApproveAIPosts ?? false;

  const handleSelectDate = (date: Date | undefined) => {
    if (!date) return;
    
    setActivePreset(null);
    
    const isSelected = selectedDates.some(d => isSameDay(d, date));
    if (isSelected) {
      setSelectedDates(selectedDates.filter(d => !isSameDay(d, date)));
    } else {
      setSelectedDates([...selectedDates, date].sort((a, b) => a.getTime() - b.getTime()));
    }
  };

  const handlePresetClick = (preset: QuickPreset) => {
    setActivePreset(preset.id);
    setSelectedDates(preset.getDates());
    setPostsPerDate(preset.postsPerDate);
  };

  const handleSchedule = () => {
    if (selectedDates.length === 0 || postsPerDate < 1) return;
    onSchedule(selectedDates, postsPerDate);
  };

  const totalPosts = selectedDates.length * postsPerDate;

  const resetForm = () => {
    setSelectedDates([]);
    setPostsPerDate(1);
    setActivePreset(null);
  };

  const handleClose = (open: boolean) => {
    if (!open && !isScheduling) {
      resetForm();
    }
    onOpenChange(open);
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-[700px] max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CalendarIcon className="h-5 w-5 text-primary" />
            Schedule Batch Posts
          </DialogTitle>
          <DialogDescription>
            Select dates and generate multiple AI posts at once. The AI will create unique content for each scheduled post.
          </DialogDescription>
        </DialogHeader>

        {!isScheduling ? (
          <div className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle className="text-sm font-medium flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-primary" />
                  Quick Presets
                </CardTitle>
                <CardDescription>Common scheduling patterns to get started quickly</CardDescription>
              </CardHeader>
              <CardContent className="grid grid-cols-2 gap-3">
                {quickPresets.map((preset) => (
                  <Button
                    key={preset.id}
                    variant={activePreset === preset.id ? "default" : "outline"}
                    className="h-auto flex-col items-start gap-1 p-3"
                    onClick={() => handlePresetClick(preset)}
                    data-testid={`button-preset-${preset.id}`}
                  >
                    <span className="font-medium">{preset.label}</span>
                    <span className="text-xs text-muted-foreground font-normal whitespace-normal text-left">
                      {preset.description}
                    </span>
                  </Button>
                ))}
              </CardContent>
            </Card>

            <div className="space-y-3">
              <Label className="text-sm font-medium">Select Dates</Label>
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

            {selectedDates.length > 0 && (
              <div className="space-y-3">
                <Label htmlFor="posts-per-date">Posts Per Date</Label>
                <Input
                  id="posts-per-date"
                  data-testid="input-posts-per-date"
                  type="number"
                  min="1"
                  max="10"
                  value={postsPerDate}
                  onChange={(e) => setPostsPerDate(Math.max(1, parseInt(e.target.value) || 1))}
                />
              </div>
            )}

            {selectedDates.length > 0 && (
              <Card>
                <CardContent className="pt-6 space-y-3">
                  <div className="flex items-start gap-3">
                    <Clock className="h-5 w-5 text-muted-foreground mt-0.5" />
                    <div className="flex-1">
                      <p className="text-sm font-medium">Selected Dates ({selectedDates.length})</p>
                      <div className="flex flex-wrap gap-2 mt-2">
                        {selectedDates.slice(0, 10).map((date, index) => (
                          <Badge key={index} variant="secondary" className="gap-1" data-testid={`badge-date-${index}`}>
                            {format(date, "MMM d, yyyy")}
                            <button
                              onClick={() => handleSelectDate(date)}
                              className="ml-1 hover:bg-accent rounded-full"
                              data-testid={`button-remove-date-${index}`}
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </Badge>
                        ))}
                        {selectedDates.length > 10 && (
                          <Badge variant="secondary">+{selectedDates.length - 10} more</Badge>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-start gap-3 pt-3 border-t">
                    <Sparkles className="h-5 w-5 text-primary mt-0.5" />
                    <div className="flex-1">
                      <p className="text-sm font-medium">Total Posts: {totalPosts}</p>
                      <p className="text-xs text-muted-foreground mt-1">
                        {postsPerDate} post{postsPerDate !== 1 ? 's' : ''} per date × {selectedDates.length} date{selectedDates.length !== 1 ? 's' : ''}
                      </p>
                    </div>
                  </div>

                  <div className={`flex items-start gap-3 pt-3 border-t ${autoApprove ? 'text-green-600 dark:text-green-400' : 'text-orange-600 dark:text-orange-400'}`}>
                    {autoApprove ? (
                      <CheckCircle2 className="h-5 w-5 mt-0.5" />
                    ) : (
                      <AlertCircle className="h-5 w-5 mt-0.5" />
                    )}
                    <div className="flex-1">
                      <p className="text-sm font-medium">
                        {autoApprove ? 'Auto-Schedule Enabled' : 'Approval Required'}
                      </p>
                      <p className="text-xs text-muted-foreground mt-1">
                        {autoApprove 
                          ? 'Posts will be automatically scheduled once generated'
                          : 'Posts will be added to approval queue for review before scheduling'}
                      </p>
                    </div>
                  </div>
                </CardContent>
              </Card>
            )}
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center py-12 space-y-6" data-testid="loading-animation">
            <div className="relative">
              <div className="absolute inset-0 flex items-center justify-center">
                <Sparkles className="h-12 w-12 text-primary animate-pulse" />
              </div>
              <CalendarIcon className="h-20 w-20 text-primary/30 animate-pulse" />
            </div>
            <div className="text-center space-y-2">
              <p className="text-lg font-medium">Creating Batch Schedule...</p>
              <p className="text-sm text-muted-foreground">
                Scheduling {totalPosts} AI-generated posts
              </p>
            </div>
            <div className="flex gap-1">
              <div className="h-2 w-2 bg-primary rounded-full animate-bounce" style={{ animationDelay: '0ms' }}></div>
              <div className="h-2 w-2 bg-primary rounded-full animate-bounce" style={{ animationDelay: '150ms' }}></div>
              <div className="h-2 w-2 bg-primary rounded-full animate-bounce" style={{ animationDelay: '300ms' }}></div>
            </div>
          </div>
        )}

        {!isScheduling && (
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => handleClose(false)}
              disabled={isScheduling}
              data-testid="button-cancel"
            >
              Cancel
            </Button>
            <Button
              onClick={handleSchedule}
              disabled={isScheduling || selectedDates.length === 0 || postsPerDate < 1}
              data-testid="button-schedule-batch"
            >
              <Sparkles className="mr-2 h-4 w-4" />
              Schedule {totalPosts} Post{totalPosts !== 1 ? 's' : ''}
            </Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}
