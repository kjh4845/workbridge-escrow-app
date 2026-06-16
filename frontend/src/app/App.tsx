import { useEffect, useMemo, useState } from "react";
import type { Language } from "../shared/types";
import { AgreementNewPage } from "./agreementPages";
import { getPosts } from "./api";
import { MessagesPage } from "./chatPages";
import { formatAmount, formatDate, shortenAddress } from "./format";
import { languages, readStoredLanguage, translate, type TranslationKey } from "./i18n";
import { MyDashboardPage, MyRolePage } from "./mePages";
import { ContractDetailPage, ContractsPage, PostContractPage } from "./postPages";
import { ProfilePage } from "./profilePages";
import { navRoutes, resolveRoute, routeParams, routeUrl, routes, type AppRoute, type RouteId } from "./routes";
import type { ContractPost } from "../shared/types";
import { useWallet } from "./wallet";
import { AgreementDetailPage, WalletPage } from "./walletPages";

export function App() {
  const [language, setLanguage] = useState<Language>(() => readStoredLanguage());
  const [pathname, setPathname] = useState(() => window.location.pathname);
  const [search, setSearch] = useState(() => window.location.search);
  const wallet = useWallet();

  useEffect(() => {
    document.documentElement.lang = language;
    localStorage.setItem("workbridge-language", language);
  }, [language]);

  useEffect(() => {
    const onPopState = () => {
      setPathname(window.location.pathname);
      setSearch(window.location.search);
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const route = useMemo(() => resolveRoute(pathname), [pathname]);
  const params = useMemo(() => routeParams(route, pathname), [pathname, route]);
  const routeStateKey = `${route.id}:${wallet.address || "none"}:${wallet.isApiAuthenticated ? "auth" : "anon"}`;
  const t = (key: TranslationKey) => translate(language, key);

  function navigate(to: string) {
    window.history.pushState({}, "", to);
    setPathname(window.location.pathname);
    setSearch(window.location.search);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  return (
    <div>
      <Header route={route} language={language} setLanguage={setLanguage} wallet={wallet} navigate={navigate} t={t} />
      <main className="page-shell">
        {route.id === "home" ? (
          <HomePage language={language} navigate={navigate} t={t} />
        ) : (
          <RoutePage
            key={routeStateKey}
            route={route}
            params={params}
            search={search}
            language={language}
            wallet={wallet}
            navigate={navigate}
            t={t}
          />
        )}
      </main>
      <MobileNav route={route} navigate={navigate} t={t} />
    </div>
  );
}

type ViewProps = {
  navigate: (to: string) => void;
  t: (key: TranslationKey) => string;
};

function Header({
  route,
  language,
  setLanguage,
  wallet,
  navigate,
  t
}: ViewProps & {
  route: AppRoute;
  language: Language;
  setLanguage: (language: Language) => void;
  wallet: ReturnType<typeof useWallet>;
}) {
  return (
    <header className="app-header">
      <a className="brand" href="/" onClick={(event) => handleNav(event, "/", navigate)}>
        <span className="brand-mark">WB</span>
        <span>WorkBridge</span>
      </a>
      <nav className="primary-nav" aria-label="Primary">
        {navRoutes.map((item) => (
          <a
            key={item.id}
            href={routeUrl(item)}
            aria-current={route.navGroup === item.navGroup ? "page" : undefined}
            onClick={(event) => handleNav(event, routeUrl(item), navigate)}
          >
            {t(item.navKey as TranslationKey)}
          </a>
        ))}
      </nav>
      <div className="header-meta">
        <label className="language-control">
          <span>{t("meta.language")}</span>
          <select value={language} onChange={(event) => setLanguage(event.target.value as Language)}>
            {languages.map((item) => (
              <option key={item.value} value={item.value}>
                {item.value === "ko" ? "🇰🇷 " : "🇺🇸 "}
                {item.label}
              </option>
            ))}
          </select>
        </label>
        <span className="chip strong">{t("meta.network")}</span>
        {wallet.address ? (
          <>
            <span className="chip mono">{wallet.address.slice(0, 6)}...{wallet.address.slice(-4)}</span>
            {wallet.isApiAuthenticating || wallet.isApiAuthenticated ? (
              <span className="chip">{wallet.isApiAuthenticating ? t("meta.authenticating") : t("meta.authenticated")}</span>
            ) : null}
            {!wallet.isApiAuthenticated ? (
              <button className="button small primary" type="button" onClick={wallet.authenticateApi} disabled={wallet.isApiAuthenticating}>
                {t("meta.verifyWallet")}
              </button>
            ) : null}
            <button className="button small" type="button" onClick={wallet.disconnect}>
              {t("meta.disconnectWallet")}
            </button>
          </>
        ) : (
          <button className="button small" type="button" onClick={wallet.connect} disabled={!wallet.hasProvider || wallet.isApiAuthenticating}>
            {t("meta.connectWallet")}
          </button>
        )}
      </div>
    </header>
  );
}

function MobileNav({ route, navigate, t }: ViewProps & { route: AppRoute }) {
  return (
    <nav className="mobile-nav" aria-label="Mobile">
      {navRoutes.map((item) => (
        <a
          key={item.id}
          href={routeUrl(item)}
          aria-current={route.navGroup === item.navGroup ? "page" : undefined}
          onClick={(event) => handleNav(event, routeUrl(item), navigate)}
        >
          {t(item.navKey as TranslationKey)}
        </a>
      ))}
    </nav>
  );
}

function HomePage({ language, navigate, t }: ViewProps & { language: Language }) {
  const copy = homeCopy(language);
  const [recentPosts, setRecentPosts] = useState<ContractPost[]>([]);
  const [loadingPosts, setLoadingPosts] = useState(true);
  const [postError, setPostError] = useState("");

  useEffect(() => {
    let active = true;
    setLoadingPosts(true);
    setPostError("");
    getPosts({ limit: 3 })
      .then(({ posts }) => {
        if (active) setRecentPosts(posts);
      })
      .catch((cause: unknown) => {
        if (active) setPostError(copy.loadRetry);
      })
      .finally(() => {
        if (active) setLoadingPosts(false);
      });
    return () => {
      active = false;
    };
  }, [copy.loadFailed]);

  const previewPost = recentPosts[0];

  return (
    <section className="home-page">
      <section className="home-hero">
        <div className="home-hero-copy">
          <p className="eyebrow">{copy.eyebrow}</p>
          <h1>{copy.title}</h1>
          <p>{copy.body}</p>
          <div className="home-cta-row">
            <a className="button primary" href="/contracts" onClick={(event) => handleNav(event, "/contracts", navigate)}>
              {copy.browse}
            </a>
            <a
              className="button"
              href="/post-contract"
              onClick={(event) => handleNav(event, "/post-contract", navigate)}
            >
              {copy.post}
            </a>
            <a className="button ghost" href="#workflow">
              {copy.workflowLink}
            </a>
          </div>
        </div>
        <aside className="home-product-preview">
          <div className="preview-topbar">
            <span className="status-pill pill-open">{copy.openPost}</span>
            <span className="mono">{copy.previewMeta}</span>
          </div>
          <div className="preview-main">
            <div>
              <p className="eyebrow">{copy.postType}</p>
              <h2>{copy.previewTitle}</h2>
              <p>{copy.previewBody}</p>
            </div>
            <span className="budget-block preview-budget">
              <span>{copy.budget}</span>
              <strong>{previewPost ? formatAmount(previewPost.budgetAmount) : "-"}</strong>
              <em>{previewPost?.budgetToken || "MockUSDC"}</em>
            </span>
          </div>
          <div className="preview-message">
            <div className="preview-message-head">
              <span>{copy.privateInquiry}</span>
              <strong>{copy.twoParty}</strong>
            </div>
            <div className="mini-bubble">{copy.messageOne}</div>
            <div className="mini-bubble sent">{copy.messageTwo}</div>
          </div>
          <div className="preview-escrow">
            <div>
              <p className="eyebrow">{copy.agreement}</p>
              <ol className="home-status-track">
                <li>{copy.created}</li>
                <li>{copy.funded}</li>
                <li>{copy.submitted}</li>
                <li>{copy.approved}</li>
              </ol>
            </div>
            <p className="notice success">{copy.feeNotice}</p>
          </div>
        </aside>
      </section>

      <section className="home-search-strip">
        <div className="home-section-head">
          <div>
            <p className="eyebrow">{copy.marketplace}</p>
            <h2>{copy.marketTitle}</h2>
          </div>
          <a className="button primary" href="/contracts" onClick={(event) => handleNav(event, "/contracts", navigate)}>
            {copy.viewAll}
          </a>
        </div>
        <form className="home-search-row" aria-label={copy.searchLabel}>
          <label className="control">
            <input type="search" placeholder={copy.searchPlaceholder} aria-label={copy.searchPlaceholder} />
          </label>
          <div className="filter-chips" aria-label={copy.popularFilters}>
            {copy.filters.map((item) => (
              <a key={item} href="/contracts" onClick={(event) => handleNav(event, "/contracts", navigate)}>{item}</a>
            ))}
          </div>
        </form>
        <div className="home-contract-preview">
          {loadingPosts ? <HomeContractState title={copy.loadingPosts} /> : null}
          {postError ? <HomeContractState title={copy.loadFailed} body={postError} /> : null}
          {!loadingPosts && !postError && recentPosts.length === 0 ? (
            <HomeContractState title={copy.emptyPosts} body={copy.emptyPostsBody} />
          ) : null}
          {recentPosts.map((post) => (
            <article className="home-contract-card" key={post.id}>
              <span className="status-pill pill-open">{statusLabel(post.status, language)}</span>
              <h3 data-user-content="true">{post.title}</h3>
              <dl>
                <div><dt>{copy.poster}</dt><dd className="mono">{shortenAddress(post.posterAddress)}</dd></div>
                <div><dt>{copy.budget}</dt><dd>{formatAmount(post.budgetAmount)} {post.budgetToken}</dd></div>
                <div><dt>{copy.deadline}</dt><dd>{formatDate(post.deadline, language)}</dd></div>
              </dl>
              <div className="card-actions">
                <a className="button" href={`/contracts/${post.id}`} onClick={(event) => handleNav(event, `/contracts/${post.id}`, navigate)}>
                  {copy.viewDetails}
                </a>
                <a className="button primary" href={`/contracts/${post.id}`} onClick={(event) => handleNav(event, `/contracts/${post.id}`, navigate)}>
                  {copy.messagePoster}
                </a>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section id="workflow" className="home-workflow">
        <div className="home-section-head">
          <div>
            <p className="eyebrow">{copy.workflowEyebrow}</p>
            <h2>{copy.workflowTitle}</h2>
          </div>
          <p>{copy.workflowBody}</p>
        </div>
        <div className="workflow-grid">
          {copy.steps.map((step, index) => (
            <article key={step.title}>
              <span>{String(index + 1).padStart(2, "0")}</span>
              <h3>{step.title}</h3>
              <p>{step.body}</p>
            </article>
          ))}
        </div>
        <p className="notice warning">{copy.providerBoundary}</p>
      </section>

      <section className="home-role-grid" aria-label={copy.roleLabel}>
        {copy.roles.map((role) => (
          <article key={role.title}>
            <h2>{role.title}</h2>
            <ul>
              {role.items.map((item) => <li key={item}>{item}</li>)}
            </ul>
            <a className={`button ${role.primary ? "primary" : ""}`} href={role.href} onClick={(event) => handleNav(event, role.href, navigate)}>
              {role.action}
            </a>
          </article>
        ))}
      </section>

      <section className="home-trust-grid" aria-label={copy.boundaryLabel}>
        <div className="home-section-head">
          <div>
            <p className="eyebrow">{copy.boundaryEyebrow}</p>
            <h2>{copy.boundaryTitle}</h2>
          </div>
        </div>
        {copy.boundaries.map((item) => (
          <article key={item.title}>
            <h3>{item.title}</h3>
            <p>{item.body}</p>
          </article>
        ))}
      </section>

      <section className="home-final-cta">
        <div>
          <p className="eyebrow">WorkBridge</p>
          <h2>{copy.finalTitle}</h2>
        </div>
        <div className="home-cta-row">
          <a className="button primary" href="/contracts" onClick={(event) => handleNav(event, "/contracts", navigate)}>{copy.browse}</a>
          <a className="button" href="/post-contract" onClick={(event) => handleNav(event, "/post-contract", navigate)}>{copy.post}</a>
          <a className="button ghost" href="/wallet" onClick={(event) => handleNav(event, "/wallet", navigate)}>{t("nav.wallet")}</a>
          <a className="button ghost" href="/messages" onClick={(event) => handleNav(event, "/messages", navigate)}>{t("nav.messages")}</a>
        </div>
      </section>
    </section>
  );
}

function HomeContractState({ title, body }: { title: string; body?: string }) {
  return (
    <article className="home-contract-card">
      <h3>{title}</h3>
      {body ? <p>{body}</p> : null}
    </article>
  );
}

function statusLabel(status: ContractPost["status"], language: Language) {
  const ko: Record<ContractPost["status"], string> = {
    draft: "임시 저장",
    open: "공개",
    in_discussion: "문의 진행",
    converted: "계약 전환",
    closed: "종료"
  };
  const en: Record<ContractPost["status"], string> = {
    draft: "Draft",
    open: "Open",
    in_discussion: "In discussion",
    converted: "Converted",
    closed: "Closed"
  };
  return language === "ko" ? ko[status] : en[status];
}

function homeCopy(language: Language) {
  return language === "ko"
    ? {
        eyebrow: "글로벌 프리랜서 에스크로 마켓플레이스",
        title: "프리랜서 계약은 찾기 쉽게, 지급은 안전하게",
        body: "계약을 찾고, 게시자에게 바로 문의한 뒤, 합의된 작업만 안전한 에스크로로 전환하세요.",
        browse: "계약 탐색",
        post: "계약 올리기",
        workflowLink: "진행 방식 보기",
        openPost: "공개 계약 게시글",
        previewMeta: "사전 문의 가능",
        postType: "계약 게시글",
        previewTitle: "마일스톤 에스크로 계약 검토",
        previewBody: "작업 범위, 예산, 마감일, 요구사항, 게시자 정보를 계약 확정 전부터 확인할 수 있습니다.",
        budget: "예산",
        privateInquiry: "계약 전 1:1 문의",
        twoParty: "게시자 + 프리랜서",
        messageOne: "확정 계약 전에 중재자 지갑과 작업 범위를 확인할 수 있을까요?",
        messageTwo: "네. 범위와 지갑 주소가 합의된 뒤에만 에스크로를 생성합니다.",
        agreement: "확정 계약",
        created: "생성",
        funded: "예치",
        submitted: "제출",
        approved: "승인",
        feeNotice: "플랫폼 수수료는 프리랜서 지급 인정액에만 적용됩니다.",
        marketplace: "계약 마켓",
        marketTitle: "게시된 계약 기회에서 시작하세요",
        viewAll: "전체 보기",
        searchLabel: "홈 계약 검색",
        searchPlaceholder: "계약 검색",
        popularFilters: "인기 필터",
        filters: ["웹 개발", "UI/UX 디자인", "번역/현지화", "마케팅", "데이터 분석", "AI 자동화"],
        loadingPosts: "최근 계약을 불러오는 중입니다.",
        loadFailed: "최근 계약을 불러오지 못했습니다.",
        loadRetry: "새로고침하거나 잠시 후 다시 확인하세요.",
        emptyPosts: "아직 공개된 계약이 없습니다.",
        emptyPostsBody: "첫 계약 게시글을 올리면 이 영역에 표시됩니다.",
        poster: "게시자",
        deadline: "마감일",
        viewDetails: "상세 보기",
        messagePoster: "게시자에게 문의",
        workflowEyebrow: "진행 방식",
        workflowTitle: "게시글에서 안전한 지급까지",
        workflowBody: "게시글과 사전 대화로 조건을 맞추고, 프리랜서가 선택된 뒤 확정 계약과 에스크로를 진행합니다.",
        providerBoundary: "WorkBridge는 서비스 제공자이며 기본 중재자가 아닙니다.",
        steps: [
          { title: "게시", body: "클라이언트가 프리랜서를 구하기 위한 계약 게시글을 올립니다." },
          { title: "문의", body: "프리랜서가 게시자에게 1:1로 범위, 일정, 지급 조건을 확인합니다." },
          { title: "합의", body: "게시자가 프리랜서를 선택하고 마일스톤과 지급액을 확정합니다." },
          { title: "에스크로", body: "예치, 제출, 승인, 분쟁 처리는 확정 계약 화면에서 진행합니다." }
        ],
        roleLabel: "역할별 시작점",
        roles: [
          { title: "프리랜서", items: ["계약 찾기", "게시자에게 문의", "내 작업과 지급 확인"], href: "/contracts", action: "계약 찾기", primary: true },
          { title: "클라이언트", items: ["계약 게시글 작성", "문의 검토", "선택한 계약 예치"], href: "/post-contract", action: "계약 올리기", primary: true },
          { title: "중재자", items: ["배정된 분쟁만 확인", "증거 자료 검토", "지급/환불 비율 결정"], href: "/me/disputes", action: "분쟁 보기" }
        ],
        boundaryLabel: "지급과 책임 범위",
        boundaryEyebrow: "범위",
        boundaryTitle: "지급과 책임 범위",
        boundaries: [
          { title: "스테이블 코인 에스크로", body: "테스트 환경에서는 MockUSDC로 예치와 지급 흐름을 확인합니다." },
          { title: "명확한 플랫폼 수수료", body: "수수료는 프리랜서에게 인정된 지급액에만 적용됩니다." },
          { title: "분리된 중재자 역할", body: "중재자는 계약에서 지정된 별도 지갑이며 서비스 제공자가 기본 중재자가 아닙니다." },
          { title: "비공개 사전 대화", body: "게시자와 문의한 프리랜서만 기본적으로 대화방을 볼 수 있습니다." }
        ],
        finalTitle: "계약 게시글에서 시작하세요."
      }
    : {
        eyebrow: "Global freelance escrow marketplace",
        title: "Find freelance contracts. Secure payouts with escrow.",
        body: "Find contract opportunities, ask the poster questions, then move agreed work into protected escrow.",
        browse: "Browse contracts",
        post: "Post a contract",
        workflowLink: "How it works",
        openPost: "Open contract post",
        previewMeta: "Inquiry available",
        postType: "Contract post",
        previewTitle: "Milestone escrow contract review",
        previewBody: "Scope, budget, deadline, requirements, and poster details stay visible before final Agreement creation.",
        budget: "Budget",
        privateInquiry: "Pre-contract 1:1 inquiry",
        twoParty: "Poster + freelancer",
        messageOne: "Can we confirm the arbiter wallet and work scope before creating the Agreement?",
        messageTwo: "Yes. Escrow starts only after scope and wallet addresses are agreed.",
        agreement: "Agreement",
        created: "Created",
        funded: "Funded",
        submitted: "Submitted",
        approved: "Approved",
        feeNotice: "Platform fee applies only to freelancer recognized payout.",
        marketplace: "Marketplace",
        marketTitle: "Start with posted contract opportunities",
        viewAll: "View all",
        searchLabel: "Home contract search",
        searchPlaceholder: "Search contracts",
        popularFilters: "Popular filters",
        filters: ["Web development", "UI/UX design", "Translation", "Marketing", "Data analysis", "AI automation"],
        loadingPosts: "Loading recent contracts.",
        loadFailed: "Could not load recent contracts.",
        loadRetry: "Refresh the page or try again shortly.",
        emptyPosts: "No open contracts yet.",
        emptyPostsBody: "Published contract posts will appear here.",
        poster: "Poster",
        deadline: "Deadline",
        viewDetails: "View details",
        messagePoster: "Message poster",
        workflowEyebrow: "Workflow",
        workflowTitle: "From post to protected payout",
        workflowBody: "Use posts and pre-contract chat to align terms, then create the final Agreement after a freelancer is selected.",
        providerBoundary: "WorkBridge is the service provider, not the default arbiter.",
        steps: [
          { title: "Post", body: "A client publishes a contract post to find a freelancer." },
          { title: "Ask", body: "A freelancer asks the poster about scope, schedule, and payment terms in 1:1 chat." },
          { title: "Agree", body: "The poster selects a freelancer and confirms milestones and payout amounts." },
          { title: "Escrow", body: "Funding, submission, approval, and disputes happen on the Agreement page." }
        ],
        roleLabel: "Role entry points",
        roles: [
          { title: "Freelancer", items: ["Find work", "Ask the poster", "Track work and payouts"], href: "/contracts", action: "Browse contracts", primary: true },
          { title: "Client", items: ["Post opportunities", "Review inquiries", "Fund selected Agreements"], href: "/post-contract", action: "Post a contract", primary: true },
          { title: "Arbiter", items: ["See assigned disputes only", "Review evidence", "Decide payout/refund split"], href: "/me/disputes", action: "Open disputes" }
        ],
        boundaryLabel: "Payment and responsibility boundaries",
        boundaryEyebrow: "Boundaries",
        boundaryTitle: "Payment and responsibility boundaries",
        boundaries: [
          { title: "Stablecoin escrow", body: "The test environment uses MockUSDC to demonstrate funding and payout flow." },
          { title: "Clear platform fee", body: "The fee applies only to the freelancer amount recognized for payout." },
          { title: "Separate arbiter role", body: "The arbiter is a separate wallet chosen for the Agreement, not WorkBridge by default." },
          { title: "Private pre-contract chat", body: "Only the poster and interested freelancer can access the thread by default." }
        ],
        finalTitle: "Start from a contract post."
      };
}

function RoutePage({
  route,
  params,
  search,
  language,
  wallet,
  navigate,
  t
}: ViewProps & { route: AppRoute; params: Record<string, string>; search: string; language: Language; wallet: ReturnType<typeof useWallet> }) {
  if (route.id === "me") return <MyDashboardPage language={language} wallet={wallet} navigate={navigate} t={t} />;

  return (
    <section>
      <PageHeading route={route} wallet={wallet} t={t} />
      <RouteSpecificContent routeId={route.id} params={params} search={search} language={language} wallet={wallet} navigate={navigate} t={t} />
    </section>
  );
}

function PageHeading({ route, wallet, t }: { route: AppRoute; wallet: ReturnType<typeof useWallet>; t: (key: TranslationKey) => string }) {
  return (
    <div className="page-heading">
      <div>
        <p className="eyebrow">WorkBridge</p>
        <h1>{t(route.titleKey)}</h1>
        <p>{t(route.bodyKey)}</p>
      </div>
      <span className="status-pill">{wallet.address ? `${wallet.address.slice(0, 6)}...${wallet.address.slice(-4)}` : t("common.notConnected")}</span>
    </div>
  );
}

function RouteSpecificContent({
  routeId,
  params,
  search,
  language,
  wallet,
  navigate,
  t
}: ViewProps & { routeId: RouteId; params: Record<string, string>; search: string; language: Language; wallet: ReturnType<typeof useWallet> }) {
  if (routeId === "contracts") {
    return <ContractsPage language={language} wallet={wallet} navigate={navigate} t={t} />;
  }

  if (routeId === "contractDetail") {
    return <ContractDetailPage postId={params.postId || ""} language={language} wallet={wallet} navigate={navigate} t={t} />;
  }

  if (routeId === "profile") {
    return <ProfilePage walletOrSlug={params.walletOrSlug || ""} language={language} navigate={navigate} />;
  }

  if (routeId === "post") {
    return <PostContractPage language={language} wallet={wallet} navigate={navigate} t={t} />;
  }

  if (routeId === "messages") {
    return <MessagesPage threadId={params.threadId} language={language} wallet={wallet} navigate={navigate} t={t} />;
  }

  if (routeId === "agreementNew") {
    return <AgreementNewPage search={search} language={language} wallet={wallet} navigate={navigate} t={t} />;
  }

  if (routeId === "agreement") {
    return <AgreementDetailPage agreementId={params.agreementId || "0"} language={language} wallet={wallet} t={t} />;
  }

  if (routeId === "wallet") {
    return <WalletPage language={language} wallet={wallet} t={t} />;
  }

  if (
    routeId === "mePosts" ||
    routeId === "meWork" ||
    routeId === "meFunding" ||
    routeId === "meApprovals" ||
    routeId === "mePayouts" ||
    routeId === "disputes" ||
    routeId === "disputeEvidence" ||
    routeId === "disputeResolutions"
  ) {
    return <MyRolePage routeId={routeId} language={language} wallet={wallet} navigate={navigate} t={t} />;
  }

  return (
    <div className="panel empty-state">
      <h2>{t("common.dataPending")}</h2>
      <p>{routeLabel(routeId)}</p>
    </div>
  );
}

function routeLabel(_routeId: RouteId) {
  return "Page not available.";
}

function handleNav(event: React.MouseEvent<HTMLAnchorElement>, to: string, navigate: (to: string) => void) {
  event.preventDefault();
  navigate(to);
}
