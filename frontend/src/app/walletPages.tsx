import { useEffect, useState, type Dispatch, type SetStateAction } from "react";
import type { Hash } from "viem";
import { completeUpload, presignUpload, type PresignUploadInput } from "./api";
import { chain, contractConfig, defaultMintAmount, explorerTxUrl, parseTokenAmount } from "./contracts";
import { formatDate } from "./format";
import type { TranslationKey } from "./i18n";
import type { Language } from "../shared/types";
import {
  approveMilestone,
  approveEscrow,
  claimOverdueMilestoneRefund,
  createSessionApiHeaders,
  formatToken,
  fundAgreement,
  isContractConfigured,
  mintMockUsdc,
  readAgreement,
  readMilestones,
  readTokenState,
  raiseMilestoneDispute,
  requestMilestoneRevision,
  resolveMilestoneDispute,
  ZERO_ADDRESS,
  submitMilestone,
  type AgreementView,
  type MilestoneView,
  type TokenState,
  type WalletState
} from "./wallet";

type Copy = ReturnType<typeof copyFor>;
type ResolutionInput = {
  freelancerAmount: string;
  clientRefundAmount: string;
  resolutionURI: string;
};

const allowedFileAccept = "application/pdf,image/png,image/jpeg,image/webp,text/plain,text/markdown,application/json,application/zip";

export function WalletPage({ language, wallet, t }: { language: Language; wallet: WalletState; t: (key: TranslationKey) => string }) {
  const copy = copyFor(language);
  const [tokenState, setTokenState] = useState<TokenState>();
  const [amount, setAmount] = useState(defaultMintAmount);
  const [status, setStatus] = useState("");
  const [txHash, setTxHash] = useState<Hash>();

  useEffect(() => {
    if (!wallet.address || !isContractConfigured()) {
      setTokenState(undefined);
      return;
    }

    let active = true;
    readTokenState(wallet.address)
      .then((next) => {
        if (active) setTokenState(next);
      })
      .catch((cause) => {
        if (active) setStatus(cause instanceof Error ? cause.message : copy.requestFailed);
      });

    return () => {
      active = false;
    };
  }, [copy.requestFailed, wallet.address]);

  async function refreshToken() {
    setStatus("");
    setTxHash(undefined);
    if (!wallet.address) {
      setStatus(copy.connectFirst);
      return;
    }
    try {
      setTokenState(await readTokenState(wallet.address));
    } catch (cause) {
      setStatus(cause instanceof Error ? cause.message : copy.requestFailed);
    }
  }

  async function mint() {
    await runTx(copy.minting, async () => {
      if (!wallet.address) throw new Error(copy.connectFirst);
      return mintMockUsdc(wallet.address, amount);
    }, setStatus, setTxHash);
  }

  async function approve() {
    await runTx(copy.approving, async () => {
      if (!wallet.address) throw new Error(copy.connectFirst);
      return approveEscrow(wallet.address, amount);
    }, setStatus, setTxHash);
  }

  return (
    <div className="detail-grid">
      <section className="panel">
        <h2>{t("wallet.title")}</h2>
        <WalletStatus wallet={wallet} copy={copy} />
        <div className="action-row">
          {wallet.address ? (
            <button className="button" type="button" onClick={wallet.disconnect}>
              {copy.disconnect}
            </button>
          ) : (
            <button className="button primary" type="button" onClick={wallet.connect} disabled={!wallet.hasProvider}>
              {t("meta.connectWallet")}
            </button>
          )}
          <button className="button" type="button" onClick={wallet.switchToSepolia} disabled={!wallet.address || wallet.isSepolia}>
            {copy.switchSepolia}
          </button>
          <button className="button" type="button" onClick={refreshToken} disabled={!wallet.address || !isContractConfigured()}>
            {copy.refresh}
          </button>
        </div>
        <label className="field">
          <span>{copy.amount}</span>
          <input value={amount} onChange={(event) => setAmount(event.target.value)} inputMode="decimal" />
          <p className="field-guide">
            {copy.mintTarget}: {wallet.address || copy.notConnected}
          </p>
          <p className="field-guide">{copy.mintGuide}</p>
        </label>
        <div className="action-row">
          <button className="button" type="button" onClick={mint} disabled={!wallet.address || !wallet.isSepolia || !isContractConfigured()}>
            {copy.mint}
          </button>
          <button className="button primary" type="button" onClick={approve} disabled={!wallet.address || !wallet.isSepolia || !isContractConfigured()}>
            {copy.approve}
          </button>
        </div>
        {status ? <p className="notice full">{status}</p> : null}
        {txHash ? <TxLink hash={txHash} copy={copy} /> : null}
      </section>

      <aside className="panel side-panel">
        <h2>{copy.contracts}</h2>
        <dl className="detail-list">
          <div><dt>MockUSDC</dt><dd>{contractConfig.mockUsdcAddress || copy.notConfigured}</dd></div>
          <div><dt>Escrow</dt><dd>{contractConfig.escrowAddress || copy.notConfigured}</dd></div>
          <div><dt>{copy.balance}</dt><dd>{formatToken(tokenState?.balance)} {tokenState?.symbol || "MockUSDC"}</dd></div>
          <div><dt>{copy.allowance}</dt><dd>{formatToken(tokenState?.allowance)} {tokenState?.symbol || "MockUSDC"}</dd></div>
        </dl>
        {!isContractConfigured() ? <p className="form-error">{copy.addressMissing}</p> : null}
      </aside>
    </div>
  );
}

