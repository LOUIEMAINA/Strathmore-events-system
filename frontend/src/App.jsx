import React, { useContext } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, AuthContext } from './context/AuthContext';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import OrganizerPanel from './pages/OrganizerPanel';
import CreateEvent from './pages/CreateEvent';
import EditEvent from './pages/EditEvent';
import TicketQrPage from './pages/TicketQrPage';
import ForgotPassword from './pages/ForgotPassword';
import ResetPassword from './pages/ResetPassword';

const PrivateRoute = ({ children }) => {
    const { user } = useContext(AuthContext);
    return user ? children : <Navigate to="/login" replace />;
};

const OrganizerRoute = ({ children }) => {
    const { user } = useContext(AuthContext);

    if (!user) {
        return <Navigate to="/login" replace />;
    }

    const rawRole = (user.role_name || user.role || '').toString().toLowerCase().trim();
    const normalizedRole = rawRole.replace(/[\s-]+/g, '_');
    const isOrganizer = ['club_leader', 'organizer', 'staff/organizer', 'staff_organizer'].includes(normalizedRole);

    return isOrganizer ? children : <Navigate to="/" replace />;
};

export default function App() {
    return (
        <AuthProvider>
            <Router>
                <Routes>
                    <Route path="/login" element={<Login />} />
                    <Route path="/forgot-password" element={<ForgotPassword />} />
                    <Route path="/reset-password/:token" element={<ResetPassword />} />
                    <Route path="/" element={<PrivateRoute><Dashboard /></PrivateRoute>} />
                    <Route path="/dashboard" element={<PrivateRoute><Dashboard /></PrivateRoute>} />
                    <Route path="/organizer" element={<OrganizerRoute><OrganizerPanel /></OrganizerRoute>} />
                    <Route path="/events/create" element={<OrganizerRoute><CreateEvent /></OrganizerRoute>} />
                    <Route path="/edit-event/:eventId" element={<OrganizerRoute><EditEvent /></OrganizerRoute>} />
                    <Route path="/tickets/:ticketId" element={<PrivateRoute><TicketQrPage /></PrivateRoute>} />
                    <Route path="*" element={<Navigate to="/" replace />} />
                </Routes>
            </Router>
        </AuthProvider>
    );
}