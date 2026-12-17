import { useQuery } from '@tanstack/react-query';
import api from '../api';

export const useStats = () =>
  useQuery({
    queryKey: ['stats'],
    queryFn: ({ signal }) => api.get('/stats', { signal }).then((res) => res.data),
    staleTime: 5 * 60 * 1000,
  });

export const useProjectMeta = () =>
  useQuery({
    queryKey: ['projects', 'meta'],
    queryFn: ({ signal }) => api.get('/projects/meta', { signal }).then((res) => res.data),
    staleTime: 5 * 60 * 1000,
  });

export const useTopProjects = (limit = 6) =>
  useQuery({
    queryKey: ['projects', 'top', limit],
    queryFn: ({ signal }) =>
      api.get('/projects', { params: { limit, sort: 'stars' }, signal }).then((res) => res.data.projects),
  });
