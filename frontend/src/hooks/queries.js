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

export const useTopProjects = (limit = 6) =>
  useQuery({
    queryKey: ['projects', 'top', limit],
    queryFn: ({ signal }) =>
      api.get('/projects', { params: { limit, sort: 'stars' }, signal }).then((res) => res.data.projects),
  });

export const recommendationsKey = (limit) => ['recommendations', 'issues', limit];

/** Personalized issue recommendations for the signed-in user. */
export const useRecommendations = (limit = 20) =>
  useQuery({
    queryKey: recommendationsKey(limit),
    queryFn: ({ signal }) => api.get('/recommendations/issues', { params: { limit }, signal }).then((res) => res.data),
  });

export const ROADMAP_KEY = ['roadmap', 'current'];

/** The user's active roadmap (null when they haven't created one). */
export const useRoadmap = () =>
  useQuery({
    queryKey: ROADMAP_KEY,
    queryFn: ({ signal }) => api.get('/roadmaps/current', { signal }).then((res) => res.data.roadmap),
  });

export const useRoadmapGoals = () =>
  useQuery({
    queryKey: ['roadmap', 'goals'],
    queryFn: ({ signal }) => api.get('/roadmaps/goals', { signal }).then((res) => res.data.goals),
    staleTime: Infinity,
  });
