import { useEffect } from 'react'
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom'
import { clearHomeRoleEntry } from './lib/homeRoleEntry'
import { AuthProvider } from './contexts/AuthContext'
import { initAuthBackGuard } from './lib/authBackGuard'
import { getProfile, CATEGORY_CONFIG } from './lib/userProfile'
import AuthCallbackPage from './screens/AuthCallbackPage'
import AuthKakaoCallbackPage from './screens/AuthKakaoCallbackPage'
import AuthNaverCallbackPage from './screens/AuthNaverCallbackPage'
import AuthResetPasswordPage from './screens/AuthResetPasswordPage'
import A1Splash from './screens/A1Splash'
import A2CategorySelect from './screens/A2CategorySelect'
import A3SellerQuestions from './screens/A3SellerQuestions'
import A3LandlordQuestions from './screens/A3LandlordQuestions'
import A3StartupQuestions from './screens/A3StartupQuestions'
import A3OperatingQuestions from './screens/A3OperatingQuestions'
import A4SignUp from './screens/A4SignUp'
import HomeRoleEntryPage from './screens/HomeRoleEntryPage'
import A7SellerDashboard from './screens/A7SellerDashboard'
import A7LandlordDashboard from './screens/A7LandlordDashboard'
import A7StartupFeed from './screens/A7StartupFeed'
import A7OperatingDashboard from './screens/A7OperatingDashboard'
import A7BrowsingFeed from './screens/A7BrowsingFeed'
import A6BrowsingWelcome from './screens/A6BrowsingWelcome'
import E2PropertyDetail from './screens/E2PropertyDetail'
import MyListingsPage from './screens/MyListingsPage'
import DevMenu from './screens/DevMenu'
import D4Inbox from './screens/d4/D4Inbox'
import D4Chat from './screens/d4/D4Chat'
import E2LPropertyDetail from './screens/E2LPropertyDetail'
import D4LandlordInbox from './screens/d4landlord/D4LandlordInbox'
import D4StartupInbox from './screens/d4startup/D4StartupInbox'
import D4OperatingInbox from './screens/d4operating/D4OperatingInbox'
import D4BusinessInbox from './screens/d4business/D4BusinessInbox'
import D4BusinessChat from './screens/d4business/D4BusinessChat'
import A3BusinessQuestions from './screens/A3BusinessQuestions'
import A7BusinessDashboard from './screens/A7BusinessDashboard'
import MyPage from './screens/MyPage'
import NotificationsPage from './screens/NotificationsPage'
import FavoritesPage from './screens/FavoritesPage'
import NotificationSettingsPage from './screens/NotificationSettingsPage'
import DeleteAccountPage from './screens/DeleteAccountPage'
import MyDetailPage from './screens/MyDetailPage'
import ExplorePage from './screens/ExplorePage'
import CommunityPage from './screens/CommunityPage'
import BusinessPerformancePage from './screens/business/BusinessPerformancePage'
import BusinessPushPage from './screens/business/BusinessPushPage'
import FAuthGate from './screens/FAuthGate'
import ReviewLogPage from './screens/ReviewLogPage'
import ProposalSettingsPage from './screens/ProposalSettingsPage'
import CommunityPostDetail from './screens/CommunityPostDetail'
import BrandPreviewPage from './screens/BrandPreviewPage'
import { E1bProvider } from './screens/e1b/E1bContext'
import E1bStep1 from './screens/e1b/E1bStep1'
import E1bStep2 from './screens/e1b/E1bStep2'
import E1bStep3 from './screens/e1b/E1bStep3'
import E1bStep4 from './screens/e1b/E1bStep4'
import E1bStep5 from './screens/e1b/E1bStep5'
import { E1Provider } from './screens/e1/E1Context'
import E1Step1 from './screens/e1/E1Step1'
import E1Start from './screens/e1/E1Start'
import E1Confirm from './screens/e1/E1Confirm'
import E1bStart from './screens/e1b/E1bStart'
import VendorDetailPage from './screens/VendorDetailPage'
import ReviewOpsPage from './screens/ReviewOpsPage'
import TakeLinkPage from './screens/TakeLinkPage'
import VendorTakesManagePage from './screens/VendorTakesManagePage'
import VendorOpsPage from './screens/VendorOpsPage'
import AskTopicsOpsPage from './screens/AskTopicsOpsPage'
import E1Step2 from './screens/e1/E1Step2'
import E1Step4 from './screens/e1/E1Step4'
import E1Step5 from './screens/e1/E1Step5'
import { E1pProvider } from './screens/e1p/E1pContext'
import E1pStep1 from './screens/e1p/E1pStep1'
import E1pStep2 from './screens/e1p/E1pStep2'
import E1pStep4 from './screens/e1p/E1pStep4'
import E1pStep5 from './screens/e1p/E1pStep5'

