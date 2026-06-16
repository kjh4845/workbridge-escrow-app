import type { Language } from "../shared/types";

export type TranslationKey =
  | "nav.contracts"
  | "nav.post"
  | "nav.messages"
  | "nav.me"
  | "nav.wallet"
  | "meta.network"
  | "meta.connectWallet"
  | "meta.verifyWallet"
  | "meta.disconnectWallet"
  | "meta.authenticating"
  | "meta.authenticated"
  | "meta.language"
  | "home.eyebrow"
  | "home.title"
  | "home.body"
  | "home.primary"
  | "home.secondary"
  | "home.workflow"
  | "home.previewTitle"
  | "home.previewBody"
  | "home.boundary"
  | "contracts.title"
  | "contracts.body"
  | "contracts.empty"
  | "contracts.filters"
  | "contractDetail.title"
  | "contractDetail.body"
  | "contractDetail.message"
  | "contractDetail.agreement"
  | "profile.title"
  | "profile.body"
  | "messages.title"
  | "messages.body"
  | "messages.access"
  | "post.title"
  | "post.body"
  | "post.validation"
  | "agreementNew.title"
  | "agreementNew.body"
  | "agreementNew.access"
  | "agreement.title"
  | "agreement.body"
  | "agreement.actions"
  | "me.title"
  | "me.body"
  | "me.freelancer"
  | "me.client"
  | "me.arbiter"
  | "me.posts.title"
  | "me.posts.body"
  | "me.work.title"
  | "me.work.body"
  | "me.funding.title"
  | "me.funding.body"
  | "me.approvals.title"
  | "me.approvals.body"
  | "me.payouts.title"
  | "me.payouts.body"
  | "disputes.title"
  | "disputes.body"
  | "disputes.evidence.title"
  | "disputes.evidence.body"
  | "disputes.resolutions.title"
  | "disputes.resolutions.body"
  | "wallet.title"
  | "wallet.body"
  | "wallet.metamask"
  | "common.notConnected"
  | "common.dataPending"
  | "common.open"
  | "common.privateChat"
  | "common.walletIdentity"
  | "common.feeRule";

export const languages: Array<{ value: Language; label: string }> = [
  { value: "ko", label: "한국어" },
  { value: "en", label: "English" }
];

