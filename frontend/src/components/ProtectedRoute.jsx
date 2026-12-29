import React from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { LoadingSpinner } from './CommonUI';

export default function ProtectedRoute({ children, roles, permission }) {
  const { user, loading, hasPermission } = useAuth();
  if (loading) return <LoadingSpinner />;
  if (!user) return <Navigate to="/login" replace />;
  if (roles && !roles.includes(user.role)) {
    const fallback =
      user.role === 'ADMIN' ? '/admin' : user.role === 'STOCK_MANAGER' ? '/stock' : '/cashier';
    return <Navigate to={fallback} replace />;
  }
  if (permission && !hasPermission(permission)) {
    const fallback =
      user.role === 'ADMIN' ? '/admin' : user.role === 'STOCK_MANAGER' ? '/stock' : '/cashier';
    return <Navigate to={fallback} replace />;
  }
  return children;
}
