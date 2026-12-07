import { matchPath, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { AppLayout } from "../layouts/AppLayout";
import { AdministratorListPage } from "../pages/AdministratorListPage";
import { AgentSignupPage } from "../pages/AgentSignupPage";
import { AuditLogPage } from "../pages/AuditLogPage";
import { ChangePasswordPage } from "../pages/ChangePasswordPage";
import { CommissionPage } from "../pages/CommissionPage";
import { ForgotPasswordPage } from "../pages/ForgotPasswordPage";
import { LoginPage } from "../pages/LoginPage";
import { AgencyTermsPage } from "../pages/AgencyTermsPage";
import { TermsOfUsePage } from "../pages/TermsOfUsePage";
import { PrivacyPolicyPage } from "../pages/PrivacyPolicyPage";
import { NetworkPage } from "../pages/NetworkPage";
import { OpenAiRequestLogPage } from "../pages/OpenAiRequestLogPage";
import { OtpHistoryPage } from "../pages/OtpHistoryPage";
import { ProfilePage } from "../pages/ProfilePage";
import { AddResourcePage } from "../pages/AddResourcePage";
import { AgentsListingPage } from "../pages/AgentsListingPage";
import { ResourceCentrePage } from "../pages/ResourceCentrePage";
import { ResetPasswordPage } from "../pages/ResetPasswordPage";
import { SsoCallbackPage } from "../pages/SsoCallbackPage";
import { GeneralSettingsPage } from "../pages/GeneralSettingsPage";
import { TrustApplicationPage } from "../pages/TrustApplicationPage";
import { TrustApplicationDocumentViewerPage } from "../pages/TrustApplicationDocumentViewerPage";
import { TrustPaymentReceiptViewerPage } from "../pages/TrustPaymentReceiptViewerPage";
import { TrustCategoriesPage } from "../pages/TrustCategoriesPage";
import { TrustDividendPage } from "../pages/TrustDividendPage";
import { TrustListingPage } from "../pages/TrustListingPage";
import { TrustPaymentPage } from "../pages/TrustPaymentPage";
import { TrustPlanForm } from "../pages/trust-plan/TrustPlanForm";
import { TrustPlanList } from "../pages/trust-plan/TrustPlanList";
import { AccessDeniedPage, BlankPage, DashboardPage, NotFoundPage, SessionValidationFailedPage } from "../pages/FeaturePages";
import { useAuth } from "../hooks/useAuth";
import { ssoCallbackPath } from "../services/ssoService";
import { ProtectedRoute } from "./ProtectedRoute";

const blankRoutes = [
  "/trust/draft-listing",
  "/trust/payment-allocations",
  "/trust/dividend-scheduled",
  "/income",
  "/income/overriding-bonus",
  "/preferences",
  "/notifications"
];

export function AppRoutes() {
  const { status } = useAuth();
  const location = useLocation();

  if (status === "tampered" && location.pathname !== "/session-invalid" && !matchPath(ssoCallbackPath, location.pathname)) {
    return <Navigate to="/session-invalid" replace />;
  }

  return (
    <Routes>
      <Route path={ssoCallbackPath} element={<SsoCallbackPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/session-invalid" element={<SessionValidationFailedPage />} />
      <Route path="/agent/signup" element={<Navigate to="/login" replace />} />
      <Route path="/agent/signup/:referralCode" element={<AgentSignupPage />} />
      <Route path="/terms-of-use" element={<TermsOfUsePage />} />
      <Route path="/privacy-policy" element={<PrivacyPolicyPage />} />
      <Route path="/agency-terms" element={<AgencyTermsPage />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/reset-password/:resetToken" element={<ResetPasswordPage />} />
      <Route element={<ProtectedRoute />}>
        <Route element={<AppLayout />}>
          <Route index element={<Navigate to="/dashboard" replace />} />
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/admin-listing" element={<AdministratorListPage />} />
          <Route path="/agents-listing" element={<AgentsListingPage />} />
          <Route path="/change-password" element={<ChangePasswordPage />} />
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/resources/add" element={<AddResourcePage />} />
          <Route path="/resources/edit/:resourceId" element={<AddResourcePage />} />
          <Route path="/resources/memo" element={<ResourceCentrePage />} />
          <Route path="/resources/forms-documents" element={<ResourceCentrePage />} />
          <Route path="/resources/internal-training" element={<ResourceCentrePage />} />
          <Route path="/my-network" element={<Navigate to="/my-network/the-trust" replace />} />
          <Route path="/my-network/the-trust" element={<NetworkPage scope="mine" category="The Trust" />} />
          <Route path="/my-network/the-trust/:email" element={<NetworkPage scope="mine" category="The Trust" />} />
          <Route path="/my-network/the-will" element={<NetworkPage scope="mine" category="The Will" />} />
          <Route path="/my-network/the-will/:email" element={<NetworkPage scope="mine" category="The Will" />} />
          <Route path="/network" element={<Navigate to="/network/the-trust" replace />} />
          <Route path="/network/the-trust" element={<NetworkPage category="The Trust" />} />
          <Route path="/network/the-trust/:email" element={<NetworkPage category="The Trust" />} />
          <Route path="/network/the-will" element={<NetworkPage category="The Will" />} />
          <Route path="/network/the-will/:email" element={<NetworkPage category="The Will" />} />
          <Route path="/income/commission" element={<CommissionPage />} />
          <Route path="/audit/file-upload-log" element={<AuditLogPage variant="file-upload" />} />
          <Route path="/audit/openai-request-log" element={<OpenAiRequestLogPage />} />
          <Route path="/audit/request-log" element={<AuditLogPage variant="request" />} />
          <Route path="/report/otp-history" element={<OtpHistoryPage />} />
          <Route path="/settings" element={<Navigate to="/settings/general" replace />} />
          <Route path="/settings/general" element={<GeneralSettingsPage />} />
          <Route path="/settings/trust-categories" element={<TrustCategoriesPage />} />
          <Route path="/settings/trust-plan" element={<Navigate to="/trust-plan" replace />} />
          <Route path="/trust/listing" element={<TrustListingPage />} />
          <Route path="/trust/listing/:trustNo" element={<TrustListingPage />} />
          <Route path="/trust/dividend" element={<TrustDividendPage />} />
          <Route path="/trust/payment" element={<TrustPaymentPage />} />
          <Route path="/trust/application-documents/:trustId/:documentCode" element={<TrustApplicationDocumentViewerPage />} />
          <Route path="/trust/payment-receipts/:trustId/:paymentId" element={<TrustPaymentReceiptViewerPage />} />
          <Route path="/trust/applications/:applicationId/:step" element={<TrustApplicationPage />} />
          <Route path="/trust-plan" element={<TrustPlanList />} />
          <Route path="/trust-plan/add" element={<TrustPlanForm />} />
          <Route path="/trust-plan/edit/:id" element={<TrustPlanForm />} />
          {blankRoutes.map((path) => (
            <Route key={path} path={path} element={<BlankPage />} />
          ))}
          <Route path="/access-denied" element={<AccessDeniedPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Route>
    </Routes>
  );
}
