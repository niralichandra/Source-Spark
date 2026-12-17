import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import api from '../api';

const IDS_KEY = ['me', 'saved', 'ids'];
const EMPTY = { issue: [], project: [] };

/** Bookmark state for every list, from one small request, with optimistic toggling. */
export function useSaved() {
  const queryClient = useQueryClient();
  const ids = useQuery({
    queryKey: IDS_KEY,
    queryFn: ({ signal }) => api.get('/me/saved/ids', { signal }).then((res) => res.data),
    staleTime: 5 * 60 * 1000,
  });

  const toggle = useMutation({
    mutationFn: ({ itemType, itemId, saved }) =>
      saved ? api.delete(`/me/saved/${itemType}/${itemId}`) : api.post('/me/saved', { itemType, itemId }),
    onMutate: async ({ itemType, itemId, saved }) => {
      await queryClient.cancelQueries({ queryKey: IDS_KEY });
      const previous = queryClient.getQueryData(IDS_KEY);
      queryClient.setQueryData(IDS_KEY, (current = EMPTY) => ({
        ...current,
        [itemType]: saved ? current[itemType].filter((id) => id !== itemId) : [...current[itemType], itemId],
      }));
      return { previous };
    },
    onError: (error, variables, context) => {
      queryClient.setQueryData(IDS_KEY, context?.previous);
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['me', 'saved'] });
    },
  });

  const isSaved = (itemType, itemId) => (ids.data || EMPTY)[itemType].includes(itemId);

  return {
    isSaved,
    toggleSaved: (itemType, itemId) => toggle.mutate({ itemType, itemId, saved: isSaved(itemType, itemId) }),
  };
}

/** Fire-and-forget usage logging (feeds recommendations later). Never blocks or breaks the UI. */
export const recordInteraction = (itemType, itemId, action, context) => {
  api.post('/me/interactions', { itemType, itemId, action, context }).catch(() => {});
};
