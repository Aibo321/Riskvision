import { Navigate, Outlet } from 'react-router-dom';
import { getToken } from '../lib/authStorage';

export const ProtectedRoute = () => {
  const token = getToken();

  return token ? <Outlet /> : <Navigate to="/sign-in" replace />;
};

export default ProtectedRoute;
