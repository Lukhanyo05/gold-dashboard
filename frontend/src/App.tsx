import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { ThemeProvider, CssBaseline } from '@mui/material';
import { theme } from './theme';
import { Layout } from './components/Layout';
import { ProtectedRoute } from './components/ProtectedRoute';
import { Login } from './pages/Login';
import { Dashboard } from './pages/Dashboard';
import { Journal } from './pages/Journal';
import { Calculator } from './pages/Calculator';
import { Withdrawals } from './pages/Withdrawals';
import { TaxCenter } from './pages/TaxCenter';
import { Projection } from './pages/Projection';
import { VisionBoard } from './pages/VisionBoard';
import { CalendarPage } from './pages/Calendar';
import { Analytics } from './pages/Analytics';
import { Playbooks } from './pages/Playbooks';
import { Goals } from './pages/Goals';
import { Market } from './pages/Market';
import { RiskMentor } from './pages/RiskMentor';
import { Budget } from './pages/Budget';
import { Milestones } from './pages/Milestones';
import { DreamHome } from './pages/DreamHome';
import { LifePlan } from './pages/LifePlan';
import { Books } from './pages/Books';
import { Opportunities } from './pages/Opportunities';
import { Assistant } from './pages/Assistant';
import { Journey } from './pages/Journey';
import { Learning } from './pages/Learning';
import { Projects } from './pages/Projects';
import { Challenge } from './pages/Challenge';

function App() {
  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route
            path="/*"
            element={
              <ProtectedRoute>
                <Layout>
                  <Routes>
                    <Route path="/"            element={<Dashboard />} />
                    <Route path="/journal"     element={<Journal />} />
                    <Route path="/challenge"   element={<Challenge />} />
                    <Route path="/calendar"    element={<CalendarPage />} />
                    <Route path="/analytics"   element={<Analytics />} />
                    <Route path="/playbooks"   element={<Playbooks />} />
                    <Route path="/goals"       element={<Goals />} />
                    <Route path="/market"      element={<Market />} />
                    <Route path="/risk-mentor" element={<RiskMentor />} />
                    <Route path="/calculator"  element={<Calculator />} />
                    <Route path="/withdrawals" element={<Withdrawals />} />
                    <Route path="/tax"         element={<TaxCenter />} />
                    <Route path="/projection"  element={<Projection />} />
                    <Route path="/vision"      element={<VisionBoard />} />
                    <Route path="/budget"      element={<Budget />} />
                    <Route path="/milestones"  element={<Milestones />} />
                    <Route path="/dream-home"  element={<DreamHome />} />
                    <Route path="/life-plan"   element={<LifePlan />} />
                    <Route path="/books"       element={<Books />} />
                    <Route path="/opportunities" element={<Opportunities />} />
                    <Route path="/assistant"   element={<Assistant />} />
                    <Route path="/journey"     element={<Journey />} />
                    <Route path="/learning"    element={<Learning />} />
                    <Route path="/projects"    element={<Projects />} />
                    <Route path="*"            element={<Navigate to="/" replace />} />
                  </Routes>
                </Layout>
              </ProtectedRoute>
            }
          />
        </Routes>
      </BrowserRouter>
    </ThemeProvider>
  );
}

export default App;