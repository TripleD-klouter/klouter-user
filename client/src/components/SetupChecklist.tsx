import { useState } from "react";
import { useLocation } from "wouter";
import { Card, CardHeader, CardTitle, CardContent, CardFooter } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CheckCircle2, Circle } from "lucide-react";
import { HelpTooltip } from "@/components/HelpTooltip";

const DISMISSED_KEY = "klouter-setup-dismissed";

interface ChecklistItem {
  label: string;
  completed: boolean;
  href: string;
}

interface SetupData {
  hasConnectedAccount: boolean;
  hasBrandProfile: boolean;
  hasPosts: boolean;
  hasScheduled: boolean;
}

interface SetupChecklistProps {
  setupData?: SetupData;
}

export function SetupChecklist({ setupData }: SetupChecklistProps) {
  const [, setLocation] = useLocation();
  const [dismissed, setDismissed] = useState(() => {
    return localStorage.getItem(DISMISSED_KEY) === "true";
  });

  if (dismissed || !setupData) return null;

  const items: ChecklistItem[] = [
    { label: "Connect a social account", completed: setupData.hasConnectedAccount, href: "/accounts" },
    { label: "Set up your brand profile", completed: setupData.hasBrandProfile, href: "/settings" },
    { label: "Create your first post", completed: setupData.hasPosts, href: "/compose" },
    { label: "Schedule content", completed: setupData.hasScheduled, href: "/posts?tab=calendar" },
  ];

  const completedCount = items.filter((i) => i.completed).length;
  const allComplete = completedCount === items.length;

  const handleDismiss = () => {
    localStorage.setItem(DISMISSED_KEY, "true");
    setDismissed(true);
  };

  return (
    <Card data-testid="card-setup-checklist">
      <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 pb-2">
        <CardTitle className="flex items-center gap-2">
          Get Started
          <HelpTooltip content="Complete these steps to set up your account. You can dismiss this checklist once you're done." />
        </CardTitle>
        <Badge variant="secondary">{completedCount} of {items.length} complete</Badge>
      </CardHeader>
      <CardContent>
        {allComplete ? (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              You're all set up! You've completed all the getting started steps.
            </p>
          </div>
        ) : (
          <ul className="space-y-2">
            {items.map((item) => (
              <li key={item.label}>
                {item.completed ? (
                  <div className="flex items-center gap-2 py-1.5">
                    <CheckCircle2 className="h-5 w-5 text-green-600 shrink-0" />
                    <span className="text-sm text-muted-foreground line-through">{item.label}</span>
                  </div>
                ) : (
                  <button
                    onClick={() => setLocation(item.href)}
                    className="flex items-center gap-2 py-1.5 w-full text-left rounded-md hover-elevate active-elevate-2"
                  >
                    <Circle className="h-5 w-5 text-muted-foreground shrink-0" />
                    <span className="text-sm">{item.label}</span>
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
      {allComplete && (
        <CardFooter>
          <Button variant="outline" size="sm" onClick={handleDismiss}>
            Dismiss
          </Button>
        </CardFooter>
      )}
    </Card>
  );
}
