import { useQueryClient } from '@tanstack/react-query';
import { recordInteraction } from './useSaved';

/**
 * "Not for me": records a dismiss (so the issue is never recommended again, and the feedback trains
 * future recommendations) and removes it from every cached recommendation list right away.
 */
export function useDismissRecommendation(context) {
  const queryClient = useQueryClient();

  return (issueId) => {
    recordInteraction('issue', issueId, 'dismiss', context);
    queryClient.setQueriesData({ queryKey: ['recommendations', 'issues'] }, (data) =>
      data ? { ...data, issues: data.issues.filter((issue) => issue._id !== issueId) } : data
    );
  };
}