export function AgreementDetailPage({
  agreementId,
  language,
  wallet,
  t
}: {
  agreementId: string;
  language: Language;
  wallet: WalletState;
  t: (key: TranslationKey) => string;
}) {
  const copy = copyFor(language);
  const [agreement, setAgreement] = useState<AgreementView>();
  const [milestones, setMilestones] = useState<MilestoneView[]>([]);
  const [tokenState, setTokenState] = useState<TokenState>();
  const [status, setStatus] = useState("");
  const [txHash, setTxHash] = useState<Hash>();
  const [submissionUris, setSubmissionUris] = useState<Record<string, string>>({});
  const [disputeReasons, setDisputeReasons] = useState<Record<string, string>>({});
  const [resolutionInputs, setResolutionInputs] = useState<Record<string, ResolutionInput>>({});
  const [uploadStates, setUploadStates] = useState<Record<string, string>>({});

  async function refreshAgreement(auto = false) {
    setStatus(auto ? copy.loadingAgreement : "");
    setTxHash(undefined);
    if (!wallet.address) {
      setStatus(copy.connectFirst);
      return;
    }
    try {
      const nextAgreement = await readAgreement(agreementId);
      setAgreement(nextAgreement);
      setMilestones(await readMilestones(agreementId, nextAgreement.milestoneCount));
      setTokenState(await readTokenState(wallet.address));
    } catch (cause) {
      setStatus(cause instanceof Error && cause.message === "AGREEMENT_NOT_FOUND" ? copy.agreementNotFound : cause instanceof Error ? cause.message : copy.requestFailed);
    }
  }

  useEffect(() => {
    if (!wallet.address || !isContractConfigured()) {
      setAgreement(undefined);
      setMilestones([]);
      setTokenState(undefined);
      setStatus(wallet.address ? copy.addressMissing : "");
      return;
    }

    void refreshAgreement(true);
  }, [agreementId, copy.addressMissing, wallet.address]);

  async function approveFullAmount() {
    await runTx(copy.approving, async () => {
      if (!wallet.address) throw new Error(copy.connectFirst);
      if (!agreement) throw new Error(copy.loadAgreementFirst);
      return approveEscrow(wallet.address, formatToken(agreement.amount));
    }, setStatus, setTxHash);
  }

  async function fund() {
    await runTx(copy.funding, async () => {
      if (!wallet.address) throw new Error(copy.connectFirst);
      return fundAgreement(wallet.address, agreementId);
    }, setStatus, setTxHash);
  }

  async function submit(milestone: MilestoneView) {
    await runTx(copy.submittingMilestone, async () => {
      if (!wallet.address) throw new Error(copy.connectFirst);
      const submissionURI = (submissionUris[milestone.id.toString()] || "").trim();
      if (!submissionURI) throw new Error(copy.submissionRequired);
      return submitMilestone(wallet.address, agreementId, milestone.id, submissionURI);
    }, setStatus, setTxHash);
  }

  async function approve(milestone: MilestoneView) {
    await runTx(copy.approvingMilestone, async () => {
      if (!wallet.address) throw new Error(copy.connectFirst);
      return approveMilestone(wallet.address, agreementId, milestone.id);
    }, setStatus, setTxHash);
  }

  async function requestRevision(milestone: MilestoneView) {
    await runTx(copy.requestingRevision, async () => {
      if (!wallet.address) throw new Error(copy.connectFirst);
      const reasonURI = (disputeReasons[milestone.id.toString()] || "").trim();
      if (!reasonURI) throw new Error(copy.reviewReasonRequired);
      return requestMilestoneRevision(wallet.address, agreementId, milestone.id, reasonURI);
    }, setStatus, setTxHash);
  }

  async function dispute(milestone: MilestoneView) {
    await runTx(copy.raisingDispute, async () => {
      if (!wallet.address) throw new Error(copy.connectFirst);
      const reasonURI = (disputeReasons[milestone.id.toString()] || "").trim();
      if (!reasonURI) throw new Error(copy.reasonRequired);
      return raiseMilestoneDispute(wallet.address, agreementId, milestone.id, reasonURI);
    }, setStatus, setTxHash);
  }

  async function resolve(milestone: MilestoneView) {
    await runTx(copy.resolvingDispute, async () => {
      if (!wallet.address) throw new Error(copy.connectFirst);
      const input = getResolutionInput(resolutionInputs, milestone.id);
      if (!input.resolutionURI.trim()) throw new Error(copy.resolutionRequired);
      if (!resolutionMatches(milestone, input)) throw new Error(copy.resolutionMismatch);
      return resolveMilestoneDispute(
        wallet.address,
        agreementId,
        milestone.id,
        input.freelancerAmount,
        input.clientRefundAmount,
        input.resolutionURI.trim()
      );
    }, setStatus, setTxHash);
  }

  async function claimOverdueRefund(milestone: MilestoneView) {
    await runTx(copy.claimingOverdueRefund, async () => {
      if (!wallet.address) throw new Error(copy.connectFirst);
      return claimOverdueMilestoneRefund(wallet.address, agreementId, milestone.id);
    }, setStatus, setTxHash);
  }

  async function uploadMilestoneFile(
    milestone: MilestoneView,
    purpose: Extract<PresignUploadInput["purpose"], "submission" | "dispute_reason" | "resolution">,
    file: File | undefined
  ) {
    if (!file) return;
    const milestoneKey = milestone.id.toString();
    const stateKey = `${purpose}:${milestoneKey}`;
    setUploadState(setUploadStates, stateKey, "");
    if (!wallet.address) {
      setUploadState(setUploadStates, stateKey, copy.connectFirst);
      return;
    }

    try {
      setUploadState(setUploadStates, stateKey, copy.uploadingFile);
      const contentType = file.type || "application/octet-stream";
      const uploadInput: PresignUploadInput = {
        purpose,
        relatedType: "milestone",
        relatedId: `${agreementId}:${milestoneKey}`,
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

      if (purpose === "submission") {
        setSubmissionUris((current) => ({ ...current, [milestoneKey]: completed.fileURI }));
      } else if (purpose === "dispute_reason") {
        setDisputeReasons((current) => ({ ...current, [milestoneKey]: completed.fileURI }));
      } else {
        updateResolutionInput(setResolutionInputs, milestone.id, "resolutionURI", completed.fileURI);
      }
      setUploadState(setUploadStates, stateKey, copy.uploadedFile);
    } catch {
      setUploadState(setUploadStates, stateKey, copy.uploadFailed);
    }
  }

  const isClient = wallet.address && agreement?.client.toLowerCase() === wallet.address.toLowerCase();
  const isFreelancer = wallet.address && agreement?.freelancer.toLowerCase() === wallet.address.toLowerCase();
  const isArbiter = wallet.address && agreement?.arbiter.toLowerCase() === wallet.address.toLowerCase();
  const hasArbiter = Boolean(agreement && agreement.arbiter.toLowerCase() !== ZERO_ADDRESS.toLowerCase());
  const canViewAgreement = Boolean(agreement && wallet.address && (isClient || isFreelancer || isArbiter));
  const isCreated = agreement?.status === 0;
  const isFunded = agreement?.status === 1;
  const allowanceEnough = tokenState && agreement ? tokenState.allowance >= agreement.amount : false;

  return (
    <div className="detail-grid">
      <section className="panel">
        <div className="section-row">
          <h2>{t("agreement.title")}</h2>
          <button className="button small" type="button" onClick={() => refreshAgreement()} disabled={!isContractConfigured()}>
            {copy.refresh}
          </button>
        </div>
        {!agreement ? <p>{copy.loadAgreementHint}</p> : null}
        {agreement && !canViewAgreement ? <p className="form-error">{copy.participantOnly}</p> : null}
        {agreement && canViewAgreement ? (
          <>
            <h3 data-user-content="true">{agreement.title}</h3>
            <dl className="detail-list">
              <div><dt>ID</dt><dd>{agreement.id.toString()}</dd></div>
              <div><dt>{copy.client}</dt><dd>{agreement.client}</dd></div>
              <div><dt>{copy.freelancer}</dt><dd>{agreement.freelancer}</dd></div>
              <div><dt>{copy.arbiter}</dt><dd>{agreement.arbiter}</dd></div>
              <div><dt>{copy.amount}</dt><dd>{formatToken(agreement.amount)} MockUSDC</dd></div>
              <div><dt>{copy.fundedAmount}</dt><dd>{formatToken(agreement.fundedAmount)} MockUSDC</dd></div>
              <div><dt>{copy.milestones}</dt><dd>{agreement.milestoneCount.toString()}</dd></div>
              <div><dt>{copy.status}</dt><dd>{agreementStatus(agreement.status, copy)}</dd></div>
              <div><dt>{copy.allowance}</dt><dd>{formatToken(tokenState?.allowance)} MockUSDC</dd></div>
            </dl>
            <div className="action-row">
              <button
                className="button"
                type="button"
                onClick={approveFullAmount}
                disabled={!wallet.address || !wallet.isSepolia || !isClient || !isCreated || allowanceEnough}
              >
                {copy.approve}
              </button>
              <button
                className="button primary"
                type="button"
                onClick={fund}
                disabled={!wallet.address || !wallet.isSepolia || !isClient || !isCreated || !allowanceEnough}
              >
                {copy.fundAgreement}
              </button>
            </div>
            <div className="milestone-list agreement-milestones">
              <div className="section-row">
                <h3>{copy.milestoneActions}</h3>
              </div>
              {milestones.length === 0 ? <p>{copy.noMilestones}</p> : null}
              {milestones.map((milestone) => {
                const milestoneKey = milestone.id.toString();
                const isOverdue = BigInt(Math.floor(Date.now() / 1000)) > milestone.dueDate;
                const resolutionInput = getResolutionInput(resolutionInputs, milestone.id);
                const canSubmit = Boolean(wallet.address && wallet.isSepolia && isFreelancer && isFunded && milestone.status === 0 && !isOverdue);
                const canApproveMilestone = Boolean(wallet.address && wallet.isSepolia && isClient && isFunded && milestone.status === 1);
                const canRequestRevision = Boolean(wallet.address && wallet.isSepolia && isClient && isFunded && milestone.status === 1);
                const canDispute = Boolean(
                  wallet.address &&
                    wallet.isSepolia &&
                    isFunded &&
                    hasArbiter &&
                    (isClient || isFreelancer) &&
                    (milestone.status === 0 || milestone.status === 1)
                );
                const canResolve = Boolean(wallet.address && wallet.isSepolia && isArbiter && isFunded && milestone.status === 3);
                const canClaimOverdueRefund = Boolean(
                  wallet.address &&
                    wallet.isSepolia &&
                    isClient &&
                    isFunded &&
                    milestone.status === 0 &&
                    isOverdue
                );
                const matches = resolutionMatches(milestone, resolutionInput);
                const estimatedFee = agreement ? calculateFee(milestone.amount, agreement.feeBps) : undefined;
                const estimatedNetPayout = estimatedFee !== undefined ? milestone.amount - estimatedFee : undefined;

                return (
                  <article className="milestone-row agreement-milestone" key={milestoneKey}>
                    <div>
                      <div className="section-row">
                        <strong data-user-content="true">{milestone.title}</strong>
                        <span className={`status-pill status-${milestone.status}`}>
                          {milestoneStatusForView(milestone, copy)}
                        </span>
                      </div>
                      <p data-user-content="true">{milestone.acceptanceCriteria || copy.noCriteria}</p>
                      <dl className="detail-list milestone-detail-list">
                        <div><dt>{copy.milestoneAmount}</dt><dd>{formatToken(milestone.amount)} MockUSDC</dd></div>
                        <div><dt>{copy.dueDate}</dt><dd>{formatUnixDate(milestone.dueDate, language)}</dd></div>
                        <div><dt>{copy.payoutBase}</dt><dd>{formatToken(milestone.amount)} MockUSDC</dd></div>
                        {estimatedFee !== undefined ? <div><dt>{copy.platformFee}</dt><dd>{formatToken(estimatedFee)} MockUSDC</dd></div> : null}
                        {estimatedNetPayout !== undefined ? <div><dt>{copy.netPayout}</dt><dd>{formatToken(estimatedNetPayout)} MockUSDC</dd></div> : null}
                        <div><dt>{copy.paidAmount}</dt><dd>{formatToken(milestone.paidGrossAmount)} MockUSDC</dd></div>
                        <div><dt>{copy.refundAmount}</dt><dd>{formatToken(milestone.refundedAmount)} MockUSDC</dd></div>
                        {milestone.submissionURI ? <div><dt>{copy.submissionURI}</dt><dd data-user-content="true">{milestone.submissionURI}</dd></div> : null}
                        {milestone.reasonURI ? (
                          <div>
                            <dt>{milestone.status === 0 ? copy.revisionReasonURI : copy.reasonURI}</dt>
                            <dd data-user-content="true">{milestone.reasonURI}</dd>
                          </div>
                        ) : null}
                        {milestone.resolutionURI ? <div><dt>{copy.resolutionURI}</dt><dd data-user-content="true">{milestone.resolutionURI}</dd></div> : null}
                      </dl>
                      {canSubmit ? (
                        <div className="milestone-action-grid">
                          <label className="field">
                            <span>{copy.submissionURI}</span>
                            <input
                              value={submissionUris[milestoneKey] || ""}
                              onChange={(event) => setSubmissionUris((current) => ({ ...current, [milestoneKey]: event.target.value }))}
                              placeholder={copy.submissionPlaceholder}
                            />
                            <input
                              type="file"
                              accept={allowedFileAccept}
                              aria-label={copy.uploadSubmissionFile}
                              onChange={(event) => uploadMilestoneFile(milestone, "submission", event.target.files?.[0])}
                            />
                            <p className="field-guide">{copy.uploadHint}</p>
                            {uploadStates[`submission:${milestoneKey}`] ? <p className="notice">{uploadStates[`submission:${milestoneKey}`]}</p> : null}
                          </label>
                          <button className="button primary" type="button" onClick={() => submit(milestone)}>
                            {copy.submitMilestone}
                          </button>
                        </div>
                      ) : null}
                      {canRequestRevision || canDispute ? (
                        <div className="milestone-action-grid">
                          <label className="field">
                            <span>{copy.reviewReasonURI}</span>
                            <input
                              value={disputeReasons[milestoneKey] || ""}
                              onChange={(event) => setDisputeReasons((current) => ({ ...current, [milestoneKey]: event.target.value }))}
                              placeholder={copy.reasonPlaceholder}
                            />
                            <input
                              type="file"
                              accept={allowedFileAccept}
                              aria-label={copy.uploadDisputeFile}
                              onChange={(event) => uploadMilestoneFile(milestone, "dispute_reason", event.target.files?.[0])}
                            />
                            <p className="field-guide">{copy.uploadHint}</p>
                            {uploadStates[`dispute_reason:${milestoneKey}`] ? <p className="notice">{uploadStates[`dispute_reason:${milestoneKey}`]}</p> : null}
                          </label>
                          <div className="action-row">
                            {canRequestRevision ? (
                              <button className="button" type="button" onClick={() => requestRevision(milestone)}>
                                {copy.requestRevision}
                              </button>
                            ) : null}
                            {canDispute ? (
                              <button className="button warning" type="button" onClick={() => dispute(milestone)}>
                                {copy.raiseDispute}
                              </button>
                            ) : null}
                          </div>
                        </div>
                      ) : null}
                      {canClaimOverdueRefund ? (
                        <div className="milestone-action-grid">
                          <p className="notice">{copy.overdueRefundGuide}</p>
                          <button className="button warning" type="button" onClick={() => claimOverdueRefund(milestone)}>
                            {copy.claimOverdueRefund}
                          </button>
                        </div>
                      ) : null}
                      {canResolve ? (
                        <div className="resolution-box">
                          <div className="milestone-action-grid split-grid">
                            <label className="field">
                              <span>{copy.freelancerPayout}</span>
                              <input
                                value={resolutionInput.freelancerAmount}
                                onChange={(event) => updateResolutionInput(setResolutionInputs, milestone.id, "freelancerAmount", event.target.value)}
                                inputMode="decimal"
                              />
                            </label>
                            <label className="field">
                              <span>{copy.clientRefund}</span>
                              <input
                                value={resolutionInput.clientRefundAmount}
                                onChange={(event) => updateResolutionInput(setResolutionInputs, milestone.id, "clientRefundAmount", event.target.value)}
                                inputMode="decimal"
                              />
                            </label>
                            <label className="field full">
                              <span>{copy.resolutionURI}</span>
                              <input
                                value={resolutionInput.resolutionURI}
                                onChange={(event) => updateResolutionInput(setResolutionInputs, milestone.id, "resolutionURI", event.target.value)}
                                placeholder={copy.resolutionPlaceholder}
                              />
                              <input
                                type="file"
                                accept={allowedFileAccept}
                                aria-label={copy.uploadResolutionFile}
                                onChange={(event) => uploadMilestoneFile(milestone, "resolution", event.target.files?.[0])}
                              />
                              <p className="field-guide">{copy.uploadHint}</p>
                              {uploadStates[`resolution:${milestoneKey}`] ? <p className="notice">{uploadStates[`resolution:${milestoneKey}`]}</p> : null}
                            </label>
                            <button
                              className="button primary full"
                              type="button"
                              onClick={() => resolve(milestone)}
                              disabled={!matches || !resolutionInput.resolutionURI.trim()}
                            >
                              {copy.resolveDispute}
                            </button>
                          </div>
                          {!matches ? <p className="form-error">{copy.resolutionMismatch}</p> : null}
                        </div>
                      ) : null}
                    </div>
                    <div className="milestone-meta">
                      <strong>{copy.milestone} {milestone.id.toString()}</strong>
                      {canApproveMilestone ? (
                        <button className="button primary small" type="button" onClick={() => approve(milestone)}>
                          {copy.approveMilestone}
                        </button>
                      ) : null}
                    </div>
                  </article>
                );
              })}
            </div>
          </>
        ) : null}
        {status ? <p className="notice">{status}</p> : null}
        {txHash ? <TxLink hash={txHash} copy={copy} /> : null}
      </section>

      <aside className="panel side-panel">
        <h2>{copy.fundingRules}</h2>
        <ul className="plain-list">
          <li>{copy.clientOnly}</li>
          <li>{copy.approveBeforeFund}</li>
          <li>{copy.createdOnly}</li>
          <li>{copy.freelancerSubmitRule}</li>
          <li>{copy.overdueRefundRule}</li>
          <li>{copy.arbiterResolveRule}</li>
        </ul>
        {!isContractConfigured() ? <p className="form-error">{copy.addressMissing}</p> : null}
      </aside>
    </div>
  );
}

function WalletStatus({ wallet, copy }: { wallet: WalletState; copy: Copy }) {
  return (
    <dl className="detail-list">
      <div><dt>{copy.provider}</dt><dd>{wallet.hasProvider ? "MetaMask / EIP-1193" : copy.noProvider}</dd></div>
      <div><dt>{copy.wallet}</dt><dd>{wallet.address || copy.notConnected}</dd></div>
      <div><dt>{copy.network}</dt><dd>{wallet.chainId ? `${wallet.chainId}` : "-"} {wallet.isSepolia ? `(${chain.name})` : ""}</dd></div>
      {wallet.error ? <div><dt>{copy.error}</dt><dd>{wallet.error}</dd></div> : null}
    </dl>
  );
}

function TxLink({ hash, copy }: { hash: Hash; copy: Copy }) {
  return (
    <p className="notice">
      {copy.txSent} <a href={explorerTxUrl(hash)} target="_blank" rel="noreferrer">{hash}</a>
    </p>
  );
}

async function runTx(
  pending: string,
  action: () => Promise<Hash>,
  setStatus: (value: string) => void,
  setTxHash: (value: Hash | undefined) => void
) {
  setStatus(pending);
  setTxHash(undefined);
  try {
    const hash = await action();
    setTxHash(hash);
    setStatus("");
  } catch (cause) {
    setStatus(cause instanceof Error ? cause.message : "Transaction failed.");
  }
}

function agreementStatus(status: number, copy: Copy) {
  return [copy.created, copy.funded, copy.completed, copy.cancelled][status] || `${status}`;
}

function milestoneStatus(status: number, copy: Copy) {
  return [copy.pending, copy.submitted, copy.approved, copy.disputed, copy.resolved][status] || `${status}`;
}

function milestoneStatusForView(milestone: MilestoneView, copy: Copy) {
  if (milestone.status === 0 && milestone.reasonURI) return copy.revisionRequested;
  return milestoneStatus(milestone.status, copy);
}

function formatUnixDate(value: bigint, language: Language) {
  const timestamp = Number(value);
  if (!Number.isFinite(timestamp) || timestamp <= 0) return "-";
  return formatDate(new Date(timestamp * 1000).toISOString(), language);
}

function getResolutionInput(inputs: Record<string, ResolutionInput>, milestoneId: bigint): ResolutionInput {
  return inputs[milestoneId.toString()] || { freelancerAmount: "", clientRefundAmount: "", resolutionURI: "" };
}

function updateResolutionInput(
  setResolutionInputs: Dispatch<SetStateAction<Record<string, ResolutionInput>>>,
  milestoneId: bigint,
  key: keyof ResolutionInput,
  value: string
) {
  const milestoneKey = milestoneId.toString();
  setResolutionInputs((current) => ({
    ...current,
    [milestoneKey]: {
      ...getResolutionInput(current, milestoneId),
      [key]: value
    }
  }));
}

function setUploadState(
  setUploadStates: Dispatch<SetStateAction<Record<string, string>>>,
  key: string,
  value: string
) {
  setUploadStates((current) => ({ ...current, [key]: value }));
}

async function browserSha256Hex(buffer: ArrayBuffer) {
  const hash = await crypto.subtle.digest("SHA-256", buffer);
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function resolutionMatches(milestone: MilestoneView, input: ResolutionInput) {
  try {
    return parseTokenAmount(input.freelancerAmount) + parseTokenAmount(input.clientRefundAmount) === milestone.amount;
  } catch {
    return false;
  }
}

function calculateFee(grossAmount: bigint, feeBps: number) {
  return (grossAmount * BigInt(feeBps)) / 10_000n;
}

function copyFor(language: Language) {
  return language === "ko"
    ? {
        provider: "지갑 제공자",
        wallet: "연결 지갑",
        disconnect: "지갑 로그아웃",
        network: "네트워크",
        error: "오류",
        noProvider: "MetaMask가 감지되지 않았습니다.",
        notConnected: "연결 안 됨",
        switchSepolia: "Sepolia로 전환",
        refresh: "다시 불러오기",
        amount: "금액",
        mintTarget: "발급 대상",
        mintGuide: "MockUSDC는 현재 연결된 MetaMask 계정으로 발급됩니다. 계정을 바꾸면 그 계정으로 받을 수 있습니다.",
        mint: "MockUSDC 받기",
        approve: "토큰 승인",
        approving: "토큰 승인을 요청하는 중입니다.",
        minting: "MockUSDC 발급을 요청하는 중입니다.",
        funding: "에스크로 예치를 요청하는 중입니다.",
        contracts: "결제 설정",
        balance: "잔액",
        allowance: "승인 금액",
        notConfigured: "준비 안 됨",
        addressMissing: "테스트 결제 주소가 아직 설정되지 않았습니다.",
        connectFirst: "먼저 지갑을 연결하세요.",
        requestFailed: "요청을 처리하지 못했습니다.",
        txSent: "트랜잭션 전송됨:",
        loadingAgreement: "확정 계약을 불러오는 중입니다.",
        loadAgreementFirst: "먼저 확정 계약을 불러오세요.",
        loadAgreementHint: "확정 계약 상태를 불러오고 있습니다.",
        agreementNotFound: "현재 배포된 Escrow에서 이 확정 계약을 찾을 수 없습니다.",
        participantOnly: "이 확정 계약은 연결된 지갑이 클라이언트, 프리랜서 또는 지정 중재자인 경우에만 볼 수 있습니다.",
        client: "클라이언트",
        freelancer: "프리랜서",
        arbiter: "중재자",
        status: "상태",
        fundedAmount: "예치 금액",
        milestones: "마일스톤",
        milestone: "마일스톤",
        milestoneActions: "마일스톤 진행",
        noMilestones: "불러온 마일스톤이 없습니다.",
        noCriteria: "승인 기준이 비어 있습니다.",
        dueDate: "마감일",
        milestoneAmount: "마일스톤 금액",
        payoutBase: "승인 시 지급 기준액",
        platformFee: "예상 플랫폼 수수료",
        netPayout: "프리랜서 예상 수령액",
        paidAmount: "지급 완료 기준액",
        refundAmount: "환불 완료액",
        submissionURI: "제출 자료 URI",
        reasonURI: "분쟁 사유 URI",
        reviewReasonURI: "검수 의견 URI",
        revisionReasonURI: "수정 요청 사유 URI",
        resolutionURI: "해결 기록 URI",
        submissionPlaceholder: "R2 파일 주소나 외부 자료 링크",
        reasonPlaceholder: "수정 요청 또는 분쟁 사유가 담긴 자료 주소",
        resolutionPlaceholder: "해결 판단 기록 주소",
        uploadSubmissionFile: "제출 자료 파일 업로드",
        uploadDisputeFile: "분쟁 사유 파일 업로드",
        uploadResolutionFile: "해결 기록 파일 업로드",
        uploadHint: "PDF, 이미지, 텍스트, ZIP 파일을 10MB 이하로 업로드할 수 있습니다.",
        uploadingFile: "파일을 업로드하는 중입니다.",
        uploadedFile: "파일 URI가 입력칸에 반영되었습니다.",
        uploadFailed: "파일 업로드에 실패했습니다.",
        submitMilestone: "마일스톤 제출",
        approveMilestone: "마일스톤 승인",
        requestRevision: "수정 요청",
        revisionRequested: "수정 요청됨",
        raiseDispute: "분쟁 제기",
        resolveDispute: "분쟁 해결",
        freelancerPayout: "프리랜서 지급액",
        clientRefund: "클라이언트 환불액",
        submittingMilestone: "마일스톤 제출을 요청하는 중입니다.",
        approvingMilestone: "마일스톤 승인을 요청하는 중입니다.",
        requestingRevision: "수정 요청을 보내는 중입니다.",
        raisingDispute: "분쟁 제기를 요청하는 중입니다.",
        resolvingDispute: "분쟁 해결을 요청하는 중입니다.",
        claimingOverdueRefund: "기한이 지난 미제출 마일스톤 환불을 요청하는 중입니다.",
        submissionRequired: "제출 자료 URI를 입력하세요.",
        reasonRequired: "분쟁 사유 URI를 입력하세요.",
        reviewReasonRequired: "수정 요청 또는 분쟁 사유 URI를 입력하세요.",
        resolutionRequired: "해결 기록 URI를 입력하세요.",
        resolutionMismatch: "프리랜서 지급액과 클라이언트 환불액의 합계가 마일스톤 금액과 정확히 일치해야 합니다.",
        fundAgreement: "계약금 예치",
        claimOverdueRefund: "미제출 환불 청구",
        overdueRefundGuide: "마감일이 지난 미제출 마일스톤은 클라이언트가 환불을 청구할 수 있습니다.",
        fundingRules: "예치 규칙",
        clientOnly: "클라이언트 지갑만 토큰 승인과 계약금 예치를 실행할 수 있습니다.",
        approveBeforeFund: "승인 금액이 부족하면 먼저 MockUSDC를 승인해야 합니다.",
        createdOnly: "생성됨 상태의 확정 계약만 예치할 수 있습니다.",
        freelancerSubmitRule: "프리랜서 지갑은 예치 완료 후 대기 중인 마일스톤을 제출할 수 있습니다.",
        overdueRefundRule: "마감일이 지난 미제출 마일스톤은 클라이언트가 환불 청구할 수 있습니다.",
        arbiterResolveRule: "중재자 지갑은 분쟁 중인 마일스톤만 해결할 수 있습니다.",
        created: "생성됨",
        funded: "예치됨",
        completed: "완료됨",
        cancelled: "취소됨",
        pending: "대기",
        submitted: "제출됨",
        approved: "승인됨",
        disputed: "분쟁",
        resolved: "해결됨"
      }
    : {
        provider: "Wallet provider",
        wallet: "Connected wallet",
        disconnect: "Log out wallet",
        network: "Network",
        error: "Error",
        noProvider: "MetaMask was not detected.",
        notConnected: "Not connected",
        switchSepolia: "Switch to Sepolia",
        refresh: "Reload",
        amount: "Amount",
        mintTarget: "Mint target",
        mintGuide: "MockUSDC is minted to the currently connected MetaMask account. Switch accounts to mint to another wallet.",
        mint: "Mint MockUSDC",
        approve: "Approve token",
        approving: "Requesting token approval.",
        minting: "Requesting MockUSDC mint.",
        funding: "Requesting escrow funding.",
        contracts: "Payment settings",
        balance: "Balance",
        allowance: "Allowance",
        notConfigured: "Not configured",
        addressMissing: "Test payment addresses are not configured yet.",
        connectFirst: "Connect wallet first.",
        requestFailed: "Request failed.",
        txSent: "Transaction sent:",
        loadingAgreement: "Loading Agreement.",
        loadAgreementFirst: "Load the Agreement first.",
        loadAgreementHint: "Loading the current Agreement status.",
        agreementNotFound: "This Agreement was not found on the currently deployed Escrow contract.",
        participantOnly: "This Agreement is visible only to the connected client, freelancer, or assigned arbiter wallet.",
        client: "Client",
        freelancer: "Freelancer",
        arbiter: "Arbiter",
        status: "Status",
        fundedAmount: "Funded amount",
        milestones: "Milestones",
        milestone: "Milestone",
        milestoneActions: "Milestone progress",
        noMilestones: "No milestones were loaded.",
        noCriteria: "No acceptance criteria provided.",
        dueDate: "Due date",
        milestoneAmount: "Milestone amount",
        payoutBase: "Payout basis on approval",
        platformFee: "Estimated platform fee",
        netPayout: "Estimated freelancer receipt",
        paidAmount: "Completed payout basis",
        refundAmount: "Completed refund",
        submissionURI: "Submission URI",
        reasonURI: "Dispute reason URI",
        reviewReasonURI: "Review note URI",
        revisionReasonURI: "Revision request URI",
        resolutionURI: "Resolution URI",
        submissionPlaceholder: "R2 file URL or external deliverable link",
        reasonPlaceholder: "URI containing the revision request or dispute reason",
        resolutionPlaceholder: "URI containing the resolution record",
        uploadSubmissionFile: "Upload submission file",
        uploadDisputeFile: "Upload dispute reason file",
        uploadResolutionFile: "Upload resolution file",
        uploadHint: "Upload PDF, image, text, or ZIP files up to 10MB.",
        uploadingFile: "Uploading file.",
        uploadedFile: "File URI was applied to the input.",
        uploadFailed: "File upload failed.",
        submitMilestone: "Submit milestone",
        approveMilestone: "Approve milestone",
        requestRevision: "Request revision",
        revisionRequested: "Revision requested",
        raiseDispute: "Raise dispute",
        resolveDispute: "Resolve dispute",
        freelancerPayout: "Freelancer payout",
        clientRefund: "Client refund",
        submittingMilestone: "Requesting milestone submission.",
        approvingMilestone: "Requesting milestone approval.",
        requestingRevision: "Requesting revision.",
        raisingDispute: "Requesting dispute raise.",
        resolvingDispute: "Requesting dispute resolution.",
        claimingOverdueRefund: "Requesting overdue unsubmitted milestone refund.",
        submissionRequired: "Enter the submission URI.",
        reasonRequired: "Enter the dispute reason URI.",
        reviewReasonRequired: "Enter the revision request or dispute reason URI.",
        resolutionRequired: "Enter the resolution URI.",
        resolutionMismatch: "Freelancer payout plus client refund must exactly match the milestone amount.",
        fundAgreement: "Fund Agreement",
        claimOverdueRefund: "Claim missed-work refund",
        overdueRefundGuide: "The client can claim a refund for an unsubmitted milestone after its due date.",
        fundingRules: "Funding rules",
        clientOnly: "Only the client wallet can approve and fund.",
        approveBeforeFund: "If allowance is too low, approve MockUSDC first.",
        createdOnly: "Only Created Agreements can be funded.",
        freelancerSubmitRule: "The freelancer wallet can submit pending milestones after funding.",
        overdueRefundRule: "The client can claim a refund for pending milestones after their due date.",
        arbiterResolveRule: "The arbiter wallet can resolve only disputed milestones.",
        created: "Created",
        funded: "Funded",
        completed: "Completed",
        cancelled: "Cancelled",
        pending: "Pending",
        submitted: "Submitted",
        approved: "Approved",
        disputed: "Disputed",
        resolved: "Resolved"
      };
}