const dictionary: Record<Language, Record<TranslationKey, string>> = {
  ko: {
    "nav.contracts": "계약 탐색",
    "nav.post": "계약 올리기",
    "nav.messages": "메시지",
    "nav.me": "내 페이지",
    "nav.wallet": "지갑",
    "meta.network": "Sepolia",
    "meta.connectWallet": "지갑 연결",
    "meta.verifyWallet": "지갑 인증",
    "meta.disconnectWallet": "로그아웃",
    "meta.authenticating": "인증 중",
    "meta.authenticated": "인증됨",
    "meta.language": "언어",
    "home.eyebrow": "글로벌 프리랜서 에스크로 마켓플레이스",
    "home.title": "프리랜서 계약은 찾기 쉽게, 지급은 안전하게",
    "home.body": "계약을 찾고, 게시자에게 문의한 뒤, 합의된 작업만 에스크로로 전환하세요.",
    "home.primary": "계약 탐색",
    "home.secondary": "계약 올리기",
    "home.workflow": "게시글에서 보호된 지급까지",
    "home.previewTitle": "계약 게시글, 사전 대화, 확정 계약을 분리합니다.",
    "home.previewBody": "게시글과 대화로 조건을 확인하고, 예치와 지급은 합의 이후 확정 계약에서 실행합니다.",
    "home.boundary": "WorkBridge는 서비스 제공자이며 기본 중재자가 아닙니다.",
    "contracts.title": "계약 탐색",
    "contracts.body": "프리랜서는 공개된 계약 게시글을 검색하고, 상세에서 게시자에게 문의할 수 있습니다.",
    "contracts.empty": "조건에 맞는 계약 게시글이 없습니다.",
    "contracts.filters": "검색, 카테고리, 예산, 마감일 필터가 이 화면에 연결됩니다.",
    "contractDetail.title": "계약 상세",
    "contractDetail.body": "이 화면은 게시자가 올린 계약 모집 글입니다. 프리랜서와 조건을 맞춘 뒤 확정 계약으로 전환합니다.",
    "contractDetail.message": "게시자에게 메시지",
    "contractDetail.agreement": "원 게시자만 확정 계약 생성으로 이동할 수 있습니다.",
    "profile.title": "게시자 프로필",
    "profile.body": "공개 프로필은 지갑 주소에 붙는 부가 정보이며 권한 기준이 아닙니다.",
    "messages.title": "계약 전 1:1 메시지",
    "messages.body": "게시자와 문의한 프리랜서만 해당 대화방을 조회하고 메시지를 보낼 수 있습니다.",
    "messages.access": "대화방은 게시자와 문의한 프리랜서만 열람할 수 있습니다.",
    "post.title": "계약 게시글 작성",
    "post.body": "프리랜서를 구하기 위한 계약 게시글을 작성합니다. 확정 계약은 프리랜서와 조건을 합의한 뒤 생성합니다.",
    "post.validation": "마일스톤 지급액 합계가 예산과 정확히 같아야 게시할 수 있습니다.",
    "agreementNew.title": "확정 계약 생성",
    "agreementNew.body": "사전 대화에서 합의한 프리랜서 지갑과 마일스톤을 확정 계약으로 전환합니다.",
    "agreementNew.access": "원 게시자만 접근하고, 금액 합계가 맞지 않으면 생성 버튼은 비활성화됩니다.",
    "agreement.title": "확정 계약 상세",
    "agreement.body": "확정 계약의 예치, 제출, 승인, 분쟁, 지급 내역을 관리합니다.",
    "agreement.actions": "내 역할과 계약 상태에 맞는 작업만 실행할 수 있습니다.",
    "me.title": "내 페이지",
    "me.body": "연결된 지갑 기준으로 프리랜서, 클라이언트, 중재자 업무를 분리합니다.",
    "me.freelancer": "프리랜서 업무",
    "me.client": "클라이언트 업무",
    "me.arbiter": "중재자 업무",
    "me.posts.title": "모집 중 게시글",
    "me.posts.body": "내 지갑이 게시자인 계약 게시글과 들어온 문의를 관리합니다.",
    "me.work.title": "내 작업",
    "me.work.body": "내 지갑이 프리랜서로 지정된 확정 계약의 마일스톤을 확인합니다.",
    "me.funding.title": "예치 대기",
    "me.funding.body": "내 지갑이 클라이언트인 생성됨 상태 계약의 승인과 예치를 진행합니다.",
    "me.approvals.title": "승인 대기",
    "me.approvals.body": "제출된 마일스톤을 확인하고 승인 또는 분쟁 제기를 선택합니다.",
    "me.payouts.title": "지급 내역",
    "me.payouts.body": "프리랜서 지급 인정액, 플랫폼 수수료, 순수령액을 분리해 표시합니다.",
    "disputes.title": "분쟁 해결",
    "disputes.body": "내 지갑이 중재자로 지정된 분쟁 마일스톤만 표시합니다.",
    "disputes.evidence.title": "증거 검토",
    "disputes.evidence.body": "제출 URI, 분쟁 사유 URI, 요구사항 URI를 검토합니다.",
    "disputes.resolutions.title": "해결 내역",
    "disputes.resolutions.body": "중재자가 확정한 지급, 환불, 수수료 결과를 확인합니다.",
    "wallet.title": "지갑",
    "wallet.body": "MetaMask 연결, Sepolia 확인, MockUSDC 잔액과 승인 금액을 표시합니다.",
    "wallet.metamask": "MVP 기본 지갑은 MetaMask이며 EIP-1193 호환 지갑도 같은 방식으로 연결합니다.",
    "common.notConnected": "아직 지갑이 연결되지 않았습니다.",
    "common.dataPending": "아직 표시할 내용이 없습니다.",
    "common.open": "열기",
    "common.privateChat": "사전 대화는 게시자와 문의한 프리랜서만 접근합니다.",
    "common.walletIdentity": "지갑 주소를 기준으로 내 계약과 대화를 구분합니다.",
    "common.feeRule": "수수료는 프리랜서 지급 인정액에만 적용됩니다."
  },
  en: {
    "nav.contracts": "Contracts",
    "nav.post": "Post contract",
    "nav.messages": "Messages",
    "nav.me": "My page",
    "nav.wallet": "Wallet",
    "meta.network": "Sepolia",
    "meta.connectWallet": "Connect wallet",
    "meta.verifyWallet": "Verify wallet",
    "meta.disconnectWallet": "Log out",
    "meta.authenticating": "Authenticating",
    "meta.authenticated": "Authenticated",
    "meta.language": "Language",
    "home.eyebrow": "Global freelance escrow marketplace",
    "home.title": "Find freelance contracts. Secure payouts with escrow.",
    "home.body": "Find contracts, ask the poster questions, then move agreed work into stablecoin escrow.",
    "home.primary": "Browse contracts",
    "home.secondary": "Post a contract",
    "home.workflow": "From post to protected payout",
    "home.previewTitle": "Contract posts, pre-contract chat, and Agreements stay separate.",
    "home.previewBody": "Use posts and messages to align terms, then handle funding and payouts in the final Agreement.",
    "home.boundary": "WorkBridge is the service provider, not the default arbiter.",
    "contracts.title": "Contracts",
    "contracts.body": "Freelancers can search public contract posts and ask the poster questions from the detail page.",
    "contracts.empty": "No contract posts match your filters.",
    "contracts.filters": "Search, category, budget, and deadline filters connect here.",
    "contractDetail.title": "Contract detail",
    "contractDetail.body": "This is a contract post from the poster. It becomes an Agreement only after both sides align on terms.",
    "contractDetail.message": "Message poster",
    "contractDetail.agreement": "Only the original poster can continue to Agreement creation.",
    "profile.title": "Poster profile",
    "profile.body": "A public profile is metadata attached to a wallet address, not the authority source.",
    "messages.title": "Pre-contract 1:1 messages",
    "messages.body": "Only the poster and the interested freelancer can read and send messages in the thread.",
    "messages.access": "Only the poster and the interested freelancer can open the thread.",
    "post.title": "Post contract",
    "post.body": "Create a contract post to find a freelancer. The final Agreement is created only after both sides agree on the terms.",
    "post.validation": "Milestone payout totals must exactly match the budget before publishing.",
    "agreementNew.title": "Create Agreement",
    "agreementNew.body": "Convert the agreed freelancer wallet and milestones from the pre-contract thread into an on-chain Agreement.",
    "agreementNew.access": "Only the original poster can access this flow. Creation is disabled until totals match.",
    "agreement.title": "Agreement detail",
    "agreement.body": "Manage funding, submissions, approvals, disputes, and payout records for an on-chain Agreement.",
    "agreement.actions": "Only actions that match your role and the Agreement status are available.",
    "me.title": "My page",
    "me.body": "Freelancer, client, and arbiter work is separated by the connected wallet.",
    "me.freelancer": "Freelancer work",
    "me.client": "Client work",
    "me.arbiter": "Arbiter work",
    "me.posts.title": "Active posts",
    "me.posts.body": "Manage posts and inquiries where this wallet is the poster.",
    "me.work.title": "My work",
    "me.work.body": "Review milestones for Agreements where this wallet is the freelancer.",
    "me.funding.title": "Funding queue",
    "me.funding.body": "Approve and fund Created Agreements where this wallet is the client.",
    "me.approvals.title": "Approval queue",
    "me.approvals.body": "Review submitted milestones and choose approval or dispute.",
    "me.payouts.title": "Payouts",
    "me.payouts.body": "Show gross recognized payout, platform fee, and net received amount separately.",
    "disputes.title": "Disputes",
    "disputes.body": "Only disputed milestones assigned to this arbiter wallet appear here.",
    "disputes.evidence.title": "Evidence review",
    "disputes.evidence.body": "Review submission URI, dispute reason URI, and requirements URI.",
    "disputes.resolutions.title": "Resolutions",
    "disputes.resolutions.body": "Review payout, refund, and fee results decided by the arbiter.",
    "wallet.title": "Wallet",
    "wallet.body": "Show MetaMask connection, Sepolia status, MockUSDC balance, and allowance.",
    "wallet.metamask": "The MVP defaults to MetaMask and supports EIP-1193 compatible wallets through the same provider shape.",
    "common.notConnected": "No wallet is connected yet.",
    "common.dataPending": "There is nothing to show yet.",
    "common.open": "Open",
    "common.privateChat": "Pre-contract chat is visible only to the poster and the interested freelancer.",
    "common.walletIdentity": "Your wallet address separates your contracts and conversations.",
    "common.feeRule": "Platform fee applies only to freelancer gross payout."
  }
};

export function translate(language: Language, key: TranslationKey) {
  return dictionary[language][key];
}

export function readStoredLanguage(): Language {
  if (typeof localStorage === "undefined") return "ko";
  return localStorage.getItem("workbridge-language") === "en" ? "en" : "ko";
}
