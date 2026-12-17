import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import authService from '../services/authService';

const ProtectedRoute = ({ element }) => {
  const location = useLocation();

  if (authService.isAuthenticated()) {
    if (!authService.isAdmin() && !location.pathname.startsWith('/management')) {
      return <Navigate to="/management/services" replace />;
    }
    return element;
  }

  // Redirect to login if not authenticated
  return <Navigate to="/login" replace />;
};

export default ProtectedRoute;
