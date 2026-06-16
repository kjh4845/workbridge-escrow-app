import { useEffect, useState } from "react";
import type { AgreementLink, ChatThread, ContractPost, Language } from "../shared/types";
import { getMeAgreementLinks, getMePosts, getMeSummary, getThreads, type MeSummary } from "./api";
import { contractConfig } from "./contracts";
import { formatAmount, formatDate, shortenAddress } from "./format";
import type { TranslationKey } from "./i18n";
import type { RouteId } from "./routes";
import {
  createSessionApiHeaders,
  readAgreement,
  readMilestones,
  type AgreementView,
  type MilestoneView,
  type WalletState
} from "./wallet";

type PageProps = {
  language: Language;
  wallet: WalletState;
  navigate: (to: string) => void;
  t: (key: TranslationKey) => string;
};

type Copy = ReturnType<typeof copyFor>;
type RoleAgreementItem = {
  link: AgreementLink;
  agreement?: AgreementView;
  milestones?: MilestoneView[];
  loadError?: string;
  deploymentMismatch?: boolean;
};
type DashboardTaskCounts = {
  freelancerWork?: number;
  freelancerPayouts?: number;
  clientFunding?: number;
  clientApprovals?: number;
  arbiterDisputes?: number;
  arbiterEvidence?: number;
  arbiterResolutions?: number;
};

export function MyDashboardPage({ language, wallet, navigate, t }: PageProps) {
  const copy = copyFor(language);
  const [summary, setSummary] = useState<MeSummary>();
  const [taskCounts, setTaskCounts] = useState<DashboardTaskCounts>({});
  const [summaryOwner, setSummaryOwner] = useState("");
  const [status, setStatus] = useState("");
  const authenticatedAddress = wallet.address && wallet.isApiAuthenticated ? wallet.address.toLowerCase() : "";
  const summaryForView = summaryOwner === authenticatedAddress ? summary : undefined;
  const taskCountsForView = summaryOwner === authenticatedAddress ? taskCounts : {};

  useEffect(() => {
    if (!wallet.address) {
      setSummary(undefined);
      setTaskCounts({});
      setSummaryOwner("");
      setStatus("");
      return;
    }
    if (!wallet.isApiAuthenticated) {
      setSummary(undefined);
      setTaskCounts({});
      setSummaryOwner("");
      setStatus(copy.authRequired);
      return;
    }

    let active = true;
    const owner = wallet.address.toLowerCase();
    setStatus(copy.loadingData);
    loadDashboardData(wallet.address, copy)
      .then((result) => {
        if (!active) return;
        setSummary(result.summary);
        setTaskCounts(result.taskCounts);
        setSummaryOwner(owner);
        setStatus("");
      })
      .catch((cause) => {
        if (active) setStatus(cause instanceof Error ? cause.message : copy.requestFailed);
      });

    return () => {
      active = false;
    };
  }, [copy.authRequired, copy.loadingData, copy.requestFailed, wallet.address, wallet.isApiAuthenticated]);

  async function loadSummary() {
    setStatus("");
    if (!wallet.address) {
      setStatus(copy.connectFirst);
      return;
    }
    try {
      if (!wallet.isApiAuthenticated) await wallet.authenticateApi();
      const owner = wallet.address.toLowerCase();
      const result = await loadDashboardData(wallet.address, copy);
      setSummary(result.summary);
      setTaskCounts(result.taskCounts);
      setSummaryOwner(owner);
    } catch (cause) {
      setStatus(cause instanceof Error ? cause.message : copy.requestFailed);
    }
  }

  return (
    <section>
      <div className="page-heading">
        <div>
          <p className="eyebrow">WorkBridge</p>
          <h1>{t("me.title")}</h1>
          <p>{t("me.body")}</p>
        </div>
        <button className="button primary" type="button" onClick={loadSummary} disabled={!wallet.address || wallet.isApiAuthenticating}>
          <span aria-hidden="true">🔄</span>
          <span>{wallet.isApiAuthenticated ? copy.loadMyData : copy.authenticateAndLoad}</span>
        </button>
      </div>
      {!wallet.address ? <p className="notice access-lock">{copy.loadToView}</p> : null}
      {status ? <p className="notice">{status}</p> : null}
      {authenticatedAddress ? <div className="grid-three">
        <RolePanel
          eyebrow={t("me.freelancer")}
          title={copy.freelancerWorkspace}
          body={copy.freelancerBody}
          variant="freelancer"
          items={[
            [t("nav.messages"), summaryForView?.freelancerThreads],
            [t("me.work.title"), taskCountsForView.freelancerWork],
            [t("me.payouts.title"), taskCountsForView.freelancerPayouts]
          ]}
          links={[
            ["/messages", copy.reviewThreads, "💬", "message"],
            ["/me/work", copy.trackWork, "📤", "work"],
            ["/me/payouts", copy.viewReceipts, "🧾", "receipt"]
          ]}
          navigate={navigate}
          copy={copy}
        />
        <RolePanel
          eyebrow={t("me.client")}
          title={copy.clientWorkspace}
          body={copy.clientBody}
          variant="client"
          items={[
            [t("me.posts.title"), summaryForView?.posts],
            [t("me.funding.title"), taskCountsForView.clientFunding],
            [t("me.approvals.title"), taskCountsForView.clientApprovals]
          ]}
          links={[
            ["/me/posts", copy.managePosts, "📋", "list"],
            ["/me/funding", copy.fundEscrow, "💰", "fund"],
            ["/me/approvals", copy.approveMilestone, "✅", "approve"]
          ]}
          navigate={navigate}
          copy={copy}
        />
        <RolePanel
          eyebrow={t("me.arbiter")}
          title={copy.arbiterWorkspace}
          body={copy.arbiterBody}
          variant="arbiter"
          items={[
            [t("disputes.title"), taskCountsForView.arbiterDisputes],
            [t("disputes.evidence.title"), taskCountsForView.arbiterEvidence],
            [t("disputes.resolutions.title"), taskCountsForView.arbiterResolutions]
          ]}
          links={[
            ["/me/disputes", copy.resolveDisputes, "⚖️", "danger"],
            ["/me/disputes/evidence", copy.reviewEvidence, "📎", "evidence"],
            ["/me/disputes/resolutions", copy.viewResolutions, "🛡️", "resolution"]
          ]}
          navigate={navigate}
          copy={copy}
        />
      </div> : null}
    </section>
  );
}

