import { useEffect, useState, type Dispatch, type SetStateAction } from "react";
import { getAddress } from "viem";
import type { ChatThread, ContractPost, Language } from "../shared/types";
import { createAgreementLink, getPost, getThreads } from "./api";
import { chain, contractConfig } from "./contracts";
import { formatAmount, formatDate, shortenAddress, tokenAmountToUnits } from "./format";
import type { TranslationKey } from "./i18n";
import { createAgreement, createSessionApiHeaders, isContractConfigured, ZERO_ADDRESS, type WalletState } from "./wallet";

type PageProps = {
  search: string;
  language: Language;
  wallet: WalletState;
  navigate: (to: string) => void;
  t: (key: TranslationKey) => string;
};

type AgreementForm = {
  title: string;
  freelancerAddress: string;
  arbiterAddress: string;
  amount: string;
  deadline: string;
  requirementsURI: string;
  milestones: AgreementMilestoneForm[];
};

type AgreementMilestoneForm = {
  title: string;
  acceptanceCriteria: string;
  amount: string;
  dueDate: string;
};

export function AgreementNewPage({ search, language, wallet, navigate, t }: PageProps) {
  const copy = copyFor(language);
  const [form, setForm] = useState<AgreementForm>(() => emptyAgreement());
  const [sourcePost, setSourcePost] = useState<ContractPost>();
  const [postThreads, setPostThreads] = useState<ChatThread[]>([]);
  const [postId, setPostId] = useState("");
  const [threadId, setThreadId] = useState("");
  const [loadState, setLoadState] = useState("");
  const [submitState, setSubmitState] = useState("");
  const [threadLoadState, setThreadLoadState] = useState("");

  useEffect(() => {
    const params = new URLSearchParams(search);
    const nextPostId = params.get("postId") || "";
    const nextThreadId = params.get("threadId") || "";
    const nextFreelancerAddress = safeAddress(params.get("freelancerAddress") || "");
    setPostId(nextPostId);
    setThreadId(nextThreadId);
    setPostThreads([]);
    setThreadLoadState("");
    if (!nextPostId) {
      setSourcePost(undefined);
      setForm(emptyAgreement());
      setLoadState("");
      return;
    }
    if (nextFreelancerAddress) {
      setForm((current) => ({ ...current, freelancerAddress: nextFreelancerAddress }));
    }

    let active = true;
    setLoadState(copy.loadingPost);
    getPost(nextPostId)
      .then(({ post }) => {
        if (!active) return;
        setSourcePost(post);
        setForm(prefillFromPost(post, nextFreelancerAddress));
        setLoadState(copy.prefilled);
      })
      .catch(() => {
        if (active) setLoadState(copy.error);
      });
    return () => {
      active = false;
    };
  }, [copy.error, copy.loadingPost, copy.prefilled, search]);

  useEffect(() => {
    if (!postId || !wallet.address) return;

    let active = true;
    setThreadLoadState(copy.loadingThread);
    createSessionApiHeaders(wallet.address)
      .then((authHeaders) => getThreads(authHeaders))
      .then(({ threads }) => {
        if (!active) return;
        const candidates = threads.filter(
          (item) => item.postId === postId && item.posterAddress.toLowerCase() === wallet.address?.toLowerCase() && !item.convertedAgreementId
        );
        setPostThreads(candidates);

        if (threadId) {
          const thread = candidates.find((item) => item.id === threadId);
          if (!thread) {
            setThreadLoadState(copy.threadNotFound);
            return;
          }
          setForm((current) => ({ ...current, freelancerAddress: getAddress(thread.freelancerAddress) }));
          setThreadLoadState(copy.threadLoaded);
          return;
        }

        if (candidates.length === 1) {
          setThreadId(candidates[0].id);
          setForm((current) => ({ ...current, freelancerAddress: getAddress(candidates[0].freelancerAddress) }));
          setThreadLoadState(copy.threadLoaded);
          return;
        }

        if (candidates.length === 0) {
          setThreadLoadState(copy.threadNotFound);
          return;
        }

        setThreadLoadState(copy.chooseThread);
      })
      .catch((cause: unknown) => {
        if (active) setThreadLoadState(cause instanceof Error ? cause.message : copy.threadLoadFailed);
      });

    return () => {
      active = false;
    };
  }, [copy.chooseThread, copy.loadingThread, copy.threadLoadFailed, copy.threadLoaded, copy.threadNotFound, postId, threadId, wallet.address]);

  const amountUnits = tokenAmountToUnits(form.amount);
  const milestoneUnits = form.milestones.map((milestone) => tokenAmountToUnits(milestone.amount));
  const milestoneTotal = milestoneUnits.reduce<bigint | undefined>((sum, value) => {
    if (sum === undefined || value === undefined) return undefined;
    return sum + value;
  }, 0n);
  const totalsMatch = amountUnits !== undefined && milestoneTotal !== undefined && amountUnits === milestoneTotal;
  const milestonesWithinDeadline = datesWithinDeadline(form.deadline, form.milestones.map((milestone) => milestone.dueDate));
  const feeAmount = amountUnits ? (amountUnits * 250n) / 10_000n : undefined;
  const netAmount = amountUnits && feeAmount !== undefined ? amountUnits - feeAmount : undefined;
  const posterMatches = Boolean(wallet.address && sourcePost && sourcePost.posterAddress.toLowerCase() === wallet.address.toLowerCase());
  const freelancerAddress = safeAddress(form.freelancerAddress);
  const arbiterAddress = safeAddress(form.arbiterAddress);
  const hasArbiter = Boolean(form.arbiterAddress.trim());
  const validFreelancer = Boolean(wallet.address && freelancerAddress && !sameAddress(wallet.address, freelancerAddress));
  const validArbiter =
    !hasArbiter ||
    Boolean(
      wallet.address &&
        freelancerAddress &&
        arbiterAddress &&
        !sameAddress(wallet.address, arbiterAddress) &&
        !sameAddress(freelancerAddress, arbiterAddress)
    );
  const requiredFieldsReady =
    Boolean(form.title.trim()) &&
    Boolean(form.freelancerAddress.trim()) &&
    Boolean(form.amount.trim()) &&
    Boolean(form.deadline.trim()) &&
    Boolean(form.requirementsURI.trim()) &&
    form.milestones.every((milestone) =>
      milestone.title.trim() && milestone.acceptanceCriteria.trim() && milestone.amount.trim() && milestone.dueDate.trim()
    );
  const canSubmit =
    totalsMatch &&
    milestonesWithinDeadline &&
    requiredFieldsReady &&
    validFreelancer &&
    validArbiter &&
    posterMatches &&
    Boolean(threadId) &&
    Boolean(wallet.address) &&
    wallet.isSepolia &&
    isContractConfigured();

  async function submit() {
    setSubmitState("");
    if (!totalsMatch) {
      setSubmitState(copy.fixTotal);
      return;
    }
    if (!milestonesWithinDeadline) {
      setSubmitState(copy.deadlineMismatch);
      return;
    }
    if (!requiredFieldsReady) {
      setSubmitState(copy.requiredFields);
      return;
    }
    if (!wallet.address) {
      setSubmitState(copy.walletRequired);
      return;
    }
    if (!wallet.isSepolia) {
      setSubmitState(copy.networkRequired);
      return;
    }
    if (!isContractConfigured() || !contractConfig.escrowAddress) {
      setSubmitState(copy.contractRequired);
      return;
    }
    if (!sourcePost || !postId) {
      setSubmitState(copy.postRequired);
      return;
    }
    if (!threadId) {
      setSubmitState(copy.threadRequired);
      return;
    }
    if (!posterMatches) {
      setSubmitState(copy.posterOnly);
      return;
    }

    try {
      getAddress(form.freelancerAddress);
      if (form.arbiterAddress.trim()) getAddress(form.arbiterAddress);
      setSubmitState(copy.creatingOnchain);
      const created = await createAgreement(wallet.address, form);
      const linkInput = {
        agreementId: created.agreementId,
        postId,
        threadId,
        arbiterAddress: form.arbiterAddress.trim() ? form.arbiterAddress : ZERO_ADDRESS,
        chainId: chain.id,
        escrowAddress: contractConfig.escrowAddress,
        createdTxHash: created.hash
      };
      const authHeaders = await createSessionApiHeaders(wallet.address);
      setSubmitState(copy.savingLink);
      await createAgreementLink(linkInput, authHeaders);
      setSubmitState(copy.created);
      navigate(`/agreements/${created.agreementId}`);
    } catch (cause) {
      setSubmitState(cause instanceof Error ? cause.message : copy.createFailed);
    }
  }

  return (
    <section className="form-grid">
      <form className="form-panel" onSubmit={(event) => event.preventDefault()}>
        <div className="field-grid">
          <div className="full">
            <h2>{t("agreementNew.title")}</h2>
            <p className="field-guide">{t("agreementNew.access")}</p>
            {sourcePost ? (
              <p className="notice">
                {copy.sourcePost}: <strong data-user-content="true">{sourcePost.title}</strong> · {shortenAddress(sourcePost.posterAddress)}
              </p>
            ) : null}
            {sourcePost && !posterMatches ? <p className="form-error">{copy.posterOnly}</p> : null}
            {!threadId ? <p className="form-error">{copy.threadRequired}</p> : null}
            {loadState ? <p className="notice">{loadState}</p> : null}
            {threadLoadState ? <p className="notice">{threadLoadState}</p> : null}
          </div>

          <label className="field">
            <span>{copy.title}</span>
            <input value={form.title} onChange={(event) => updateField(setForm, "title", event.target.value)} />
            <p className="field-guide">{copy.titleGuide}</p>
          </label>
          <label className="field">
            <span>{copy.freelancer}</span>
            {postThreads.length ? (
              <select
                value={threadId}
                onChange={(event) => {
                  const nextThreadId = event.target.value;
                  const thread = postThreads.find((item) => item.id === nextThreadId);
                  setThreadId(nextThreadId);
                  setForm((current) => ({ ...current, freelancerAddress: thread ? getAddress(thread.freelancerAddress) : "" }));
                }}
              >
                <option value="">{copy.chooseThreadOption}</option>
                {postThreads.map((thread) => (
                  <option key={thread.id} value={thread.id}>
                    {shortenAddress(thread.freelancerAddress)} · {formatDate(thread.lastMessageAt, language)}
                  </option>
                ))}
              </select>
            ) : null}
            <input
              value={form.freelancerAddress}
              onChange={(event) => updateField(setForm, "freelancerAddress", event.target.value)}
              placeholder="0x..."
            />
            <p className="field-guide">{copy.freelancerGuide}</p>
          </label>
          <label className="field">
            <span>{copy.arbiter}</span>
            <input
              value={form.arbiterAddress}
              onChange={(event) => updateField(setForm, "arbiterAddress", event.target.value)}
              placeholder="0x..."
            />
            <p className="field-guide">{copy.arbiterGuide}</p>
          </label>
          <label className="field">
            <span>{copy.amount}</span>
            <input value={form.amount} onChange={(event) => updateField(setForm, "amount", event.target.value)} inputMode="decimal" />
            <p className="field-guide">{copy.amountGuide}</p>
          </label>
          <label className="field">
            <span>{copy.deadline}</span>
            <input type="date" value={form.deadline} onChange={(event) => updateField(setForm, "deadline", event.target.value)} />
            <p className="field-guide">{copy.deadlineGuide}</p>
          </label>
          <label className="field">
            <span>{copy.requirements}</span>
            <input
              value={form.requirementsURI}
              onChange={(event) => updateField(setForm, "requirementsURI", event.target.value)}
              placeholder="https://..."
            />
            <p className="field-guide">{copy.requirementsGuide}</p>
          </label>

          <section className="milestone-editor compact full">
            <div className="milestone-head">
              <div>
                <h2>{copy.milestones}</h2>
                <p className="field-guide">{copy.milestoneGuide}</p>
              </div>
              <button className="button" type="button" onClick={() => addMilestone(setForm)}>
                {copy.addMilestone}
              </button>
            </div>
            <div className="milestone-rows">
              {form.milestones.map((milestone, index) => (
                <article className="milestone-row" key={index}>
                  <label className="field">
                    <span>{copy.milestone} {index + 1}</span>
                    <input value={milestone.title} onChange={(event) => updateMilestone(setForm, index, "title", event.target.value)} />
                  </label>
                  <label className="field">
                    <span>{copy.acceptanceCriteria}</span>
                    <input
                      value={milestone.acceptanceCriteria}
                      onChange={(event) => updateMilestone(setForm, index, "acceptanceCriteria", event.target.value)}
                    />
                  </label>
                  <label className="field">
                    <span>{copy.amount}</span>
                    <input value={milestone.amount} onChange={(event) => updateMilestone(setForm, index, "amount", event.target.value)} inputMode="decimal" />
                  </label>
                  <label className="field">
                    <span>{copy.dueDate}</span>
                    <input type="date" value={milestone.dueDate} onChange={(event) => updateMilestone(setForm, index, "dueDate", event.target.value)} />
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
              <span className={`status-pill ${totalsMatch ? "pill-paid" : "pill-disputed"}`}>
                {totalsMatch ? copy.matchesBudget : copy.mismatch}
              </span>
            </div>
          </section>

          <div className="action-row full">
            <button className="button primary" type="button" disabled={!canSubmit} onClick={submit}>
              {copy.createAgreement}
            </button>
          </div>
          {!totalsMatch ? <p className="form-error full">{copy.totalMismatch}</p> : null}
          {!milestonesWithinDeadline ? <p className="form-error full">{copy.deadlineMismatch}</p> : null}
          {submitState ? <p className="notice full">{submitState}</p> : null}
        </div>
      </form>

      <aside>
        <section className="panel">
          <h2>{copy.validation}</h2>
          <ul className="section-list">
            <li>
              <span>{copy.validFreelancer}</span>
              <span className={`status-pill ${validFreelancer ? "pill-paid" : "pill-open"}`}>
                {validationText(Boolean(form.freelancerAddress.trim()), validFreelancer, copy)}
              </span>
            </li>
            <li>
              <span>{copy.validArbiter}</span>
              <span className={`status-pill ${validArbiter ? "pill-paid" : "pill-open"}`}>
                {hasArbiter ? validationText(true, validArbiter, copy) : copy.optional}
              </span>
            </li>
            <li><span>{copy.validAmount}</span><span className={`status-pill ${amountUnits ? "pill-paid" : "pill-open"}`}>{amountUnits ? copy.valid : copy.pending}</span></li>
            <li><span>{copy.validMilestones}</span><span className={`status-pill ${totalsMatch ? "pill-paid" : "pill-disputed"}`}>{totalsMatch ? copy.valid : copy.invalid}</span></li>
            <li><span>{copy.validDates}</span><span className={`status-pill ${milestonesWithinDeadline ? "pill-paid" : "pill-disputed"}`}>{milestonesWithinDeadline ? copy.valid : copy.invalid}</span></li>
            <li><span>{copy.validRequirements}</span><span className={`status-pill ${form.requirementsURI.trim() ? "pill-paid" : "pill-open"}`}>{form.requirementsURI.trim() ? copy.valid : copy.pending}</span></li>
          </ul>
        </section>
        <section className="panel">
          <h2>{copy.preview}</h2>
          <p className="field-guide">{copy.previewGuide}</p>
          <ul className="kv-list">
            <li className="kv-row"><span>{copy.amount}</span><strong>{amountUnits ? formatAmount(amountUnits.toString()) : "-"} MockUSDC</strong></li>
            <li className="kv-row"><span>{copy.milestoneTotal}</span><strong>{milestoneTotal !== undefined ? formatAmount(milestoneTotal.toString()) : "-"} MockUSDC</strong></li>
            <li className="kv-row"><span>{copy.feePreview}</span><strong>{feeAmount !== undefined ? formatAmount(feeAmount.toString()) : "-"} MockUSDC</strong></li>
            <li className="kv-row"><span>{copy.netPreview}</span><strong>{netAmount !== undefined ? formatAmount(netAmount.toString()) : "-"} MockUSDC</strong></li>
          </ul>
        </section>
        <section className="panel">
          <h2>{copy.rules}</h2>
          <ul className="section-list">
            <li><span>{copy.rulePosterOnly}</span></li>
            <li><span>{copy.ruleExactTotal}</span></li>
            <li><span>{copy.ruleOnchain}</span></li>
          </ul>
        </section>
      </aside>
    </section>
  );
}

function updateField<K extends keyof AgreementForm>(
  setForm: Dispatch<SetStateAction<AgreementForm>>,
  key: K,
  value: AgreementForm[K]
) {
  setForm((current) => ({ ...current, [key]: value }));
}

function updateMilestone(
  setForm: Dispatch<SetStateAction<AgreementForm>>,
  index: number,
  key: keyof AgreementMilestoneForm,
  value: string
) {
  setForm((current) => ({
    ...current,
    milestones: current.milestones.map((milestone, currentIndex) =>
      currentIndex === index ? { ...milestone, [key]: value } : milestone
    )
  }));
}

function addMilestone(setForm: Dispatch<SetStateAction<AgreementForm>>) {
  setForm((current) => ({ ...current, milestones: [...current.milestones, emptyMilestone()] }));
}

function removeMilestone(setForm: Dispatch<SetStateAction<AgreementForm>>, index: number) {
  setForm((current) => ({
    ...current,
    milestones: current.milestones.filter((_, currentIndex) => currentIndex !== index)
  }));
}

function prefillFromPost(post: ContractPost, freelancerAddress = ""): AgreementForm {
  return {
    title: post.title,
    freelancerAddress,
    arbiterAddress: post.preferredArbiterAddress,
    amount: formatAmount(post.budgetAmount).replace(/,/g, ""),
    deadline: toDateInput(post.deadline),
    requirementsURI: post.requirementsURI,
    milestones: (post.milestones || []).map((milestone) => ({
      title: milestone.title,
      acceptanceCriteria: [milestone.deliverable, milestone.acceptanceCriteria].filter(Boolean).join("\n"),
      amount: formatAmount(milestone.payoutAmount).replace(/,/g, ""),
      dueDate: toDateInput(milestone.dueDate)
    }))
  };
}

function safeAddress(value: string) {
  try {
    return getAddress(value);
  } catch {
    return "";
  }
}

function sameAddress(left: string, right: string) {
  return left.toLowerCase() === right.toLowerCase();
}

function validationText(hasValue: boolean, valid: boolean, copy: ReturnType<typeof copyFor>) {
  if (!hasValue) return copy.pending;
  return valid ? copy.valid : copy.invalid;
}

function datesWithinDeadline(deadline: string, dueDates: string[]) {
  const deadlineTime = Date.parse(deadline);
  if (!Number.isFinite(deadlineTime)) return false;
  return dueDates.every((dueDate) => {
    const dueTime = Date.parse(dueDate);
    return Number.isFinite(dueTime) && dueTime <= deadlineTime;
  });
}

function emptyAgreement(): AgreementForm {
  return {
    title: "",
    freelancerAddress: "",
    arbiterAddress: "",
    amount: "",
    deadline: "",
    requirementsURI: "",
    milestones: [emptyMilestone()]
  };
}

function emptyMilestone(): AgreementMilestoneForm {
  return {
    title: "",
    acceptanceCriteria: "",
    amount: "",
    dueDate: ""
  };
}

function toDateInput(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toISOString().slice(0, 10);
}

function copyFor(language: Language) {
  return language === "ko"
    ? {
        loadingPost: "원본 게시글을 불러오는 중입니다.",
        loadingThread: "선택한 1:1 문의 대화를 확인하는 중입니다.",
        threadLoaded: "1:1 문의 대화에서 프리랜서 지갑을 불러왔습니다.",
        threadNotFound: "선택한 1:1 문의 대화를 찾을 수 없습니다.",
        chooseThread: "확정 계약을 만들 프리랜서 문의 대화를 선택하세요.",
        chooseThreadOption: "프리랜서 문의 선택",
        threadLoadFailed: "1:1 문의 대화를 불러오지 못했습니다.",
        prefilled: "원본 게시글의 금액과 마일스톤을 불러왔습니다.",
        error: "게시글을 불러오지 못했습니다.",
        sourcePost: "원본 게시글",
        title: "프로젝트 제목",
        freelancer: "프리랜서 지갑",
        arbiter: "중재자 지갑 선택",
        amount: "에스크로 금액",
        deadline: "마감일",
        requirements: "요구사항 URI",
        titleGuide: "게시글 또는 대화에서 합의한 제목을 사용합니다.",
        freelancerGuide: "사전 대화에서 선택한 프리랜서 지갑 주소입니다.",
        arbiterGuide: "선택 입력입니다. 비워두면 분쟁 제기와 중재 해결 기능은 사용할 수 없습니다.",
        amountGuide: "마일스톤 지급액 합계와 정확히 같아야 합니다.",
        deadlineGuide: "최종 산출물 마감일을 입력합니다.",
        requirementsGuide: "확정된 요구사항 문서 또는 IPFS URI를 입력합니다.",
        milestones: "확정 마일스톤",
        milestoneGuide: "각 단계의 산출물, 승인 기준, 지급액, 완료일을 나눠 입력합니다.",
        addMilestone: "마일스톤 추가",
        remove: "삭제",
        milestone: "마일스톤",
        acceptanceCriteria: "승인 기준",
        dueDate: "완료일",
        createAgreement: "확정 계약 생성",
        totalMismatch: "마일스톤 지급액 합계가 에스크로 금액과 정확히 일치해야 합니다.",
        deadlineMismatch: "각 마일스톤 완료일은 계약 전체 마감일 이하여야 합니다.",
        fixTotal: "금액 합계를 먼저 맞추세요.",
        walletRequired: "지갑 연결과 원 게시자 확인이 끝나면 확정 계약을 생성할 수 있습니다.",
        networkRequired: "Sepolia 네트워크에서만 확정 계약을 생성할 수 있습니다.",
        contractRequired: "컨트랙트 주소 설정이 필요합니다.",
        postRequired: "원본 게시글을 먼저 불러와야 합니다.",
        threadRequired: "확정 계약은 선택된 1:1 문의 대화에서만 생성할 수 있습니다.",
        posterOnly: "원 게시자 지갑만 이 확정 계약을 생성할 수 있습니다.",
        requiredFields: "필수 입력값을 모두 입력하세요.",
        creatingOnchain: "확정 계약 트랜잭션을 보내는 중입니다.",
        savingLink: "온체인 계약과 게시글을 연결하는 중입니다.",
        created: "확정 계약이 생성되었습니다.",
        createFailed: "확정 계약 생성에 실패했습니다.",
        preview: "생성 전 확인",
        previewGuide: "에스크로 금액을 입력하면 수수료와 순수령액이 계산됩니다.",
        milestoneTotal: "마일스톤 합계",
        feePreview: "예상 플랫폼 수수료",
        netPreview: "프리랜서 예상 순수령액",
        validation: "검증",
        validFreelancer: "프리랜서가 클라이언트와 다름",
        validArbiter: "중재자 선택값",
        validAmount: "금액이 0보다 큼",
        validMilestones: "마일스톤 합계가 금액과 일치",
        validDates: "마일스톤 완료일이 계약 마감일 이내",
        validRequirements: "요구사항 URI 입력됨",
        valid: "정상",
        invalid: "오류",
        pending: "대기",
        optional: "선택 안 함",
        matchesBudget: "금액 일치",
        mismatch: "금액 불일치",
        rules: "실행 기준",
        rulePosterOnly: "원 게시자 지갑만 확정 계약 생성을 실행할 수 있습니다.",
        ruleExactTotal: "마일스톤 합계는 에스크로 금액과 정확히 같아야 합니다.",
        ruleOnchain: "생성은 지갑 승인과 계약 연결이 준비된 뒤 실행됩니다."
      }
    : {
        loadingPost: "Loading source post.",
        loadingThread: "Checking the selected 1:1 inquiry thread.",
        threadLoaded: "Loaded the freelancer wallet from the 1:1 inquiry thread.",
        threadNotFound: "The selected 1:1 inquiry thread was not found.",
        chooseThread: "Choose the freelancer inquiry thread for this Agreement.",
        chooseThreadOption: "Choose freelancer inquiry",
        threadLoadFailed: "Could not load the 1:1 inquiry thread.",
        prefilled: "Loaded amount and milestones from the source post.",
        error: "Could not load source post.",
        sourcePost: "Source post",
        title: "Project title",
        freelancer: "Freelancer wallet",
        arbiter: "Optional arbiter wallet",
        amount: "Escrow amount",
        deadline: "Deadline",
        requirements: "Requirements URI",
        titleGuide: "Use the title agreed from the post or thread.",
        freelancerGuide: "Use the freelancer wallet selected from the pre-contract thread.",
        arbiterGuide: "Optional. If left empty, dispute raising and arbiter resolution are unavailable.",
        amountGuide: "This must exactly match the milestone payout total.",
        deadlineGuide: "Enter the final delivery deadline.",
        requirementsGuide: "Enter the final requirements document or IPFS URI.",
        milestones: "Confirmed milestones",
        milestoneGuide: "Split deliverables, acceptance rules, payout, and due date by milestone.",
        addMilestone: "Add milestone",
        remove: "Remove",
        milestone: "Milestone",
        acceptanceCriteria: "Acceptance criteria",
        dueDate: "Due date",
        createAgreement: "Create Agreement",
        totalMismatch: "Milestone payout total must exactly match the escrow amount.",
        deadlineMismatch: "Each milestone due date must be on or before the contract deadline.",
        fixTotal: "Fix the total first.",
        walletRequired: "Agreement creation is available after wallet connection and original-poster verification.",
        networkRequired: "Create Agreements on the Sepolia network.",
        contractRequired: "Contract addresses must be configured first.",
        postRequired: "Load the source post first.",
        threadRequired: "Create the final Agreement from a selected 1:1 inquiry thread.",
        posterOnly: "Only the original poster wallet can create this Agreement.",
        requiredFields: "Fill all required fields.",
        creatingOnchain: "Sending Agreement creation transaction.",
        savingLink: "Linking the on-chain Agreement to the post.",
        created: "Agreement created.",
        createFailed: "Agreement creation failed.",
        preview: "Before creation",
        previewGuide: "Fee and net payout update from the escrow amount.",
        milestoneTotal: "Milestone total",
        feePreview: "Estimated platform fee",
        netPreview: "Estimated freelancer net",
        validation: "Validation",
        validFreelancer: "Freelancer differs from client",
        validArbiter: "Arbiter option",
        validAmount: "Amount is above zero",
        validMilestones: "Milestone total equals amount",
        validDates: "Milestone due dates stay within the contract deadline",
        validRequirements: "Requirements URI present",
        valid: "Valid",
        invalid: "Invalid",
        pending: "Pending",
        optional: "Not selected",
        matchesBudget: "Matches amount",
        mismatch: "Amount mismatch",
        rules: "Execution rules",
        rulePosterOnly: "Only the original poster wallet can create the final Agreement.",
        ruleExactTotal: "Milestone total must exactly match the escrow amount.",
        ruleOnchain: "This create action will be sent on-chain in the wallet/contract wiring step."
      };
}