// 앱 공통 틀 — 역할(카테고리)별로 페이지 배경에 주색 4% 틴트를 깐다.
// useLocation 구독으로 라우트가 바뀔 때마다 프로필을 다시 읽음 (온보딩 완료·프로필 전환 반영)
// 홈 역할 로그인 의도(hint)는 로그인/확인/OAuth 콜백 경로에서만 유효 — 그 밖의 화면(전체 문서 이동·뒤로가기·bfcache 복귀 포함)에 닿으면 해제.
const HOME_ENTRY_PATHS = ['/a4', '/account/entry', '/auth/callback', '/auth/kakao-callback', '/auth/naver-callback']
function clearCanceledEntry() {
  if (!HOME_ENTRY_PATHS.includes(window.location.pathname)) clearHomeRoleEntry()
}
function AppFrame({ children }) {
  const location = useLocation()
  useEffect(() => {
    clearCanceledEntry()
    window.addEventListener('pageshow', clearCanceledEntry)
    return () => window.removeEventListener('pageshow', clearCanceledEntry)
  }, [location.pathname])
  const category = getProfile().category
  const pageBg = CATEGORY_CONFIG[category]?.pageBg ?? '#ffffff'
  return (
    <div className="flex justify-center min-h-screen bg-gray-100 overflow-x-hidden">
      {/* 폰(<640px)에서는 상한 없이 풀폭, 태블릿부터 430px 중앙 정렬 */}
      <div className="w-full sm:max-w-[430px] min-h-screen relative shadow-sm" style={{ backgroundColor: pageBg }}>
        {children}
      </div>
    </div>
  )
}

// 문서당 1회 — 로그인 왕복 바닥(floor) 아래로의 뒤로가기를 차단 (auth-loop-fix v2)
initAuthBackGuard()