export function MyRolePage({ routeId, language, wallet, navigate, t }: PageProps & { routeId: RouteId }) {
  const copy = copyFor(language);
  const [posts, setPosts] = useState<ContractPost[]>([]);
  const [threads, setThreads] = useState<ChatThread[]>([]);
  const [roleAgreements, setRoleAgreements] = useState<RoleAgreementItem[]>([]);
  const [dataOwner, setDataOwner] = useState("");
  const [status, setStatus] = useState("");

  const config = roleConfig(routeId, t, copy);
  const authenticatedAddress = wallet.address && wallet.isApiAuthenticated ? wallet.address.toLowerCase() : "";
  const canShowPrivateData = Boolean(authenticatedAddress && dataOwner === authenticatedAddress);

  useEffect(() => {
    if (!wallet.address) {
      setPosts([]);
      setThreads([]);
      setRoleAgreements([]);
      setDataOwner("");
      setStatus("");
      return;
    }
    if (!wallet.isApiAuthenticated) {
      setPosts([]);
      setThreads([]);
      setRoleAgreements([]);
      setDataOwner("");
      setStatus(copy.authRequired);
      return;
    }

    let active = true;
    const owner = wallet.address.toLowerCase();
    setStatus(copy.loadingData);

    if (routeId === "mePosts") {
      createSessionApiHeaders(wallet.address)
        .then((sessionHeaders) => Promise.all([getMePosts(sessionHeaders), getThreads(sessionHeaders)]))
        .then(([postResult, threadResult]) => {
          if (!active) return;
          setPosts(postResult.posts);
          setThreads(threadResult.threads.filter((thread) => thread.posterAddress === wallet.address?.toLowerCase()));
          setRoleAgreements([]);
          setDataOwner(owner);
          setStatus("");
        })
        .catch((cause) => {
          if (active) setStatus(cause instanceof Error ? cause.message : copy.requestFailed);
        });
    } else {
      createSessionApiHeaders(wallet.address)
        .then((authHeaders) => getMeAgreementLinks(config.apiPath, authHeaders))
        .then((result) => Promise.all(result.agreementLinks.map((link) => loadRoleAgreement(link, copy))))
        .then((enriched) => {
          if (!active) return;
          setRoleAgreements(enriched);
          setPosts([]);
          setThreads([]);
          setDataOwner(owner);
          setStatus("");
        })
        .catch((cause) => {
          if (active) setStatus(cause instanceof Error ? cause.message : copy.requestFailed);
        });
    }

    return () => {
      active = false;
    };
  }, [config.apiPath, copy.authRequired, copy.loadingData, copy.requestFailed, routeId, wallet.address, wallet.isApiAuthenticated]);

  async function loadData() {
    setStatus("");
    if (!wallet.address) {
      setStatus(copy.connectFirst);
      return;
    }
    try {
      if (!wallet.isApiAuthenticated) await wallet.authenticateApi();
      const owner = wallet.address.toLowerCase();
      if (routeId === "mePosts") {
        const sessionHeaders = await createSessionApiHeaders(wallet.address);
        const postHeaders = { ...sessionHeaders };
        const threadHeaders = { ...sessionHeaders };
        const [postResult, threadResult] = await Promise.all([getMePosts(postHeaders), getThreads(threadHeaders)]);
        setPosts(postResult.posts);
        setThreads(threadResult.threads.filter((thread) => thread.posterAddress === wallet.address?.toLowerCase()));
        setRoleAgreements([]);
        setDataOwner(owner);
        return;
      }

      const authHeaders = await createSessionApiHeaders(wallet.address);
      const result = await getMeAgreementLinks(config.apiPath, authHeaders);
      const enriched = await Promise.all(result.agreementLinks.map((link) => loadRoleAgreement(link, copy)));
      setRoleAgreements(enriched);
      setPosts([]);
      setThreads([]);
      setDataOwner(owner);
    } catch (cause) {
      setStatus(cause instanceof Error ? cause.message : copy.requestFailed);
    }
  }

  return (
    <div className="detail-grid">
      <section className="panel">
        <div className="section-row">
          <div>
            <h2>{config.title}</h2>
            <p>{config.body}</p>
          </div>
          <button className="button" type="button" onClick={loadData} disabled={!wallet.address || wallet.isApiAuthenticating}>
            <span aria-hidden="true">🔄</span>
            <span>{wallet.isApiAuthenticated ? copy.loadMyData : copy.authenticateAndLoad}</span>
          </button>
        </div>
        {status ? <p className="notice">{status}</p> : null}
        {canShowPrivateData && routeId === "mePosts" ? (
          <PostsAndThreads posts={posts} threads={threads} language={language} navigate={navigate} copy={copy} />
        ) : canShowPrivateData ? (
          <AgreementLinkList routeId={routeId} items={roleAgreements} navigate={navigate} copy={copy} />
        ) : null}
      </section>
      <aside className="panel side-panel">
        <h2>{copy.dataSource}</h2>
        <ul className="plain-list">
          <li>{config.rule}</li>
          <li>{copy.walletRule}</li>
          <li>{copy.onchainRule}</li>
        </ul>
      </aside>
    </div>
  );
}

