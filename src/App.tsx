import { BrowserRouter, Routes, Route } from 'react-router-dom';
import HomePage from './pages/HomePage';
import LandingPage from './pages/LandingPage';
import PublicPage from './pages/PublicPage';
import LoginPage from './pages/LoginPage';
import ResetPasswordPage from './pages/ResetPasswordPage';
import StaffPage from './pages/StaffPage';
import ReceptionPage from './pages/ReceptionPage';
import BarRestaurantPage from './pages/BarRestaurantPage';
import BookingPage from './pages/BookingPage';
import RecordsPage from './pages/RecordsPage';
import LogsPage from './pages/LogsPage';
import FinancePage from './pages/FinancePage';
import GmPage from './pages/GmPage';
import GmLogsPage from './pages/GmLogsPage';
import RoomsPage from './pages/RoomsPage';
import RoomTypePage from './pages/RoomTypePage';
import RestaurantPage from './pages/RestaurantPage';
import ActivitiesPage from './pages/ActivitiesPage';
import GalleryPage from './pages/GalleryPage';
import ContactPage from './pages/ContactPage';
import UpdatePrompt from './components/UpdatePrompt';
import { RequireAuth } from './lib/auth';

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/portal" element={<LandingPage />} />
        <Route path="/guest" element={<PublicPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route path="/rooms" element={<RoomsPage />} />
        <Route path="/rooms/:type" element={<RoomTypePage />} />
        <Route path="/restaurant" element={<RestaurantPage />} />
        <Route path="/activities" element={<ActivitiesPage />} />
        <Route path="/gallery" element={<GalleryPage />} />
        <Route path="/contact" element={<ContactPage />} />
        <Route path="/staff" element={<RequireAuth roles={['staff']}><StaffPage /></RequireAuth>} />
        <Route path="/bar" element={<RequireAuth roles={['restaurant']}><BarRestaurantPage /></RequireAuth>} />
        <Route path="/reception" element={<RequireAuth roles={['reception']}><ReceptionPage /></RequireAuth>} />
        <Route path="/reception/booking" element={<RequireAuth roles={['reception']}><BookingPage /></RequireAuth>} />
        <Route path="/reception/records" element={<RequireAuth roles={['reception']}><RecordsPage /></RequireAuth>} />
        <Route path="/reception/logs" element={<RequireAuth roles={['reception']}><LogsPage /></RequireAuth>} />
        <Route path="/reception/finance" element={<RequireAuth roles={['reception']}><FinancePage /></RequireAuth>} />
        <Route path="/gm" element={<RequireAuth roles={['gm']}><GmPage /></RequireAuth>} />
        <Route path="/gm/logs" element={<RequireAuth roles={['gm']}><GmLogsPage /></RequireAuth>} />
      </Routes>
      <UpdatePrompt />
    </BrowserRouter>
  );
}

export default App;
