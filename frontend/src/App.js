import "@/App.css";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { Show, SignIn, SignUp } from "@clerk/react";
import { Toaster } from "@/components/ui/sonner";
import ClerkAuthProvider from "@/components/auth/ClerkAuthProvider";
import Landing from "@/pages/Landing";
import Demo from "@/pages/Demo";
import AuthShell, { RememberGuard } from "@/pages/AuthShell";
import DashboardLayout from "@/pages/dashboard/Layout";
import Overview from "@/pages/dashboard/Overview";
import Upload from "@/pages/dashboard/Upload";
import Explorer from "@/pages/dashboard/Explorer";
import Anomaly from "@/pages/dashboard/Anomaly";
import Patterns from "@/pages/dashboard/Patterns";
import Analytics from "@/pages/dashboard/Analytics";
import Reports from "@/pages/dashboard/Reports";
import Profile from "@/pages/dashboard/Profile";
import Settings from "@/pages/dashboard/Settings";
import Compare from "@/pages/dashboard/Compare";
import Preprocess from "@/pages/dashboard/Preprocess";
import Models from "@/pages/dashboard/Models";
import Help from "@/pages/dashboard/Help";
import Assistant from "@/components/assistant/Assistant";

const Protected = ({ children }) => (
  <>
    <Show when="signed-in">{children}</Show>
    <Show when="signed-out"><Navigate to="/sign-in" replace /></Show>
  </>
);

function App() {
  return (
    <BrowserRouter>
      <ClerkAuthProvider>
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/demo" element={<Demo />} />
          <Route path="/sign-in/*" element={<AuthShell><SignIn routing="path" path="/sign-in" signUpUrl="/sign-up" withSignUp fallbackRedirectUrl="/dashboard" /></AuthShell>} />
          <Route path="/sign-up/*" element={<AuthShell><SignUp routing="path" path="/sign-up" signInUrl="/sign-in" fallbackRedirectUrl="/dashboard" /></AuthShell>} />
          <Route path="/dashboard" element={<Protected><DashboardLayout /></Protected>}>
            <Route index element={<Overview />} />
            <Route path="upload" element={<Upload />} />
            <Route path="explorer" element={<Explorer />} />
            <Route path="preprocess" element={<Preprocess />} />
            <Route path="models" element={<Models />} />
            <Route path="help" element={<Help />} />
            <Route path="anomaly" element={<Anomaly />} />
            <Route path="patterns" element={<Patterns />} />
            <Route path="analytics" element={<Analytics />} />
            <Route path="compare" element={<Compare />} />
            <Route path="reports" element={<Reports />} />
            <Route path="profile" element={<Profile />} />
            <Route path="settings" element={<Settings />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        <Assistant />
        <RememberGuard />
        <Toaster theme="light" position="top-right" richColors />
      </ClerkAuthProvider>
    </BrowserRouter>
  );
}

export default App;
