import { useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { X, Plus, Sparkles, Loader2 } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

interface AIGenerateDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onGenerate: (preferences: AIPreferences) => void;
  isGenerating?: boolean;
  generationStatus?: string;
}

export interface AIPreferences {
  type: "single" | "batch";
  topics: string[];
  tone: string;
  targetAudience?: string;
  additionalContext?: string;
  postsCount?: number;
  timeframe?: string;
}

export function AIGenerateDialog({ open, onOpenChange, onGenerate, isGenerating = false, generationStatus }: AIGenerateDialogProps) {
  const [generationType, setGenerationType] = useState<"single" | "batch">("single");
  const [topics, setTopics] = useState<string[]>([]);
  const [currentTopic, setCurrentTopic] = useState("");
  const [tone, setTone] = useState<string>("professional");
  const [targetAudience, setTargetAudience] = useState("");
  const [additionalContext, setAdditionalContext] = useState("");
  const [postsCount, setPostsCount] = useState("5");
  const [timeframe, setTimeframe] = useState("week");

  const handleAddTopic = () => {
    if (currentTopic.trim() && !topics.includes(currentTopic.trim())) {
      setTopics([...topics, currentTopic.trim()]);
      setCurrentTopic("");
    }
  };

  const handleRemoveTopic = (topicToRemove: string) => {
    setTopics(topics.filter(topic => topic !== topicToRemove));
  };

  const handleGenerate = () => {
    const preferences: AIPreferences = {
      type: generationType,
      topics,
      tone,
      targetAudience: targetAudience || undefined,
      additionalContext: additionalContext || undefined,
    };

    if (generationType === "batch") {
      const count = parseInt(postsCount);
      if (isNaN(count) || count < 1 || count > 30) {
        return;
      }
      preferences.postsCount = count;
      preferences.timeframe = timeframe;
    }

    onGenerate(preferences);
  };

  const resetForm = () => {
    setGenerationType("single");
    setTopics([]);
    setCurrentTopic("");
    setTone("professional");
    setTargetAudience("");
    setAdditionalContext("");
    setPostsCount("5");
    setTimeframe("week");
  };

  const handleClose = (open: boolean) => {
    if (!open && !isGenerating) {
      resetForm();
    }
    onOpenChange(open);
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-[600px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-primary" />
            Generate AI Content
          </DialogTitle>
          <DialogDescription>
            {isGenerating ? "Your AI content is being created..." : "Provide your preferences and let AI create engaging social media content for you"}
          </DialogDescription>
        </DialogHeader>

        {isGenerating ? (
          <div className="flex flex-col items-center justify-center py-12 space-y-6" data-testid="loading-animation">
            <div className="relative">
              <div className="absolute inset-0 flex items-center justify-center">
                <Sparkles className="h-12 w-12 text-primary animate-pulse" />
              </div>
              <Loader2 className="h-20 w-20 text-primary/30 animate-spin" />
            </div>
            <div className="text-center space-y-2">
              <p className="text-lg font-medium" data-testid="text-generation-status">
                {generationStatus || "Generating..."}
              </p>
              <p className="text-sm text-muted-foreground">
                This usually takes a few moments
              </p>
            </div>
            <div className="flex gap-1">
              <div className="h-2 w-2 bg-primary rounded-full animate-bounce" style={{ animationDelay: '0ms' }}></div>
              <div className="h-2 w-2 bg-primary rounded-full animate-bounce" style={{ animationDelay: '150ms' }}></div>
              <div className="h-2 w-2 bg-primary rounded-full animate-bounce" style={{ animationDelay: '300ms' }}></div>
            </div>
          </div>
        ) : (
          <Tabs value={generationType} onValueChange={(v) => setGenerationType(v as "single" | "batch")} className="w-full">
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="single" data-testid="tab-single-post">Single Post</TabsTrigger>
            <TabsTrigger value="batch" data-testid="tab-batch-posts">Multiple Posts</TabsTrigger>
          </TabsList>

          <TabsContent value="single" className="space-y-4 pt-4">
            <div className="space-y-2">
              <Label htmlFor="topics-single">Topics (Optional)</Label>
              <div className="flex gap-2">
                <Input
                  id="topics-single"
                  data-testid="input-topic"
                  placeholder="e.g., Product Launch, Industry Trends"
                  value={currentTopic}
                  onChange={(e) => setCurrentTopic(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddTopic();
                    }
                  }}
                />
                <Button 
                  type="button" 
                  variant="outline" 
                  size="icon"
                  onClick={handleAddTopic}
                  disabled={!currentTopic.trim()}
                  data-testid="button-add-topic"
                >
                  <Plus className="h-4 w-4" />
                </Button>
              </div>
              {topics.length > 0 && (
                <div className="flex flex-wrap gap-2 mt-2">
                  {topics.map((topic) => (
                    <Badge key={topic} variant="secondary" className="gap-1" data-testid={`badge-topic-${topic}`}>
                      {topic}
                      <button
                        onClick={() => handleRemoveTopic(topic)}
                        className="ml-1 hover:bg-accent rounded-full"
                        data-testid={`button-remove-topic-${topic}`}
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </Badge>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="tone-single">Tone</Label>
              <Select value={tone} onValueChange={setTone}>
                <SelectTrigger id="tone-single" data-testid="select-tone">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="professional">Professional</SelectItem>
                  <SelectItem value="casual">Casual</SelectItem>
                  <SelectItem value="friendly">Friendly</SelectItem>
                  <SelectItem value="authoritative">Authoritative</SelectItem>
                  <SelectItem value="conversational">Conversational</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="audience-single">Target Audience (Optional)</Label>
              <Input
                id="audience-single"
                data-testid="input-audience"
                placeholder="e.g., Tech professionals, Small business owners"
                value={targetAudience}
                onChange={(e) => setTargetAudience(e.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="context-single">Additional Context (Optional)</Label>
              <Textarea
                id="context-single"
                data-testid="textarea-context"
                placeholder="Any specific instructions or context for the AI..."
                value={additionalContext}
                onChange={(e) => setAdditionalContext(e.target.value)}
                rows={3}
              />
            </div>
          </TabsContent>

          <TabsContent value="batch" className="space-y-4 pt-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="posts-count">Number of Posts</Label>
                <Input
                  id="posts-count"
                  data-testid="input-posts-count"
                  type="number"
                  min="1"
                  max="30"
                  value={postsCount}
                  onChange={(e) => setPostsCount(e.target.value)}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="timeframe">Timeframe</Label>
                <Select value={timeframe} onValueChange={setTimeframe}>
                  <SelectTrigger id="timeframe" data-testid="select-timeframe">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="day">Daily</SelectItem>
                    <SelectItem value="week">Weekly</SelectItem>
                    <SelectItem value="2weeks">Bi-weekly</SelectItem>
                    <SelectItem value="month">Monthly</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="topics-batch">Topics (Optional)</Label>
              <div className="flex gap-2">
                <Input
                  id="topics-batch"
                  data-testid="input-topic-batch"
                  placeholder="e.g., Product Launch, Industry Trends"
                  value={currentTopic}
                  onChange={(e) => setCurrentTopic(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddTopic();
                    }
                  }}
                />
                <Button 
                  type="button" 
                  variant="outline" 
                  size="icon"
                  onClick={handleAddTopic}
                  disabled={!currentTopic.trim()}
                  data-testid="button-add-topic-batch"
                >
                  <Plus className="h-4 w-4" />
                </Button>
              </div>
              {topics.length > 0 && (
                <div className="flex flex-wrap gap-2 mt-2">
                  {topics.map((topic) => (
                    <Badge key={topic} variant="secondary" className="gap-1" data-testid={`badge-topic-batch-${topic}`}>
                      {topic}
                      <button
                        onClick={() => handleRemoveTopic(topic)}
                        className="ml-1 hover:bg-accent rounded-full"
                        data-testid={`button-remove-topic-batch-${topic}`}
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </Badge>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="tone-batch">Tone</Label>
              <Select value={tone} onValueChange={setTone}>
                <SelectTrigger id="tone-batch" data-testid="select-tone-batch">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="professional">Professional</SelectItem>
                  <SelectItem value="casual">Casual</SelectItem>
                  <SelectItem value="friendly">Friendly</SelectItem>
                  <SelectItem value="authoritative">Authoritative</SelectItem>
                  <SelectItem value="conversational">Conversational</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="audience-batch">Target Audience (Optional)</Label>
              <Input
                id="audience-batch"
                data-testid="input-audience-batch"
                placeholder="e.g., Tech professionals, Small business owners"
                value={targetAudience}
                onChange={(e) => setTargetAudience(e.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="context-batch">Additional Context (Optional)</Label>
              <Textarea
                id="context-batch"
                data-testid="textarea-context-batch"
                placeholder="Any specific instructions or context for the AI..."
                value={additionalContext}
                onChange={(e) => setAdditionalContext(e.target.value)}
                rows={3}
              />
            </div>
          </TabsContent>
        </Tabs>
        )}

        {!isGenerating && (
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => handleClose(false)}
              disabled={isGenerating}
              data-testid="button-cancel"
            >
              Cancel
            </Button>
            <Button
              onClick={handleGenerate}
              disabled={
                isGenerating || 
                (generationType === "batch" && (isNaN(parseInt(postsCount)) || parseInt(postsCount) < 1 || parseInt(postsCount) > 30))
              }
              data-testid="button-generate"
            >
              <Sparkles className="mr-2 h-4 w-4" />
              Generate {generationType === "batch" ? `${postsCount} Posts` : "Post"}
            </Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}
