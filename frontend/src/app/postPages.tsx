import { useEffect, useState, type Dispatch, type SetStateAction } from "react";
import { categoryGroups, type CategoryGroup } from "../shared/categories";
import type { ContractPost, Language } from "../shared/types";
import { completeUpload, createPost, getPost, getPosts, presignUpload, startThread, updatePostStatus, type CreatePostInput } from "./api";
import { formatAmount, formatDate, shortenAddress, tokenAmountToUnits } from "./format";
import type { TranslationKey } from "./i18n";
import { createSessionApiHeaders, type WalletState } from "./wallet";

type PageProps = {
  language: Language;
  navigate: (to: string) => void;
  t: (key: TranslationKey) => string;
};

type Copy = ReturnType<typeof copyFor>;

export function ContractsPage({ language, wallet, navigate, t }: PageProps & { wallet: WalletState }) {
  const copy = copyFor(language);
  const [posts, setPosts] = useState<ContractPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [q, setQ] = useState("");
  const [categoryGroup, setCategoryGroup] = useState("");
  const [category, setCategory] = useState("");

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    getPosts({ q, categoryGroup, category, status: "open" })
      .then(({ posts }) => {
        if (active) setPosts(posts);
      })
      .catch((cause: unknown) => {
        if (active) setError(copy.listUnavailable);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [category, categoryGroup, copy.error, q]);

  const categories = categoryGroup && categoryGroups[categoryGroup as CategoryGroup] ? categoryGroups[categoryGroup as CategoryGroup] : [];

  return (
    <>
      <form className="toolbar" aria-label={t("contracts.filters")}>
        <label className="control">
          <input value={q} onChange={(event) => setQ(event.target.value)} placeholder={copy.searchPlaceholder} aria-label={copy.search} />
        </label>
        <label className="control">
          <select
            value={categoryGroup}
            onChange={(event) => {
              setCategoryGroup(event.target.value);
              setCategory("");
            }}
            aria-label={copy.categoryGroup}
          >
            <option value="">{copy.all}</option>
            {(Object.keys(categoryGroups) as CategoryGroup[]).map((group) => (
              <option key={group} value={group}>
                {categoryGroupLabel(group, language)}
              </option>
            ))}
          </select>
        </label>
        <label className="control">
          <select value={category} onChange={(event) => setCategory(event.target.value)} disabled={!categoryGroup} aria-label={copy.category}>
            <option value="">{copy.all}</option>
            {categories.map((item) => (
              <option key={item} value={item}>
                {categoryLabel(item, language)}
              </option>
            ))}
          </select>
        </label>
        <label className="control">
          <select aria-label={copy.sort}>
            <option>{copy.newest}</option>
            <option>{copy.highestBudget}</option>
          </select>
        </label>
      </form>

      <section className="grid-main">
        <div className="contract-list" aria-label="Contract post list">
          {loading ? <StatusPanel title={copy.loading} body={copy.loadingPosts} /> : null}
          {error ? <StatusPanel title={copy.listUnavailableTitle} body={error} /> : null}
          {!loading && !error && posts.length === 0 ? (
            <StatusPanel title={copy.emptyPosts} body={t("contracts.empty")} />
          ) : null}
          {posts.map((post) => (
            <PostCard key={post.id} post={post} language={language} wallet={wallet} navigate={navigate} copy={copy} />
          ))}
        </div>
        <aside>
          <section className="panel">
            <h2>{copy.marketPulse}</h2>
            <ul className="metric-list">
              <li><span>{copy.openPosts}</span><strong>{posts.length}</strong></li>
              <li><span>{copy.averageBudget}</span><strong>{averageBudget(posts)}</strong></li>
            </ul>
          </section>
          <section className="panel">
            <h2>{copy.scopeBoundaries}</h2>
            <p>{copy.scopeBoundaryBody}</p>
          </section>
        </aside>
      </section>
    </>
  );
}

export function ContractDetailPage({ postId, language, navigate, t, wallet }: PageProps & { postId: string; wallet: WalletState }) {
  const copy = copyFor(language);
  const [post, setPost] = useState<ContractPost>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionState, setActionState] = useState("");

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    getPost(postId)
      .then(({ post }) => {
        if (active) setPost(post);
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : copy.error);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [copy.error, postId]);

  if (loading) return <StatusPanel title={copy.loading} body={copy.loadingPost} />;
  if (error) return <StatusPanel title={copy.error} body={error} tone="danger" />;
  if (!post) return <StatusPanel title={copy.notFound} body={copy.notFoundBody} tone="danger" />;
  const isPoster = Boolean(wallet.address && post.posterAddress.toLowerCase() === wallet.address.toLowerCase());
  const acceptsInquiry = isActivePost(post);
  const hasAgreement = Boolean(post.convertedAgreementId);
  const canManagePost = Boolean(wallet.address && isPoster && !hasAgreement);

  async function messagePoster() {
    setActionState("");
    if (!wallet.address || !post) {
      setActionState(copy.walletRequired);
      return;
    }
    if (!acceptsInquiry) {
      setActionState(copy.messageClosed);
      return;
    }
    if (isPoster) {
      setActionState(copy.messageSelfPost);
      return;
    }
    try {
      const authHeaders = await createSessionApiHeaders(wallet.address);
      const { thread } = await startThread(post.id, authHeaders);
      navigate(`/messages/${thread.id}`);
    } catch (cause) {
      setActionState(cause instanceof Error ? cause.message : copy.error);
    }
  }

  async function closePost() {
    setActionState("");
    if (!wallet.address || !post) {
      setActionState(copy.walletRequired);
      return;
    }
    if (!isPoster) {
      setActionState(copy.agreementPosterOnly);
      return;
    }
    if (hasAgreement) {
      setActionState(copy.closeConverted);
      return;
    }
    try {
      const authHeaders = await createSessionApiHeaders(wallet.address);
      await updatePostStatus(post.id, "closed", authHeaders);
      setPost({ ...post, status: "closed" });
      setActionState(copy.closedPost);
    } catch (cause) {
      setActionState(cause instanceof Error ? cause.message : copy.error);
    }
  }

  return (
    <div className="grid-detail">
      <section className="panel">
        <div className="detail-header">
          <div>
            <span className="status-pill pill-open">{post.status}</span>
            <h1 data-user-content="true">{post.title}</h1>
            <div className="card-meta">
              <span>{copy.poster} {shortenAddress(post.posterAddress)}</span>
              <span>{categoryGroupLabel(post.categoryGroup as CategoryGroup, language)} / {categoryLabel(post.category, language)}</span>
            </div>
          </div>
          <strong className="amount">{formatAmount(post.budgetAmount)} {post.budgetToken}</strong>
        </div>
        <section className="content-block">
          <h2>{copy.scope}</h2>
          <p data-user-content="true">{post.summary}</p>
        </section>
        <section className="content-block">
          <h2>{copy.milestones}</h2>
          <p>{copy.milestoneGuide}</p>
          <div className="table-panel embedded">
            <table className="table">
              <thead>
                <tr><th>{copy.milestone}</th><th>{copy.deliverable}</th><th>{copy.payout}</th></tr>
              </thead>
              <tbody>
                {(post.milestones || []).map((milestone) => (
                  <tr key={milestone.id}>
                    <td data-user-content="true"><strong>{milestone.title}</strong><br /><span className="muted">{formatDate(milestone.dueDate, language)}</span></td>
                    <td data-user-content="true">{milestone.deliverable}<br /><span className="muted">{milestone.acceptanceCriteria}</span></td>
                    <td className="amount">{formatAmount(milestone.payoutAmount)} {post.budgetToken}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        <section className="content-block">
          <h2>{copy.requirements}</h2>
          <p className="notice">{post.requirementsURI || copy.notProvided}</p>
        </section>
      </section>

      <aside>
        <section className="panel">
          <div className="identity-row">
            <div className="avatar">WB</div>
            <div>
              <h2>{copy.poster}</h2>
              <p className="mono">{shortenAddress(post.posterAddress)}</p>
            </div>
          </div>
          <ul className="metric-list">
            <li><span>{copy.deadline}</span><strong>{formatDate(post.deadline, language)}</strong></li>
            <li><span>{copy.category}</span><strong>{categoryLabel(post.category, language)}</strong></li>
            <li><span>{copy.arbiter}</span><strong>{post.preferredArbiterAddress ? shortenAddress(post.preferredArbiterAddress) : copy.notProvided}</strong></li>
          </ul>
          <div className="action-row" style={{ marginTop: 16 }}>
            <button className="button primary" type="button" onClick={messagePoster} disabled={!wallet.address || !acceptsInquiry || isPoster}>
              {copy.messagePoster}
            </button>
          </div>
          {!acceptsInquiry ? <p className="notice">{copy.messageClosed}</p> : null}
          {actionState ? <p className="notice">{actionState}</p> : null}
        </section>
        <section className="panel">
          <h2>{t("contractDetail.agreement")}</h2>
          <p>{agreementActionText(post, Boolean(wallet.address), isPoster, copy)}</p>
          <button
            className="button"
            type="button"
            onClick={() => navigate(hasAgreement ? `/agreements/${post.convertedAgreementId}` : `/agreements/new?postId=${post.id}`)}
            disabled={!hasAgreement && (!isPoster || !acceptsInquiry)}
          >
            {hasAgreement ? copy.viewAgreement : copy.createAgreement}
          </button>
        </section>
        {canManagePost ? (
          <section className="panel danger-panel">
            <h2>{copy.managePost}</h2>
            <p>{copy.closePostBody}</p>
            <button className="button" type="button" onClick={closePost} disabled={!acceptsInquiry}>
              {copy.closePost}
            </button>
          </section>
        ) : null}
      </aside>
    </div>
  );
}

export function PostContractPage({ language, navigate, t, wallet }: PageProps & { wallet: WalletState }) {
  const copy = copyFor(language);
  const [form, setForm] = useState<CreatePostInput>(() => emptyPost(language));
  const [submitState, setSubmitState] = useState("");
  const [uploadState, setUploadState] = useState("");

  useEffect(() => {
    setForm((current) => ({ ...current, language }));
  }, [language]);

  const selectedCategories = form.categoryGroup && categoryGroups[form.categoryGroup as CategoryGroup]
    ? categoryGroups[form.categoryGroup as CategoryGroup]
    : [];
  const budgetUnits = tokenAmountToUnits(form.budgetAmount);
  const milestoneUnits = form.milestones.map((milestone) => tokenAmountToUnits(milestone.payoutAmount));
  const milestoneTotal = milestoneUnits.reduce<bigint | undefined>((sum, value) => {
    if (sum === undefined || value === undefined) return undefined;
    return sum + value;
  }, 0n);
  const totalsMatch = budgetUnits !== undefined && milestoneTotal !== undefined && budgetUnits === milestoneTotal;
  const milestonesWithinDeadline = datesWithinDeadline(form.deadline, form.milestones.map((milestone) => milestone.dueDate));
  async function submit(status: "draft" | "open") {
    setSubmitState("");
    if (!totalsMatch) {
      setSubmitState(copy.fixValidation);
      return;
    }
    if (!milestonesWithinDeadline) {
      setSubmitState(copy.deadlineMismatch);
      return;
    }
    if (!wallet.address) {
      setSubmitState(copy.walletRequired);
      return;
    }
    try {
      const input = { ...form, status };
      const authHeaders = await createSessionApiHeaders(wallet.address);
      const { post } = await createPost(input, authHeaders);
      setSubmitState(copy.saved);
      navigate(`/contracts/${post.id}`);
    } catch (cause) {
      setSubmitState(cause instanceof Error ? cause.message : copy.error);
    }
  }

  async function uploadRequirementsFile(file: File | undefined) {
    setUploadState("");
    if (!file) return;
    if (!wallet.address) {
      setUploadState(copy.walletRequired);
      return;
    }
    try {
      setUploadState(copy.uploading);
      const contentType = file.type || "application/octet-stream";
      const uploadInput = {
        purpose: "requirements" as const,
        relatedType: "post" as const,
        relatedId: "new",
        contentType,
        size: file.size,
        sha256: await browserSha256Hex(await file.arrayBuffer())
      };
      const presignHeaders = await createSessionApiHeaders(wallet.address);
      const presigned = await presignUpload(uploadInput, presignHeaders);
      const uploadResponse = await fetch(presigned.uploadUrl, {
        method: presigned.method,
        headers: presigned.headers,
        body: file
      });
      if (!uploadResponse.ok) throw new Error(copy.uploadFailed);

      const completeHeaders = await createSessionApiHeaders(wallet.address);
      const completed = await completeUpload(presigned.fileId, completeHeaders);
      updateField(setForm, "requirementsURI", completed.fileURI);
      setUploadState(copy.uploaded);
    } catch (cause) {
      setUploadState(cause instanceof Error ? cause.message : copy.uploadFailed);
    }
  }

  return (
    <div className="form-grid">
      <form className="form-panel" onSubmit={(event) => event.preventDefault()}>
        <div className="field-grid">
        <h2>{t("post.title")}</h2>
        <label className="field">
          <FieldLabel label={copy.title} required copy={copy} />
          <input required value={form.title} onChange={(event) => updateField(setForm, "title", event.target.value)} />
        </label>
        <label className="field">
          <FieldLabel label={copy.categoryGroup} required copy={copy} />
          <select
            required
            value={form.categoryGroup}
            onChange={(event) => {
              updateField(setForm, "categoryGroup", event.target.value);
              updateField(setForm, "category", "");
            }}
          >
            <option value="">{copy.choose}</option>
            {(Object.keys(categoryGroups) as CategoryGroup[]).map((group) => (
              <option key={group} value={group}>{categoryGroupLabel(group, language)}</option>
            ))}
          </select>
        </label>
        <label className="field">
          <FieldLabel label={copy.category} required copy={copy} />
          <select required value={form.category} onChange={(event) => updateField(setForm, "category", event.target.value)}>
            <option value="">{copy.choose}</option>
            {selectedCategories.map((item) => (
              <option key={item} value={item}>{categoryLabel(item, language)}</option>
            ))}
          </select>
        </label>
        <label className="field">
          <FieldLabel label={copy.budget} required copy={copy} />
          <input required value={form.budgetAmount} onChange={(event) => updateField(setForm, "budgetAmount", event.target.value)} placeholder="0.00" inputMode="decimal" />
        </label>
        <label className="field">
          <FieldLabel label={copy.deadline} required copy={copy} />
          <input required type="date" value={form.deadline} onChange={(event) => updateField(setForm, "deadline", event.target.value)} />
        </label>
        <label className="field full">
          <FieldLabel label={copy.summary} required copy={copy} />
          <textarea required value={form.summary} onChange={(event) => updateField(setForm, "summary", event.target.value)} rows={4} />
        </label>
        <label className="field">
          <FieldLabel label={copy.requirements} copy={copy} />
          <input value={form.requirementsURI} onChange={(event) => updateField(setForm, "requirementsURI", event.target.value)} placeholder="https://..." />
          <input type="file" onChange={(event) => uploadRequirementsFile(event.target.files?.[0])} />
          <p className="field-guide">{copy.uploadHint}</p>
          {uploadState ? <p className="notice">{uploadState}</p> : null}
        </label>
        <label className="field">
          <FieldLabel label={copy.arbiter} copy={copy} />
          <input value={form.preferredArbiterAddress} onChange={(event) => updateField(setForm, "preferredArbiterAddress", event.target.value)} placeholder="0x..." />
        </label>

        <section className="milestone-editor full">
          <div className="milestone-head">
            <div>
              <span className="status-pill pill-open">{copy.payout}</span>
              <h2>{copy.milestones}</h2>
              <p>{copy.milestoneGuide}</p>
            </div>
            <button className="button small" type="button" onClick={() => addMilestone(setForm)}>
              {copy.addMilestone}
            </button>
          </div>
          <div className="milestone-rows">
          {form.milestones.map((milestone, index) => (
            <article className="milestone-row" key={index}>
              <label className="field">
                <FieldLabel label={`${copy.milestone} ${index + 1}`} required copy={copy} />
                <input required value={milestone.title} onChange={(event) => updateMilestone(setForm, index, "title", event.target.value)} />
              </label>
              <label className="field">
                <FieldLabel label={copy.deliverable} required copy={copy} />
                <input required value={milestone.deliverable} onChange={(event) => updateMilestone(setForm, index, "deliverable", event.target.value)} />
              </label>
              <label className="field full">
                <FieldLabel label={copy.acceptanceCriteria} required copy={copy} />
                <textarea required value={milestone.acceptanceCriteria} onChange={(event) => updateMilestone(setForm, index, "acceptanceCriteria", event.target.value)} rows={3} />
              </label>
              <label className="field">
                <FieldLabel label={copy.payout} required copy={copy} />
                <input required value={milestone.payoutAmount} onChange={(event) => updateMilestone(setForm, index, "payoutAmount", event.target.value)} inputMode="decimal" />
              </label>
              <label className="field">
                <FieldLabel label={copy.dueDate} required copy={copy} />
                <input required type="date" value={milestone.dueDate} onChange={(event) => updateMilestone(setForm, index, "dueDate", event.target.value)} />
              </label>
              {form.milestones.length > 1 ? (
                <button className="button ghost" type="button" onClick={() => removeMilestone(setForm, index)}>
                  {copy.remove}
                </button>
              ) : null}
            </article>
          ))}
          </div>
          <div className="milestone-total-row">
            <span>{copy.milestoneTotal}</span>
            <strong>{milestoneTotal !== undefined ? formatAmount(milestoneTotal.toString()) : "-"} MockUSDC</strong>
            <span className={`status-pill ${totalsMatch ? "pill-paid" : "pill-disputed"}`}>{totalsMatch ? copy.matchesBudget : copy.mismatch}</span>
          </div>
        </section>

        <div className="action-row full">
          <button className="button" type="button" disabled={!totalsMatch || !milestonesWithinDeadline} onClick={() => submit("draft")}>{copy.saveDraft}</button>
          <button className="button primary" type="button" disabled={!totalsMatch || !milestonesWithinDeadline} onClick={() => submit("open")}>{copy.publish}</button>
        </div>
        {!totalsMatch ? <p className="form-error full">{copy.totalMismatch}</p> : null}
        {!milestonesWithinDeadline ? <p className="form-error full">{copy.deadlineMismatch}</p> : null}
        {submitState ? <p className="notice full">{submitState}</p> : null}
        </div>
      </form>

      <aside>
      <section className="panel">
        <h2>{copy.preview}</h2>
        <dl className="detail-list">
          <div><dt>{copy.budget}</dt><dd>{budgetUnits ? formatAmount(budgetUnits.toString()) : "-" } MockUSDC</dd></div>
          <div><dt>{copy.milestoneTotal}</dt><dd>{milestoneTotal !== undefined ? formatAmount(milestoneTotal.toString()) : "-"} MockUSDC</dd></div>
          <div><dt>{copy.feePreview}</dt><dd>{budgetUnits ? formatAmount((budgetUnits * 250n / 10_000n).toString()) : "-"} MockUSDC</dd></div>
        </dl>
        <p>{t("post.validation")}</p>
      </section>
      </aside>
    </div>
  );
}

function PostCard({
  post,
  language,
  wallet,
  navigate,
  copy
}: {
  post: ContractPost;
  language: Language;
  wallet: WalletState;
  navigate: (to: string) => void;
  copy: Copy;
}) {
  const [actionState, setActionState] = useState("");

  async function messagePoster() {
    setActionState("");
    if (!wallet.address) {
      setActionState(copy.messageWalletRequired);
      return;
    }
    if (wallet.address.toLowerCase() === post.posterAddress.toLowerCase()) {
      setActionState(copy.messageSelfPost);
      return;
    }
    try {
      setActionState(copy.openingMessage);
      const authHeaders = await createSessionApiHeaders(wallet.address);
      const { thread } = await startThread(post.id, authHeaders);
      navigate(`/messages/${thread.id}`);
    } catch (cause) {
      setActionState(cause instanceof Error ? cause.message : copy.error);
    }
  }

  return (
    <article className="contract-card">
      <div>
      <header>
        <div>
          <span className="status-pill pill-open">{post.status}</span>
          <h2 data-user-content="true">{post.title}</h2>
        </div>
        <span className="budget-block"><span>{copy.budget}</span><strong>{formatAmount(post.budgetAmount)}</strong><em>{post.budgetToken}</em></span>
      </header>
      <p data-user-content="true">{post.summary}</p>
      <div className="card-meta">
        <span>{shortenAddress(post.posterAddress)}</span>
        <span>{categoryLabel(post.category, language)}</span>
        <span>{formatDate(post.deadline, language)}</span>
        <span>{copy.feePreview} 2.5%</span>
      </div>
      </div>
      <div className="action-row">
        <button className="button" type="button" onClick={() => navigate(`/contracts/${post.id}`)}>
          {copy.viewDetails}
        </button>
        <button className="button primary" type="button" onClick={messagePoster}>
          {copy.messagePoster}
        </button>
      </div>
      {actionState ? <p className="notice">{actionState}</p> : null}
    </article>
  );
}

function StatusPanel({ title, body, tone }: { title: string; body: string; tone?: "danger" }) {
  return (
    <section className={`panel empty-state ${tone === "danger" ? "danger-panel" : ""}`}>
      <h2>{title}</h2>
      <p>{body}</p>
    </section>
  );
}

function FieldLabel({ label, required, copy }: { label: string; required?: boolean; copy: Copy }) {
  return (
    <span className="field-label">
      <span>{label}</span>
      <span className={`field-badge ${required ? "required" : "optional"}`}>{required ? copy.required : copy.optional}</span>
    </span>
  );
}

function averageBudget(posts: ContractPost[]) {
  if (posts.length === 0) return "-";
  const total = posts.reduce((sum, post) => sum + BigInt(post.budgetAmount), 0n);
  return formatAmount((total / BigInt(posts.length)).toString());
}

function isActivePost(post: ContractPost) {
  return post.status === "open" || post.status === "in_discussion";
}

function agreementActionText(post: ContractPost, hasWallet: boolean, isPoster: boolean, copy: Copy) {
  if (post.convertedAgreementId) return copy.agreementConverted;
  if (!isActivePost(post)) return copy.agreementClosed;
  if (!hasWallet) return copy.agreementConnectWallet;
  if (!isPoster) return copy.agreementPosterOnly;
  return copy.agreementNextStep;
}

const koCategoryGroups: Record<CategoryGroup, string> = {
  "Development & IT": "개발 / IT",
  "Design & creative": "디자인 / 크리에이티브",
  "Writing & translation": "글쓰기 / 번역",
  "Marketing & sales": "마케팅 / 영업",
  "Data & AI": "데이터 / AI",
  "Business & operations": "비즈니스 / 운영"
};

const koCategories: Record<string, string> = {
  "Web development": "웹 개발",
  "Mobile app development": "모바일 앱 개발",
  "Backend / API development": "백엔드 개발",
  "Backend development": "백엔드 개발",
  "Software maintenance": "소프트웨어 유지보수",
  "QA / testing": "품질 검수 / 테스트",
  "DevOps / cloud": "클라우드 / 배포",
  "Blockchain / smart contract": "블록체인 / 스마트 컨트랙트",
  "UI/UX design": "UI/UX 디자인",
  "Graphic design": "그래픽 디자인",
  "Brand identity": "브랜드 아이덴티티",
  "Illustration": "일러스트",
  "Video / motion graphics": "영상 / 모션 그래픽",
  "3D / CAD": "3D / CAD",
  "Copywriting": "카피라이팅",
  "Technical writing": "기술 문서 작성",
  "Translation / localization": "번역 / 현지화",
  "Editing / proofreading": "편집 / 교정",
  "Content strategy": "콘텐츠 전략",
  "SEO": "검색 최적화",
  "Social media marketing": "소셜 미디어 마케팅",
  "Performance ads": "광고 운영",
  "Email marketing / CRM": "이메일 마케팅 / CRM",
  "Sales lead generation": "영업 리드 확보",
  "Data analysis": "데이터 분석",
  "Data engineering": "데이터 엔지니어링",
  "AI automation": "AI 자동화",
  "Machine learning": "머신러닝",
  "Prompt engineering": "프롬프트 설계",
  "Virtual assistance": "가상 비서",
  "Project management": "프로젝트 관리",
  "Business consulting": "비즈니스 컨설팅",
  "Finance / accounting": "재무 / 회계",
  "Legal / contract support": "법무 / 계약 지원"
};

function categoryGroupLabel(group: CategoryGroup, language: Language) {
  return language === "ko" ? koCategoryGroups[group] || group : group;
}

function categoryLabel(category: string, language: Language) {
  if (language === "en" && category === "Backend / API development") return "Backend development";
  return language === "ko" ? koCategories[category] || category : category;
}

function updateField<K extends keyof CreatePostInput>(
  setForm: Dispatch<SetStateAction<CreatePostInput>>,
  key: K,
  value: CreatePostInput[K]
) {
  setForm((current) => ({ ...current, [key]: value }));
}

function updateMilestone(
  setForm: Dispatch<SetStateAction<CreatePostInput>>,
  index: number,
  key: keyof CreatePostInput["milestones"][number],
  value: string
) {
  setForm((current) => ({
    ...current,
    milestones: current.milestones.map((milestone, currentIndex) =>
      currentIndex === index ? { ...milestone, [key]: value } : milestone
    )
  }));
}

function addMilestone(setForm: Dispatch<SetStateAction<CreatePostInput>>) {
  setForm((current) => ({
    ...current,
    milestones: [...current.milestones, emptyMilestone()]
  }));
}

function removeMilestone(setForm: Dispatch<SetStateAction<CreatePostInput>>, index: number) {
  setForm((current) => ({
    ...current,
    milestones: current.milestones.filter((_, currentIndex) => currentIndex !== index)
  }));
}

async function browserSha256Hex(buffer: ArrayBuffer) {
  const hash = await crypto.subtle.digest("SHA-256", buffer);
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function datesWithinDeadline(deadline: string, dueDates: string[]) {
  const deadlineTime = Date.parse(deadline);
  if (!Number.isFinite(deadlineTime)) return false;
  return dueDates.every((dueDate) => {
    const dueTime = Date.parse(dueDate);
    return Number.isFinite(dueTime) && dueTime <= deadlineTime;
  });
}

function emptyPost(language: Language): CreatePostInput {
  return {
    title: "",
    categoryGroup: "",
    category: "",
    budgetAmount: "",
    deadline: "",
    requirementsURI: "",
    summary: "",
    preferredArbiterAddress: "",
    language,
    status: "open",
    milestones: [emptyMilestone()]
  };
}

function emptyMilestone() {
  return {
    title: "",
    deliverable: "",
    acceptanceCriteria: "",
    payoutAmount: "",
    dueDate: ""
  };
}

function copyFor(language: Language) {
  return language === "ko"
    ? {
        search: "검색",
        searchPlaceholder: "계약 제목 또는 요약 검색",
        categoryGroup: "카테고리 그룹",
        category: "세부 카테고리",
        all: "전체",
        choose: "선택",
        loading: "불러오는 중",
        loadingPosts: "계약 게시글을 불러오고 있습니다.",
        loadingPost: "계약 상세를 불러오고 있습니다.",
        error: "오류",
        listUnavailableTitle: "계약 목록을 불러오지 못했습니다.",
        listUnavailable: "계약 목록을 불러오지 못했습니다. 잠시 후 다시 시도하세요.",
        emptyPosts: "표시할 계약이 없습니다.",
        notFound: "계약을 찾을 수 없습니다.",
        notFoundBody: "요청한 계약 게시글이 없거나 비공개 상태입니다.",
        poster: "게시자",
        deadline: "마감일",
        requirements: "요구사항 URI",
        arbiter: "희망 중재자",
        milestones: "마일스톤",
        viewDetails: "상세 보기",
        messageDisabled: "메시지는 다음 단계에서 연결",
        messagePoster: "게시자에게 메시지",
        messageWalletRequired: "문의하려면 먼저 지갑을 연결하세요.",
        messageSelfPost: "내가 올린 게시글에는 문의를 만들 수 없습니다.",
        openingMessage: "1:1 문의를 여는 중입니다.",
        messageNextStep: "사전 1:1 문의는 지갑 서명 후 전용 메시지 화면에서 진행합니다.",
        messageClosed: "이미 확정 계약으로 전환되어 새 문의를 받을 수 없습니다.",
        agreementNextStep: "확정 계약 생성은 원 게시자 권한 검증 뒤 사용할 수 있습니다.",
        agreementConnectWallet: "원 게시자 지갑으로 연결해야 확정 계약을 생성할 수 있습니다.",
        agreementPosterOnly: "확정 계약 생성은 이 게시글을 올린 지갑만 사용할 수 있습니다.",
        agreementConverted: "이미 확정 계약으로 전환된 게시글입니다.",
        agreementClosed: "모집이 종료된 게시글입니다.",
        createAgreement: "확정 계약 생성",
        viewAgreement: "확정 계약 보기",
        managePost: "게시글 관리",
        closePost: "게시글 삭제",
        closePostBody: "모집 글은 블록체인이 아니라 서비스 DB에 저장됩니다. 삭제하면 탐색에서 내려가고 새 문의를 받을 수 없습니다.",
        closedPost: "게시글이 탐색에서 내려갔습니다.",
        closeConverted: "이미 확정 계약으로 전환된 게시글은 온체인 계약 기록 때문에 삭제할 수 없습니다.",
        title: "제목",
        budget: "예산",
        summary: "작업 범위 요약",
        addMilestone: "마일스톤 추가",
        remove: "삭제",
        milestone: "마일스톤",
        deliverable: "산출물",
        acceptanceCriteria: "승인 기준",
        payout: "지급액",
        dueDate: "완료일",
        saveDraft: "임시 저장",
        publish: "게시",
        fixValidation: "입력값과 마일스톤 합계를 먼저 확인하세요.",
        walletRequired: "게시하려면 먼저 지갑을 연결하세요.",
        saved: "게시글이 저장되었습니다.",
        totalMismatch: "마일스톤 지급액 합계가 예산과 정확히 일치해야 합니다.",
        deadlineMismatch: "각 마일스톤 완료일은 계약 전체 마감일 이하여야 합니다.",
        preview: "수수료 미리보기",
        milestoneTotal: "마일스톤 합계",
        feePreview: "예상 플랫폼 수수료",
        sort: "정렬",
        newest: "최신순",
        highestBudget: "예산 높은순",
        marketPulse: "시장 요약",
        openPosts: "공개 게시글",
        inDiscussion: "문의 진행",
        averageBudget: "평균 예산",
        scopeBoundaries: "범위 구분",
        scopeBoundaryBody: "계약 게시글은 프리랜서를 구하기 위한 모집 글입니다. 예치, 승인, 분쟁은 프리랜서 선택 후 생성되는 확정 계약 화면에서 진행합니다.",
        scope: "작업 범위",
        milestoneGuide: "각 체크포인트는 확정 계약 생성 전 지급 기준으로 검토됩니다.",
        matchesBudget: "예산 일치",
        mismatch: "금액 불일치",
        required: "필수",
        optional: "선택",
        notProvided: "입력되지 않음",
        uploading: "요구사항 파일을 업로드하는 중입니다.",
        uploaded: "요구사항 파일이 업로드되어 URI에 반영되었습니다.",
        uploadFailed: "요구사항 파일 업로드에 실패했습니다.",
        uploadHint: "PDF, 이미지, 텍스트, ZIP 파일을 10MB 이하로 업로드할 수 있습니다."
      }
    : {
        search: "Search",
        searchPlaceholder: "Search title or summary",
        categoryGroup: "Category group",
        category: "Category",
        all: "All",
        choose: "Choose",
        loading: "Loading",
        loadingPosts: "Loading contract posts.",
        loadingPost: "Loading contract detail.",
        error: "Error",
        listUnavailableTitle: "Could not load contract posts.",
        listUnavailable: "Could not load contract posts. Please try again shortly.",
        emptyPosts: "No contracts to show.",
        notFound: "Contract not found.",
        notFoundBody: "The requested contract post does not exist or is not public.",
        poster: "Poster",
        deadline: "Deadline",
        requirements: "Requirements URI",
        arbiter: "Preferred arbiter",
        milestones: "Milestones",
        viewDetails: "View details",
        messageDisabled: "Messages connect in next step",
        messagePoster: "Message poster",
        messageWalletRequired: "Connect your wallet before sending an inquiry.",
        messageSelfPost: "You cannot start an inquiry on your own post.",
        openingMessage: "Opening the 1:1 inquiry.",
        messageNextStep: "Pre-contract 1:1 inquiry opens in a dedicated message screen after wallet signature.",
        messageClosed: "This post has already moved to an Agreement and no longer accepts new inquiries.",
        agreementNextStep: "Agreement creation is available after the original poster is verified.",
        agreementConnectWallet: "Connect with the original poster wallet to create an Agreement.",
        agreementPosterOnly: "Only the wallet that posted this contract can create the Agreement.",
        agreementConverted: "This post has already moved to an Agreement.",
        agreementClosed: "This post is no longer accepting applications.",
        createAgreement: "Create Agreement",
        viewAgreement: "View Agreement",
        managePost: "Post management",
        closePost: "Delete post",
        closePostBody: "Posts are stored in the service database, not on-chain. Deleting removes it from browse and blocks new inquiries.",
        closedPost: "The post was removed from browse.",
        closeConverted: "A post already converted to an on-chain Agreement cannot be deleted.",
        title: "Title",
        budget: "Budget",
        summary: "Scope summary",
        addMilestone: "Add milestone",
        remove: "Remove",
        milestone: "Milestone",
        deliverable: "Deliverable",
        acceptanceCriteria: "Acceptance criteria",
        payout: "Payout",
        dueDate: "Due date",
        saveDraft: "Save draft",
        publish: "Publish",
        fixValidation: "Check required fields and milestone totals first.",
        walletRequired: "Connect your wallet before saving the post.",
        saved: "The contract post was saved.",
        totalMismatch: "Milestone payout total must exactly match the budget.",
        deadlineMismatch: "Each milestone due date must be on or before the contract deadline.",
        preview: "Fee preview",
        milestoneTotal: "Milestone total",
        feePreview: "Estimated platform fee",
        sort: "Sort",
        newest: "Newest first",
        highestBudget: "Highest budget",
        marketPulse: "Market pulse",
        openPosts: "Open posts",
        inDiscussion: "In discussion",
        averageBudget: "Average budget",
        scopeBoundaries: "Scope boundaries",
        scopeBoundaryBody: "Contract posts are off-chain marketplace entries. Funding, approval, and dispute actions only belong to the Agreement page after a freelancer is selected.",
        scope: "Scope",
        milestoneGuide: "Each checkpoint is reviewed as the payout reference before Agreement creation.",
        matchesBudget: "Matches budget",
        mismatch: "Mismatch",
        required: "Required",
        optional: "Optional",
        notProvided: "Not provided",
        uploading: "Uploading requirements file.",
        uploaded: "Requirements file uploaded and the URI was applied.",
        uploadFailed: "Requirements file upload failed.",
        uploadHint: "Upload PDF, image, text, or ZIP files up to 10MB."
      };
}
