import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Activity, Loader2, CheckCircle2, XCircle, Sparkles } from "lucide-react";
import { formatDistanceToNow } from "date-fns";

type ContentRequestActive = {
  id: string;
  batchId: string | null;
  status: string;
  requestType: string;
  postsCount: number | null;
  progressDetail: string | null;
  requestedAt: string | null;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
};

type ActiveRequestsResponse = {
  activeRequests: ContentRequestActive[];
  recentlyCompleted: ContentRequestActive[];
  hasActive: boolean;
};

export function ActivityTracker() {
  const { data } = useQuery<ActiveRequestsResponse>({
    queryKey: ['/api/content-requests/active'],
    refetchInterval: (query) => {
      const d = query.state.data as ActiveRequestsResponse | undefined;
      return d?.hasActive ? 5000 : 30000;
    },
  });

  const activeRequests = data?.activeRequests || [];
  const recentlyCompleted = data?.recentlyCompleted || [];
  const hasActive = data?.hasActive || false;
  const totalItems = activeRequests.length + recentlyCompleted.length;

  const groupedActive = groupByBatch(activeRequests);
  const groupedRecent = groupByBatch(recentlyCompleted);

  if (totalItems === 0) {
    return null;
  }

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className="relative" data-testid="button-activity-tracker">
          <Activity className="h-5 w-5" />
          {hasActive && (
            <span className="absolute top-1 right-1 h-2.5 w-2.5 rounded-full bg-primary animate-pulse" />
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0" data-testid="popover-activity">
        <div className="p-4 border-b">
          <h3 className="font-semibold flex items-center gap-2">
            <Sparkles className="h-4 w-4" />
            AI Activity
          </h3>
          <p className="text-xs text-muted-foreground mt-1">
            {hasActive ? `${activeRequests.length} job${activeRequests.length !== 1 ? 's' : ''} in progress` : 'Recent activity'}
          </p>
        </div>
        <ScrollArea className="max-h-[350px]">
          <div className="p-2 space-y-1">
            {groupedActive.map(group => (
              <ActivityGroup key={group.key} group={group} />
            ))}
            {groupedRecent.length > 0 && groupedActive.length > 0 && (
              <div className="px-2 py-1">
                <span className="text-xs text-muted-foreground font-medium">Recently completed</span>
              </div>
            )}
            {groupedRecent.map(group => (
              <ActivityGroup key={group.key} group={group} />
            ))}
          </div>
        </ScrollArea>
      </PopoverContent>
    </Popover>
  );
}

type ActivityGroupData = {
  key: string;
  batchId: string | null;
  requests: ContentRequestActive[];
  isBatch: boolean;
};

function groupByBatch(requests: ContentRequestActive[]): ActivityGroupData[] {
  const batchMap = new Map<string, ContentRequestActive[]>();
  const singles: ContentRequestActive[] = [];

  requests.forEach(req => {
    if (req.batchId) {
      if (!batchMap.has(req.batchId)) {
        batchMap.set(req.batchId, []);
      }
      batchMap.get(req.batchId)!.push(req);
    } else {
      singles.push(req);
    }
  });

  const groups: ActivityGroupData[] = [];

  batchMap.forEach((reqs, batchId) => {
    groups.push({ key: batchId, batchId, requests: reqs, isBatch: true });
  });

  singles.forEach(req => {
    groups.push({ key: req.id, batchId: null, requests: [req], isBatch: false });
  });

  return groups;
}

function ActivityGroup({ group }: { group: ActivityGroupData }) {
  if (group.isBatch) {
    const completed = group.requests.filter(r => r.status === 'completed').length;
    const failed = group.requests.filter(r => r.status === 'failed').length;
    const processing = group.requests.filter(r => r.status === 'processing').length;
    const total = group.requests.length;
    const progress = total > 0 ? (completed / total) * 100 : 0;
    const isActive = processing > 0 || group.requests.some(r => r.status === 'pending');
    const allDone = completed + failed === total;
    const earliest = group.requests.reduce((min, r) =>
      new Date(r.createdAt) < new Date(min.createdAt) ? r : min
    );

    return (
      <div className="p-3 rounded-md border space-y-2" data-testid={`activity-batch-${group.batchId}`}>
        <div className="flex items-center gap-2">
          {isActive ? (
            <Loader2 className="h-4 w-4 animate-spin text-primary flex-shrink-0" />
          ) : allDone && failed === 0 ? (
            <CheckCircle2 className="h-4 w-4 text-green-600 flex-shrink-0" />
          ) : (
            <XCircle className="h-4 w-4 text-destructive flex-shrink-0" />
          )}
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium truncate">
              Batch generation
            </p>
            <p className="text-xs text-muted-foreground">
              {formatDistanceToNow(new Date(earliest.createdAt), { addSuffix: true })}
            </p>
          </div>
          <Badge variant="outline" className="text-xs flex-shrink-0">
            {completed}/{total}
          </Badge>
        </div>
        <Progress value={progress} className="h-1.5" />
        <div className="flex gap-1 flex-wrap">
          {processing > 0 && <Badge variant="default" className="text-xs">{processing} processing</Badge>}
          {failed > 0 && <Badge variant="destructive" className="text-xs">{failed} failed</Badge>}
        </div>
      </div>
    );
  }

  const req = group.requests[0];
  const isActive = req.status === 'pending' || req.status === 'processing';

  return (
    <div className="p-3 rounded-md border flex items-center gap-2" data-testid={`activity-single-${req.id}`}>
      {isActive ? (
        <Loader2 className="h-4 w-4 animate-spin text-primary flex-shrink-0" />
      ) : req.status === 'completed' ? (
        <CheckCircle2 className="h-4 w-4 text-green-600 flex-shrink-0" />
      ) : (
        <XCircle className="h-4 w-4 text-destructive flex-shrink-0" />
      )}
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium truncate">
          {req.progressDetail || (isActive ? 'Generating content...' : req.status === 'completed' ? 'Content ready' : 'Generation failed')}
        </p>
        <p className="text-xs text-muted-foreground">
          {formatDistanceToNow(new Date(req.createdAt), { addSuffix: true })}
        </p>
      </div>
      <Badge variant={isActive ? "default" : req.status === 'completed' ? "outline" : "destructive"} className="text-xs flex-shrink-0">
        {req.status}
      </Badge>
    </div>
  );
}
