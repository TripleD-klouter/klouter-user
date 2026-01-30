import { useEffect, useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { supabase } from "@/lib/supabase";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { Calendar, CheckCircle2, Clock, XCircle, Loader2, AlertTriangle, RefreshCw } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { useToast } from "@/hooks/use-toast";

type ContentRequest = {
  id: string;
  batchId: string | null;
  status: string;
  scheduledFor: string;
  createdAt: string;
};

type BatchStatus = {
  batchId: string;
  total: number;
  completed: number;
  failed: number;
  pending: number;
  processing: number;
  createdAt: string;
  requests: ContentRequest[];
};

export function BatchStatusTracker() {
  const [activeBatches, setActiveBatches] = useState<BatchStatus[]>([]);
  const { toast } = useToast();

  const { data: tenantData } = useQuery<{ tenant: { id: string } }>({
    queryKey: ['/api/tenants/current'],
  });

  const { data: requestsData } = useQuery<{ contentRequests: ContentRequest[] }>({
    queryKey: ['/api/content-requests'],
  });

  // Mutation to check for stale requests
  const checkStaleMutation = useMutation({
    mutationFn: async () => {
      return await apiRequest('POST', '/api/ai/check-stale-requests');
    },
    onSuccess: async (response) => {
      const data = await response.json();
      if (data.markedAsFailed > 0) {
        toast({
          title: "Failed requests detected",
          description: `${data.markedAsFailed} stale request(s) were marked as failed.`,
          variant: "destructive",
        });
      } else {
        toast({
          title: "All clear",
          description: "No stale requests found.",
        });
      }
      queryClient.invalidateQueries({ queryKey: ['/api/content-requests'] });
      queryClient.invalidateQueries({ queryKey: ['/api/notifications'] });
    },
    onError: (error) => {
      console.error('Error checking stale requests:', error);
      toast({
        title: "Error",
        description: "Failed to check for stale requests.",
        variant: "destructive",
      });
    },
  });

  useEffect(() => {
    if (!requestsData?.contentRequests) return;

    const requests = requestsData.contentRequests;
    const batchMap = new Map<string, ContentRequest[]>();

    requests.forEach((req) => {
      if (req.batchId) {
        if (!batchMap.has(req.batchId)) {
          batchMap.set(req.batchId, []);
        }
        batchMap.get(req.batchId)!.push(req);
      }
    });

    const batches: BatchStatus[] = Array.from(batchMap.entries())
      .map(([batchId, reqs]) => {
        const completed = reqs.filter(r => r.status === 'completed').length;
        const failed = reqs.filter(r => r.status === 'failed').length;
        const processing = reqs.filter(r => r.status === 'processing').length;
        const pending = reqs.filter(r => r.status === 'pending').length;

        return {
          batchId,
          total: reqs.length,
          completed,
          failed,
          pending,
          processing,
          createdAt: reqs[0].createdAt,
          requests: reqs,
        };
      })
      // Show batches that are active (pending/processing) OR have failures
      .filter(batch => batch.pending > 0 || batch.processing > 0 || batch.failed > 0)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, 5);

    setActiveBatches(batches);
  }, [requestsData]);

  useEffect(() => {
    if (!tenantData?.tenant?.id) return;

    const tenantId = tenantData.tenant.id;
    const channel = supabase
      .channel(`batch_status_${tenantId}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'content_requests',
          filter: `tenant_id=eq.${tenantId}`,
        },
        () => {
          queryClient.invalidateQueries({ queryKey: ['/api/content-requests'] });
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [tenantData?.tenant?.id]);

  // Check for potentially stale batches (older than 10 minutes with pending/processing status)
  const hasStaleRequests = (batch: BatchStatus) => {
    const createdAt = new Date(batch.createdAt);
    const tenMinutesAgo = new Date(Date.now() - 10 * 60 * 1000);
    return createdAt < tenMinutesAgo && (batch.pending > 0 || batch.processing > 0);
  };

  if (activeBatches.length === 0) {
    return null;
  }

  const getStatusIcon = (batch: BatchStatus) => {
    if (batch.failed > 0) {
      return <XCircle className="h-4 w-4 text-destructive" />;
    }
    if (hasStaleRequests(batch)) {
      return <AlertTriangle className="h-4 w-4 text-yellow-500" />;
    }
    if (batch.processing > 0) {
      return <Loader2 className="h-4 w-4 animate-spin text-primary" />;
    }
    if (batch.completed === batch.total) {
      return <CheckCircle2 className="h-4 w-4 text-green-600" />;
    }
    return <Clock className="h-4 w-4 text-muted-foreground" />;
  };

  const getStatusText = (batch: BatchStatus) => {
    if (batch.failed > 0) {
      return `${batch.failed} request${batch.failed > 1 ? 's' : ''} failed`;
    }
    if (hasStaleRequests(batch)) {
      return "May have stalled - check N8N workflow";
    }
    if (batch.processing > 0) {
      return `Processing ${batch.processing} of ${batch.total}`;
    }
    if (batch.completed === batch.total) {
      return "Completed";
    }
    return `${batch.pending} pending`;
  };

  // Check if any batch has stale requests
  const hasStale = activeBatches.some(batch => hasStaleRequests(batch));

  return (
    <Card className="p-4" data-testid="card-batch-status">
      <div className="flex items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2">
          <Calendar className="h-5 w-5" />
          <h3 className="font-semibold">Active Batches</h3>
        </div>
        {hasStale && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => checkStaleMutation.mutate()}
            disabled={checkStaleMutation.isPending}
            data-testid="button-check-stale"
          >
            {checkStaleMutation.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin mr-1" />
            ) : (
              <RefreshCw className="h-4 w-4 mr-1" />
            )}
            Check issues
          </Button>
        )}
      </div>
      
      <ScrollArea className="max-h-[300px]">
        <div className="space-y-3">
          {activeBatches.map((batch) => {
            const progress = (batch.completed / batch.total) * 100;
            
            return (
              <div 
                key={batch.batchId} 
                className="p-3 rounded-md border space-y-2"
                data-testid={`batch-${batch.batchId}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 flex-1 min-w-0">
                    {getStatusIcon(batch)}
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium truncate">
                        Batch {batch.batchId.slice(0, 8)}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {formatDistanceToNow(new Date(batch.createdAt), { addSuffix: true })}
                      </p>
                    </div>
                  </div>
                  <Badge variant="outline" className="text-xs">
                    {batch.completed}/{batch.total}
                  </Badge>
                </div>

                <Progress value={progress} className="h-2" />

                <div className="flex items-center gap-2 flex-wrap text-xs">
                  {hasStaleRequests(batch) && (
                    <Badge variant="outline" className="text-xs text-yellow-600 border-yellow-500 dark:text-yellow-400">
                      Possibly stalled
                    </Badge>
                  )}
                  {batch.failed > 0 && (
                    <Badge variant="destructive" className="text-xs">
                      {batch.failed} failed
                    </Badge>
                  )}
                  {batch.processing > 0 && (
                    <Badge variant="default" className="text-xs">
                      {batch.processing} processing
                    </Badge>
                  )}
                  {batch.pending > 0 && (
                    <Badge variant="secondary" className="text-xs">
                      {batch.pending} pending
                    </Badge>
                  )}
                  {batch.completed > 0 && (
                    <Badge variant="outline" className="text-xs text-green-600 border-green-600">
                      {batch.completed} done
                    </Badge>
                  )}
                </div>

                <p className="text-xs text-muted-foreground">
                  {getStatusText(batch)}
                </p>
              </div>
            );
          })}
        </div>
      </ScrollArea>
    </Card>
  );
}