function RolePanel({
  eyebrow,
  title,
  body,
  variant,
  items,
  links,
  navigate,
  copy
}: {
  eyebrow: string;
  title: string;
  body: string;
  variant: "freelancer" | "client" | "arbiter";
  items: Array<[string, number | undefined]>;
  links: Array<[string, string, string, string]>;
  navigate: (to: string) => void;
  copy: Copy;
}) {
  const knownValues = items.map(([, value]) => value).filter((value): value is number => typeof value === "number");
  const summary = knownValues.length ? knownValues.reduce((sum, value) => sum + value, 0) : undefined;

  return (
    <section className={`panel workspace-card workspace-${variant}`}>
      <div className="workspace-top">
        <div>
          <p className="eyebrow">{eyebrow}</p>
          <h2>{title}</h2>
        </div>
        <span className="workspace-icon" aria-hidden="true">{variant === "freelancer" ? "🧑‍💻" : variant === "client" ? "🏢" : "⚖️"}</span>
      </div>
      {typeof summary === "number" ? (
        <div className="workspace-count">
          <span>{summary}</span>
          <small>{copy.visibleItems}</small>
        </div>
      ) : null}
      <p className="workspace-summary">{body}</p>
      <ul className="section-list workspace-actions">
        {links.map(([href, label, emoji, tone]) => (
          <li key={href}>
            <a className={`task-button tone-${tone}`} href={href} onClick={(event) => handleNav(event, href, navigate)}>
              <span aria-hidden="true">{emoji}</span>
              <span>{label}</span>
            </a>
          </li>
        ))}
      </ul>
      <dl className="workspace-metrics">
        {items.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value ?? "-"}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function PostsAndThreads({
  posts,
  threads,
  language,
  navigate,
  copy
}: {
  posts: ContractPost[];
  threads: ChatThread[];
  language: Language;
  navigate: (to: string) => void;
  copy: Copy;
}) {
  return (
    <div className="form-grid">
      <h3>{copy.myPosts}</h3>
      {posts.length === 0 ? <p>{copy.noData}</p> : null}
      {posts.map((post) => (
        <article className="post-card" key={post.id}>
          {(() => {
            const postThreads = threads.filter((thread) => thread.postId === post.id);
            const isOpenPost = post.status === "open" || post.status === "in_discussion";
            const canCreateAgreement = isOpenPost && !post.convertedAgreementId;
            return (
              <>
          <div className="post-title-row">
            <div>
              <span className="status-pill">{post.status}</span>
              <h2 data-user-content="true">{post.title}</h2>
            </div>
            <strong className="amount-block">{formatAmount(post.budgetAmount)} {post.budgetToken}</strong>
          </div>
          <dl className="post-meta">
            <div><dt>{copy.deadline}</dt><dd>{formatDate(post.deadline, language)}</dd></div>
            <div><dt>{copy.category}</dt><dd>{post.category}</dd></div>
            <div><dt>{copy.inquiries}</dt><dd>{threads.filter((thread) => thread.postId === post.id).length}</dd></div>
          </dl>
          {post.convertedAgreementId ? (
            <button className="button" type="button" onClick={() => navigate(`/agreements/${post.convertedAgreementId}`)}>
              {copy.openAgreement}
            </button>
          ) : isOpenPost ? (
            <button className="button" type="button" onClick={() => navigate(`/contracts/${post.id}`)}>
              {copy.openDetail}
            </button>
          ) : (
            <p className="notice">{copy.closedPostHidden}</p>
          )}
          {postThreads.length ? (
            <div className="thread-action-list">
              {postThreads.map((thread) => (
                <div className="thread-action-row" key={thread.id}>
                  <span className="mono">{shortenAddress(thread.freelancerAddress)}</span>
                  <button
                    className="button primary small"
                    type="button"
                    onClick={() =>
                      navigate(
                        `/agreements/new?postId=${post.id}&threadId=${thread.id}&freelancerAddress=${encodeURIComponent(thread.freelancerAddress)}`
                      )
                    }
                    disabled={!canCreateAgreement || Boolean(thread.convertedAgreementId)}
                  >
                    {thread.convertedAgreementId ? copy.converted : canCreateAgreement ? copy.createAgreement : copy.closedPost}
                  </button>
                </div>
              ))}
            </div>
          ) : null}
              </>
            );
          })()}
        </article>
      ))}
    </div>
  );
}

function AgreementLinkList({
  routeId,
  items,
  navigate,
  copy
}: {
  routeId: RouteId;
  items: RoleAgreementItem[];
  navigate: (to: string) => void;
  copy: Copy;
}) {
  const visibleItems = items.filter((item) => !item.deploymentMismatch && roleItemMatches(routeId, item));
  return (
    <div className="agreement-list">
      {visibleItems.length === 0 ? <p>{copy.noData}</p> : null}
      {visibleItems.map(({ link, agreement, milestones, loadError }) => {
        const actionLabel = agreementListStatusLabel(routeId, milestones, copy);
        return (
        <article className="post-card agreement-summary-card" key={link.agreementId}>
          <div>
            <span className="status-pill">Agreement</span>
            {actionLabel ? <span className="status-pill pill-open">{actionLabel}</span> : null}
            <h2 data-user-content="true">{agreement?.title || `${copy.agreement} ${link.agreementId}`}</h2>
          </div>
          <dl className="post-meta agreement-summary-meta">
            <div>
              <dt>{copy.postNumber}</dt>
              <dd>{link.postId}</dd>
            </div>
          </dl>
          <div className="agreement-card-action">
            <button className="button" type="button" onClick={() => navigate(`/agreements/${link.agreementId}`)}>
              {copy.openDetail}
            </button>
          </div>
          {loadError ? <p className="form-error">{copy.onchainLoadFailed}: {loadError}</p> : null}
        </article>
        );
      })}
    </div>
  );
}

async function loadRoleAgreement(link: AgreementLink, copy: Copy): Promise<RoleAgreementItem> {
  try {
    if (contractConfig.escrowAddress && link.escrowAddress.toLowerCase() !== contractConfig.escrowAddress.toLowerCase()) {
      return { link, deploymentMismatch: true, loadError: copy.deploymentMismatch };
    }
    const agreement = await readAgreement(link.agreementId);
    const milestones = await readMilestones(link.agreementId, agreement.milestoneCount);
    return { link, agreement, milestones };
  } catch (cause) {
    return { link, loadError: cause instanceof Error && cause.message === "AGREEMENT_NOT_FOUND" ? copy.agreementNotFound : cause instanceof Error ? cause.message : copy.requestFailed };
  }
}

async function loadDashboardData(address: NonNullable<WalletState["address"]>, copy: Copy) {
  const authHeaders = await createSessionApiHeaders(address);
  const [
    summaryResult,
    freelancerWork,
    freelancerPayouts,
    clientFunding,
    clientApprovals,
    arbiterDisputes,
    arbiterEvidence,
    arbiterResolutions
  ] = await Promise.all([
    getMeSummary({ ...authHeaders }),
    loadVisibleAgreementCount("meWork", "/api/me/work", { ...authHeaders }, copy),
    loadVisibleAgreementCount("mePayouts", "/api/me/payouts", { ...authHeaders }, copy),
    loadVisibleAgreementCount("meFunding", "/api/me/funding", { ...authHeaders }, copy),
    loadVisibleAgreementCount("meApprovals", "/api/me/approvals", { ...authHeaders }, copy),
    loadVisibleAgreementCount("disputes", "/api/me/disputes", { ...authHeaders }, copy),
    loadVisibleAgreementCount("disputeEvidence", "/api/me/disputes/evidence", { ...authHeaders }, copy),
    loadVisibleAgreementCount("disputeResolutions", "/api/me/disputes/resolutions", { ...authHeaders }, copy)
  ]);

  return {
    summary: summaryResult.summary,
    taskCounts: {
      freelancerWork,
      freelancerPayouts,
      clientFunding,
      clientApprovals,
      arbiterDisputes,
      arbiterEvidence,
      arbiterResolutions
    }
  };
}

async function loadVisibleAgreementCount(routeId: RouteId, apiPath: string, authHeaders: HeadersInit, copy: Copy) {
  const result = await getMeAgreementLinks(apiPath, authHeaders);
  const enriched = await Promise.all(result.agreementLinks.map((link) => loadRoleAgreement(link, copy)));
  return enriched.filter((item) => !item.deploymentMismatch && roleItemMatches(routeId, item)).length;
}

function roleItemMatches(routeId: RouteId, item: RoleAgreementItem) {
  if (!item.agreement || !item.milestones) return true;
  if (routeId === "meFunding") return item.agreement.status === 0;
  if (routeId === "meWork") return item.agreement.status === 1 && item.milestones.some((milestone) => milestone.status === 0);
  if (routeId === "meApprovals") return item.agreement.status === 1 && item.milestones.some((milestone) => milestone.status === 1);
  if (routeId === "mePayouts") return item.agreement.paidGrossAmount > 0n || item.agreement.refundedAmount > 0n;
  if (routeId === "disputes" || routeId === "disputeEvidence") return item.milestones.some((milestone) => milestone.status === 3);
  if (routeId === "disputeResolutions") return item.milestones.some((milestone) => milestone.status === 4);
  return true;
}

function milestoneMatchesRoute(routeId: RouteId, milestone: MilestoneView) {
  if (routeId === "meWork") return milestone.status === 0;
  if (routeId === "meApprovals") return milestone.status === 1;
  if (routeId === "disputes" || routeId === "disputeEvidence") return milestone.status === 3;
  if (routeId === "disputeResolutions") return milestone.status === 4;
  return false;
}

function agreementListStatusLabel(routeId: RouteId, milestones: MilestoneView[] | undefined, copy: Copy) {
  if (!milestones) return "";
  if (routeId === "meWork" && milestones.some((milestone) => milestone.status === 0 && Boolean(milestone.reasonURI))) {
    return copy.revisionRequested;
  }
  if (routeId === "meWork" && milestones.some((milestone) => milestone.status === 0)) return copy.awaitingSubmission;
  if (routeId === "meApprovals" && milestones.some((milestone) => milestone.status === 1)) return copy.awaitingApproval;
  if ((routeId === "disputes" || routeId === "disputeEvidence") && milestones.some((milestone) => milestone.status === 3)) {
    return copy.disputeOpen;
  }
  return "";
}

function roleConfig(routeId: RouteId, t: (key: TranslationKey) => string, copy: Copy) {
  if (routeId === "mePosts") {
    return { title: t("me.posts.title"), body: t("me.posts.body"), apiPath: "/api/me/posts", rule: copy.postsRule };
  }
  if (routeId === "meWork") {
    return { title: t("me.work.title"), body: t("me.work.body"), apiPath: "/api/me/work", rule: copy.workRule };
  }
  if (routeId === "meFunding") {
    return { title: t("me.funding.title"), body: t("me.funding.body"), apiPath: "/api/me/funding", rule: copy.fundingRule };
  }
  if (routeId === "meApprovals") {
    return { title: t("me.approvals.title"), body: t("me.approvals.body"), apiPath: "/api/me/approvals", rule: copy.approvalsRule };
  }
  if (routeId === "mePayouts") {
    return { title: t("me.payouts.title"), body: t("me.payouts.body"), apiPath: "/api/me/payouts", rule: copy.payoutsRule };
  }
  if (routeId === "disputeEvidence") {
    return { title: t("disputes.evidence.title"), body: t("disputes.evidence.body"), apiPath: "/api/me/disputes/evidence", rule: copy.disputesRule };
  }
  if (routeId === "disputeResolutions") {
    return { title: t("disputes.resolutions.title"), body: t("disputes.resolutions.body"), apiPath: "/api/me/disputes/resolutions", rule: copy.disputesRule };
  }
  return { title: t("disputes.title"), body: t("disputes.body"), apiPath: "/api/me/disputes", rule: copy.disputesRule };
}

function copyFor(language: Language) {
  return language === "ko"
    ? {
        loadMyData: "다시 불러오기",
        authenticateAndLoad: "내 지갑 인증",
        loadingData: "내 데이터를 불러오는 중입니다.",
        authRequired: "내 데이터를 보려면 지갑 서명을 한 번 승인해야 합니다.",
        connectFirst: "먼저 지갑을 연결하세요.",
        requestFailed: "요청을 처리하지 못했습니다.",
        go: "이동",
        walletScoped: "연결된 지갑 주소 기준으로 표시됩니다.",
        freelancerWorkspace: "문의와 작업",
        clientWorkspace: "게시 계약",
        arbiterWorkspace: "분쟁 업무",
        freelancerBody: "문의한 계약, 진행 중인 작업, 지급 내역을 바로 확인합니다.",
        clientBody: "내가 올린 게시글, 예치가 필요한 계약, 승인 대기를 관리합니다.",
        arbiterBody: "내가 중재자로 지정된 분쟁과 증거 자료만 확인합니다.",
        visibleItems: "내 지갑 기준 항목",
        loadToView: "지갑을 연결하면 내 데이터가 자동으로 표시됩니다.",
        reviewThreads: "문의 확인",
        trackWork: "작업 제출",
        viewReceipts: "지급 내역",
        managePosts: "게시글 관리",
        fundEscrow: "예치하기",
        approveMilestone: "승인하기",
        resolveDisputes: "분쟁 해결",
        reviewEvidence: "증거 검토",
        viewResolutions: "해결 내역",
        dataSource: "데이터 기준",
        walletRule: "연결된 지갑에 해당하는 항목만 표시합니다.",
        onchainRule: "계약 상태에 따라 가능한 작업만 활성화됩니다.",
        postsRule: "내가 올린 모집 중 게시글과 들어온 문의를 보여줍니다.",
        workRule: "내가 프리랜서로 참여하는 확정 계약을 보여줍니다.",
        fundingRule: "내가 클라이언트로 예치해야 하는 확정 계약을 보여줍니다.",
        approvalsRule: "내가 승인하거나 분쟁 제기할 수 있는 확정 계약을 보여줍니다.",
        payoutsRule: "내 프리랜서 작업의 지급 내역을 보여줍니다.",
        disputesRule: "내가 중재자로 배정된 분쟁만 보여줍니다.",
        myPosts: "모집 중인 게시글",
        noData: "표시할 데이터가 없습니다.",
        deadline: "마감일",
        category: "카테고리",
        inquiries: "문의",
        openDetail: "상세 보기",
        openAgreement: "확정 계약 보기",
        createAgreement: "확정 계약 생성",
        closedPost: "닫힌 게시글",
        closedPostHidden: "닫힌 게시글은 공개 상세에서 제외됩니다.",
        converted: "전환 완료",
        agreement: "확정 계약",
        agreementNumber: "계약 번호",
        post: "게시글",
        postNumber: "게시글 번호",
        thread: "대화",
        created: "생성일",
        client: "클라이언트",
        freelancer: "프리랜서",
        arbiter: "중재자",
        onchainStatus: "온체인 상태",
        totalPaid: "총 지급 인정액",
        totalRefunded: "총 환불액",
        actionMilestones: "현재 작업 대상",
        revisionRequested: "수정 요청됨",
        awaitingSubmission: "제출 대기",
        awaitingApproval: "승인 대기",
        disputeOpen: "분쟁 진행",
        onchainLoadFailed: "온체인 상태를 불러오지 못했습니다",
        agreementNotFound: "현재 배포된 Escrow에서 이 확정 계약을 찾을 수 없습니다",
        deploymentMismatch: "이전 Escrow 배포에서 생성된 계약입니다",
        createdStatus: "생성됨",
        fundedStatus: "예치됨",
        completedStatus: "완료됨",
        cancelledStatus: "취소됨"
      }
    : {
        loadMyData: "Reload",
        authenticateAndLoad: "Verify wallet",
        loadingData: "Loading your data.",
        authRequired: "Approve one wallet signature to show your data.",
        connectFirst: "Connect wallet first.",
        requestFailed: "Request failed.",
        go: "Go",
        walletScoped: "Shown by connected wallet address.",
        freelancerWorkspace: "Inquiries and work",
        clientWorkspace: "Posted contracts",
        arbiterWorkspace: "Dispute work",
        freelancerBody: "Review inquiries, active work, submissions, and payout records.",
        clientBody: "Manage posted contracts, funding needs, and approval queues.",
        arbiterBody: "Review only disputes and evidence assigned to your wallet.",
        visibleItems: "items for this wallet",
        loadToView: "Connect your wallet to show your data automatically.",
        reviewThreads: "Review threads",
        trackWork: "Submit work",
        viewReceipts: "Payouts",
        managePosts: "Manage posts",
        fundEscrow: "Fund escrow",
        approveMilestone: "Approve work",
        resolveDisputes: "Resolve disputes",
        reviewEvidence: "Review evidence",
        viewResolutions: "Resolutions",
        dataSource: "Data source",
        walletRule: "Only items for the connected wallet are shown.",
        onchainRule: "Available actions follow the current Agreement status.",
        postsRule: "Shows active recruiting posts and inquiries where you are the poster.",
        workRule: "Shows Agreements where you are the freelancer.",
        fundingRule: "Shows Agreements that need client funding from you.",
        approvalsRule: "Shows Agreements where you can approve or raise a dispute.",
        payoutsRule: "Shows payout records for your freelancer work.",
        disputesRule: "Shows disputes assigned to you as arbiter.",
        myPosts: "Active posts",
        noData: "No data to show.",
        deadline: "Deadline",
        category: "Category",
        inquiries: "Inquiries",
        openDetail: "View details",
        openAgreement: "View Agreement",
        createAgreement: "Create Agreement",
        closedPost: "Closed post",
        closedPostHidden: "Closed posts are removed from public detail pages.",
        converted: "Converted",
        agreement: "Agreement",
        agreementNumber: "Agreement ID",
        post: "Post",
        postNumber: "Post ID",
        thread: "Thread",
        created: "Created",
        client: "Client",
        freelancer: "Freelancer",
        arbiter: "Arbiter",
        onchainStatus: "On-chain status",
        totalPaid: "Total recognized payout",
        totalRefunded: "Total refunded",
        actionMilestones: "Current action targets",
        revisionRequested: "Revision requested",
        awaitingSubmission: "Awaiting submission",
        awaitingApproval: "Awaiting approval",
        disputeOpen: "Dispute open",
        onchainLoadFailed: "Could not load on-chain status",
        agreementNotFound: "This Agreement was not found on the currently deployed Escrow contract",
        deploymentMismatch: "This Agreement belongs to an older Escrow deployment",
        createdStatus: "Created",
        fundedStatus: "Funded",
        completedStatus: "Completed",
        cancelledStatus: "Cancelled"
      };
}

function handleNav(event: React.MouseEvent<HTMLAnchorElement>, to: string, navigate: (to: string) => void) {
  event.preventDefault();
  navigate(to);
}
