// src/main.jsx - Enhanced with WebSocket initialization
import { StrictMode, Suspense, lazy, useEffect } from "react";
import { createRoot } from "react-dom/client";
import "./styles/index.css";
import "bootstrap/dist/css/bootstrap.min.css";
import {
  BrowserRouter,
  Routes,
  Route,
  useLocation,
  Navigate,
} from "react-router-dom";
import { AnimatePresence } from "framer-motion";
import DrumMachineApp from "./components/DrumMachineApp/DrumMachineApp.jsx";
import Home from "./pages/Home/Home.jsx";
import AnimatedPage from "./AnimatedPage.jsx";
import LoadingBar from "./components/LoadingBar/LoadingBar.jsx";
import { useAppStore } from "./stores";

// Import the auth pages
import Login from "./pages/Login/Login.jsx";
import Beats from "./pages/Beats/Beats.jsx";
import Photos from "./pages/Photos/Photos.jsx";
import Books from "./pages/Books/Books.jsx";
import Play from "./pages/Play/Play.jsx";
import Music from "./pages/Music/Music.jsx";
import { startVisit, trackView } from "./utils/visitTracker.js";
// Loaded only when opened, so their chart and PDF libraries stay out of the main bundle.
const BudgetPages = lazy(() => import("./pages/BudgetPages.jsx"));
const Visits = lazy(() => import("./pages/Visits/Visits.jsx"));

// Logs each visit and every page change (see utils/visitTracker.js).
function VisitTracker() {
  const { pathname } = useLocation();
  const token = useAppStore((state) => state.auth.token);
  const isAuthInitialized = useAppStore((state) => state.auth.isAuthInitialized);

  useEffect(() => {
    if (isAuthInitialized) startVisit(token);
  }, [token, isAuthInitialized]);

  useEffect(() => {
    trackView(pathname);
  }, [pathname]);

  return null;
}

// App initialization component - handles auth only
function AppInitializer({ children }) {
  const initializeAuth = useAppStore((state) => state.auth.initializeAuth);

  useEffect(() => {
    initializeAuth();
  }, [initializeAuth]);

  return children;
}

// Protected route component
function ProtectedRoute({ children, requireAuth = true }) {
  const isAuthenticated = useAppStore((state) => state.auth.isAuthenticated);
  const location = useLocation();

  if (requireAuth && !isAuthenticated) {
    // Redirect to login page with return path
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (!requireAuth && isAuthenticated) {
    // If user is authenticated and tries to access login, redirect to beats
    return <Navigate to="/beats" replace />;
  }

  return children;
}

function AppRouter() {
  const location = useLocation();

  // The budget pages count as one here, so the page animation only plays when
  // entering or leaving them, not between them.
  const pageKey = location.pathname.startsWith("/budget") ? "/budget" : location.pathname;

  return (
    <div style={{ position: "relative", minHeight: "100vh" }}>
      <VisitTracker />
      <AnimatePresence mode="wait">
        <Routes location={location} key={pageKey}>
          <Route
            path="/"
            element={
              <AnimatedPage>
                <Home /> {/* Blob stack homepage! */}
              </AnimatedPage>
            }
          />

          <Route
            path="/DrumMachine/:beatId?"
            element={
              <AnimatedPage>
                <DrumMachineApp />
              </AnimatedPage>
            }
          />

          <Route
            path="/login"
            element={
              <ProtectedRoute requireAuth={false}>
                <AnimatedPage>
                  <Login />
                </AnimatedPage>
              </ProtectedRoute>
            }
          />

          <Route
            path="/beats"
            element={
              <ProtectedRoute requireAuth={true}>
                <AnimatedPage>
                  <Beats />
                </AnimatedPage>
              </ProtectedRoute>
            }
          />

          <Route
            path="/Photos"
            element={
              <AnimatedPage>
                <Photos />
              </AnimatedPage>
            }
          />

          <Route
            path="/books"
            element={
              <AnimatedPage>
                <Books />
              </AnimatedPage>
            }
          />

          <Route
            path="/play"
            element={
              <AnimatedPage>
                <Play />
              </AnimatedPage>
            }
          />

          <Route
            path="/music"
            element={
              <AnimatedPage>
                <Music />
              </AnimatedPage>
            }
          />

          <Route
            path="/budget/*"
            element={
              <AnimatedPage>
                <Suspense fallback={<LoadingBar />}>
                  <BudgetPages />
                </Suspense>
              </AnimatedPage>
            }
          />

          <Route
            path="/visits"
            element={
              <AnimatedPage>
                <Suspense fallback={null}>
                  <Visits />
                </Suspense>
              </AnimatedPage>
            }
          />

          {/* Catch-all route - this is important for GitHub Pages */}
          <Route
            path="*"
            element={
              <AnimatedPage>
                <Home />
              </AnimatedPage>
            }
          />
        </Routes>
      </AnimatePresence>
    </div>
  );
}

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <BrowserRouter>
      <AppInitializer>
        <AppRouter />
      </AppInitializer>
    </BrowserRouter>
  </StrictMode>
);
