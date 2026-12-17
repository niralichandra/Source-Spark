import { useQuery } from '@tanstack/react-query';
import api from '../api';

export const useStats = () =>
  useQuery({
    queryKey: ['stats'],
    queryFn: ({ signal }) => api.get('/stats', { signal }).then((res) => res.data),
    staleTime: 5 * 60 * 1000,
  });

/** Which sign-in methods the server supports, e.g. { github: true }. */
export const useProviders = () =>
  useQuery({
    queryKey: ['auth', 'providers'],
    queryFn: ({ signal }) => api.get('/auth/providers', { signal }).then((res) => res.data),
    staleTime: Infinity,
  });

export const useProjectMeta = () =>
  useQuery({
    queryKey: ['projects', 'meta'],
    queryFn: ({ signal }) => api.get('/projects/meta', { signal }).then((res) => res.data),
    staleTime: 5 * 60 * 1000,
  });

export const useFreshIssues = (limit = 5) =>
  useQuery({
    queryKey: ['issues', 'fresh', limit],
    queryFn: ({ signal }) =>
      api
        .get('/issues', { params: { limit, sort: 'newest', maxPerRepo: 1 }, signal })
        .then((res) => res.data.issues),
  });

export const useTopProjects = (limit = 6) =>
  useQuery({
    queryKey: ['projects', 'top', limit],
    queryFn: ({ signal }) =>
      api.get('/projects', { params: { limit, sort: 'stars' }, signal }).then((res) => res.data.projects),
  });