function App() {
  return (
    <AuthProvider>
    <BrowserRouter>
      <AppFrame>
          <Routes>
            <Route path="/auth/callback" element={<AuthCallbackPage />} />
            <Route path="/auth/kakao-callback" element={<AuthKakaoCallbackPage />} />
            <Route path="/auth/reset-password" element={<AuthResetPasswordPage />} />
            <Route path="/auth/naver-callback" element={<AuthNaverCallbackPage />} />
            <Route path="/" element={<A1Splash />} />
            <Route path="/a2" element={<A2CategorySelect />} />
            <Route path="/a3/seller" element={<A3SellerQuestions />} />
            <Route path="/a3/landlord" element={<A3LandlordQuestions />} />
            <Route path="/a3/startup" element={<A3StartupQuestions />} />
            <Route path="/a3/operating" element={<A3OperatingQuestions />} />
            <Route path="/a4" element={<A4SignUp />} />
            <Route path="/account/entry" element={<HomeRoleEntryPage />} />
            <Route path="/a7/seller" element={<A7SellerDashboard />} />
            <Route path="/a7/landlord" element={<A7LandlordDashboard />} />
            <Route path="/a7/startup" element={<A7StartupFeed />} />
            <Route path="/a7/operating" element={<A7OperatingDashboard />} />
            <Route path="/a6/browsing" element={<A6BrowsingWelcome />} />
            <Route path="/a7/browsing" element={<A7BrowsingFeed />} />
            <Route path="/e2/:id" element={<E2PropertyDetail />} />
            <Route path="/my/listings" element={<MyListingsPage />} />
            <Route path="/d4/inbox" element={<D4Inbox />} />
            <Route path="/d4/chat/:threadId" element={<D4Chat />} />
            <Route path="/e2l/:id" element={<E2LPropertyDetail />} />
            <Route path="/d4/landlord/inbox" element={<D4LandlordInbox />} />
            {/* 임대인·운영중·창업준비 채팅은 공용 D4Chat(/d4/chat/:threadId) 사용 */}
            <Route path="/d4/startup/inbox" element={<D4StartupInbox />} />
            {/* 창업준비 채팅은 공용 D4Chat(/d4/chat/:threadId) 사용 */}
            <Route path="/d4/operating/inbox" element={<D4OperatingInbox />} />
            <Route path="/d4/business/inbox" element={<D4BusinessInbox />} />
            <Route path="/d4/business/chat/:threadId" element={<D4BusinessChat />} />
            <Route path="/dev" element={<DevMenu />} />
            <Route path="/dev/review-log" element={<ReviewLogPage />} />
            <Route path="/dev/reviews" element={<ReviewOpsPage />} />
            <Route path="/dev/vendor-ops" element={<VendorOpsPage />} />
            <Route path="/dev/ask-topics" element={<AskTopicsOpsPage />} />
            <Route path="/e2b/:id" element={<VendorDetailPage />} />
            <Route path="/take/:token" element={<TakeLinkPage />} />
            <Route path="/business/takes" element={<VendorTakesManagePage />} />
            <Route path="/dev/brand" element={<BrandPreviewPage />} />
            <Route path="/a3/business" element={<A3BusinessQuestions />} />
            <Route path="/a7/business" element={<A7BusinessDashboard />} />
            <Route path="/notifications" element={<NotificationsPage />} />
            <Route path="/favorites" element={<FavoritesPage />} />
            <Route path="/my/notification-settings" element={<NotificationSettingsPage />} />
            <Route path="/my" element={<MyPage />} />
            <Route path="/my/delete-account" element={<DeleteAccountPage />} />
            <Route path="/my/proposal-settings" element={<ProposalSettingsPage />} />
            <Route path="/my/:section" element={<MyDetailPage />} />
            <Route path="/explore" element={<ExplorePage />} />
            <Route path="/community" element={<CommunityPage />} />
            <Route path="/community/post/:postId" element={<CommunityPostDetail />} />
            <Route path="/business/performance" element={<BusinessPerformancePage />} />
            <Route path="/business/push" element={<BusinessPushPage />} />
            <Route path="/auth-gate" element={<FAuthGate />} />
            {/* E1'' 기업회원 노출 페이지 5단계 */}
            {/* 시작 화면은 Provider 밖 — Provider 가 마운트될 때 sessionStorage 를 읽기 때문에,
                안에 두면 시작 화면에서 넣은 상호·사업자번호가 1단계에 반영되지 않는다 (E1 /e1/start 와 같은 규칙) */}
            <Route path="/e1b/start" element={<E1bStart />} />
            <Route element={<E1bProvider />}>
              <Route path="/e1b/1" element={<E1bStep1 />} />
              <Route path="/e1b/2" element={<E1bStep2 />} />
              <Route path="/e1b/3" element={<E1bStep3 />} />
              <Route path="/e1b/4" element={<E1bStep4 />} />
              <Route path="/e1b/5" element={<E1bStep5 />} />
            </Route>
            {/* E1 양도자 매물 등록 4단계 */}
            {/* 상호·주소 시작·확인 화면은 E1Provider 밖 — 확인 뒤 /e1/1 로 가면 Provider 가 새로 마운트되어 초안을 읽는다 */}
            <Route path="/e1/start" element={<E1Start />} />
            <Route path="/e1/confirm" element={<E1Confirm />} />
            <Route element={<E1Provider />}>
              <Route path="/e1/1" element={<E1Step1 />} />
              <Route path="/e1/2" element={<E1Step2 />} />
              <Route path="/e1/3" element={<E1Step4 />} />
              <Route path="/e1/4" element={<E1Step5 />} />
            </Route>
            {/* E1' 임대인 상가 등록 5단계 */}
            <Route element={<E1pProvider />}>
              <Route path="/e1p/1" element={<E1pStep1 />} />
              <Route path="/e1p/2" element={<E1pStep2 />} />
              <Route path="/e1p/3" element={<E1pStep4 />} />
              <Route path="/e1p/4" element={<E1pStep5 />} />
            </Route>
            {/* 미정의 경로 — 홈(스플래시→온보딩/대시보드)으로 */}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
      </AppFrame>
    </BrowserRouter>
    </AuthProvider>
  )
}

export default App
