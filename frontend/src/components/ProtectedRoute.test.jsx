import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import ProtectedRoute from './ProtectedRoute';

const auth = vi.hoisted(() => ({ value: {} }));
vi.mock('../context/AuthContext', () => ({ useAuth: () => auth.value }));

const renderAt = (path) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/signin" element={<p>Sign-in page</p>} />
        <Route element={<ProtectedRoute />}>
          <Route path="/onboarding" element={<p>Onboarding page</p>} />
          <Route path="/dashboard/home" element={<p>Dashboard page</p>} />
        </Route>
      </Routes>
    </MemoryRouter>
  );

describe('ProtectedRoute', () => {
  it('shows a loading state while the session is checked', () => {
    auth.value = { status: 'checking', isAuthenticated: false };
    renderAt('/dashboard/home');
    expect(screen.getByText('Checking your session...')).toBeInTheDocument();
  });

  it('offers a retry when the server is unreachable', () => {
    auth.value = { status: 'error', isAuthenticated: false, retry: vi.fn() };
    renderAt('/dashboard/home');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('sends signed-out visitors to sign in', () => {
    auth.value = { status: 'ready', isAuthenticated: false, user: null };
    renderAt('/dashboard/home');
    expect(screen.getByText('Sign-in page')).toBeInTheDocument();
  });

  it('sends users who have not onboarded to onboarding', () => {
    auth.value = { status: 'ready', isAuthenticated: true, user: { onboarded: false } };
    renderAt('/dashboard/home');
    expect(screen.getByText('Onboarding page')).toBeInTheDocument();
  });

  it('lets onboarded users through', () => {
    auth.value = { status: 'ready', isAuthenticated: true, user: { onboarded: true } };
    renderAt('/dashboard/home');
    expect(screen.getByText('Dashboard page')).toBeInTheDocument();
  });
});
