// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "openzeppelin-contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "openzeppelin-contracts/token/ERC20/utils/SafeERC20.sol";
import {Ownable} from "openzeppelin-contracts/access/Ownable.sol";
import {ReentrancyGuard} from "openzeppelin-contracts/utils/ReentrancyGuard.sol";

contract FreelanceEscrow is Ownable, ReentrancyGuard {
    using SafeERC20 for IERC20;

    enum Status {
        Created,
        Funded,
        Completed,
        Cancelled
    }

    enum MilestoneStatus {
        Pending,
        Submitted,
        Approved,
        Disputed,
        Resolved
    }

    struct MilestoneInput {
        string title;
        string acceptanceCriteria;
        uint256 amount;
        uint64 dueDate;
    }

    struct Agreement {
        uint256 id;
        string title;
        address client;
        address freelancer;
        address arbiter;
        uint256 amount;
        uint256 fundedAmount;
        address feeRecipient;
        uint16 feeBps;
        Status status;
        uint256 milestoneCount;
        uint256 paidGrossAmount;
        uint256 refundedAmount;
        uint64 createdAt;
        uint64 deadline;
        string requirementsURI;
    }

    struct AgreementMilestone {
        uint256 id;
        string title;
        string acceptanceCriteria;
        uint256 amount;
        uint64 dueDate;
        MilestoneStatus status;
        string submissionURI;
        string reasonURI;
        string resolutionURI;
        uint256 paidGrossAmount;
        uint256 refundedAmount;
    }

    error InvalidAddress();
    error InvalidAmount();
    error InvalidDeadline();
    error AgreementNotFound();
    error Unauthorized();
    error InvalidStatus();
    error EmptyTitle();
    error EmptyURI();
    error InvalidResolutionAmounts();
    error InvalidFeeRecipient();
    error InvalidFeeBps();
    error MilestoneOverdue();
    error MilestoneNotOverdue();

    event AgreementCreated(
        uint256 indexed agreementId,
        address indexed client,
        address indexed freelancer,
        address arbiter,
        uint256 amount,
        uint256 milestoneCount,
        address feeRecipient,
        uint16 feeBps,
        string title
    );

    event AgreementFunded(uint256 indexed agreementId, uint256 amount);

    event MilestoneSubmitted(uint256 indexed agreementId, uint256 indexed milestoneId, string submissionURI);

    event MilestoneRevisionRequested(
        uint256 indexed agreementId, uint256 indexed milestoneId, address indexed requestedBy, string reasonURI
    );

    event MilestoneApproved(
        uint256 indexed agreementId,
        uint256 indexed milestoneId,
        uint256 grossPayout,
        uint256 feeAmount,
        uint256 netPayout
    );

    event MilestoneDisputeRaised(
        uint256 indexed agreementId, uint256 indexed milestoneId, address indexed raisedBy, string reasonURI
    );

    event MilestoneDisputeResolved(
        uint256 indexed agreementId,
        uint256 indexed milestoneId,
        uint256 freelancerGrossAmount,
        uint256 feeAmount,
        uint256 freelancerNetAmount,
        uint256 clientRefundAmount,
        string resolutionURI
    );

    event MilestoneOverdueRefunded(
        uint256 indexed agreementId, uint256 indexed milestoneId, address indexed client, uint256 refundAmount
    );

    event AgreementCancelled(uint256 indexed agreementId);
    event AgreementCompleted(uint256 indexed agreementId);
    event FeeConfigUpdated(address indexed feeRecipient, uint16 feeBps);
    event PlatformFeeCollected(uint256 indexed agreementId, address indexed feeRecipient, uint256 feeAmount);

    uint16 public constant MAX_FEE_BPS = 1_000;
    uint16 public constant BPS_DENOMINATOR = 10_000;

    IERC20 public immutable paymentToken;
    address public currentFeeRecipient;
    uint16 public currentFeeBps;

    uint256 private _agreementCount;
    mapping(uint256 => Agreement) private _agreements;
    mapping(uint256 => mapping(uint256 => AgreementMilestone)) private _milestones;

    constructor(IERC20 paymentToken_, address initialFeeRecipient, uint16 initialFeeBps) Ownable(msg.sender) {
        if (address(paymentToken_) == address(0)) revert InvalidAddress();
        _validateFeeConfig(initialFeeRecipient, initialFeeBps);

        paymentToken = paymentToken_;
        currentFeeRecipient = initialFeeRecipient;
        currentFeeBps = initialFeeBps;

        emit FeeConfigUpdated(initialFeeRecipient, initialFeeBps);
    }

    function setFeeConfig(address newFeeRecipient, uint16 newFeeBps) external onlyOwner {
        _validateFeeConfig(newFeeRecipient, newFeeBps);
        currentFeeRecipient = newFeeRecipient;
        currentFeeBps = newFeeBps;
        emit FeeConfigUpdated(newFeeRecipient, newFeeBps);
    }

    function createAgreement(
        string calldata title,
        address freelancer,
        address arbiter,
        uint256 amount,
        uint64 deadline,
        string calldata requirementsURI,
        MilestoneInput[] calldata milestoneInputs
    ) external returns (uint256 agreementId) {
        if (_isEmpty(title)) revert EmptyTitle();
        if (freelancer == address(0)) revert InvalidAddress();
        if (freelancer == msg.sender) revert InvalidAddress();
        if (arbiter != address(0) && (arbiter == msg.sender || arbiter == freelancer)) revert InvalidAddress();
        if (amount == 0 || milestoneInputs.length == 0) revert InvalidAmount();
        if (deadline <= block.timestamp) revert InvalidDeadline();
        if (_isEmpty(requirementsURI)) revert EmptyURI();

        uint256 milestoneTotal;
        for (uint256 i = 0; i < milestoneInputs.length; i++) {
            MilestoneInput calldata input = milestoneInputs[i];
            if (_isEmpty(input.title)) revert EmptyTitle();
            if (input.amount == 0) revert InvalidAmount();
            if (input.dueDate <= block.timestamp) revert InvalidDeadline();
            if (input.dueDate > deadline) revert InvalidDeadline();
            milestoneTotal += input.amount;
        }
        if (milestoneTotal != amount) revert InvalidAmount();

        agreementId = ++_agreementCount;
        Agreement storage agreement = _agreements[agreementId];
        agreement.id = agreementId;
        agreement.title = title;
        agreement.client = msg.sender;
        agreement.freelancer = freelancer;
        agreement.arbiter = arbiter;
        agreement.amount = amount;
        agreement.feeRecipient = currentFeeRecipient;
        agreement.feeBps = currentFeeBps;
        agreement.status = Status.Created;
        agreement.milestoneCount = milestoneInputs.length;
        agreement.createdAt = uint64(block.timestamp);
        agreement.deadline = deadline;
        agreement.requirementsURI = requirementsURI;

        for (uint256 i = 0; i < milestoneInputs.length; i++) {
            MilestoneInput calldata input = milestoneInputs[i];
            uint256 milestoneId = i + 1;
            AgreementMilestone storage milestone = _milestones[agreementId][milestoneId];
            milestone.id = milestoneId;
            milestone.title = input.title;
            milestone.acceptanceCriteria = input.acceptanceCriteria;
            milestone.amount = input.amount;
            milestone.dueDate = input.dueDate;
            milestone.status = MilestoneStatus.Pending;
        }

        emit AgreementCreated(
            agreementId,
            msg.sender,
            freelancer,
            arbiter,
            amount,
            milestoneInputs.length,
            agreement.feeRecipient,
            agreement.feeBps,
            title
        );
    }

    function fundAgreement(uint256 agreementId) external nonReentrant {
        Agreement storage agreement = _existingAgreement(agreementId);
        _onlyClient(agreement);
        if (agreement.status != Status.Created) revert InvalidStatus();

        agreement.status = Status.Funded;
        agreement.fundedAmount = agreement.amount;

        paymentToken.safeTransferFrom(agreement.client, address(this), agreement.amount);

        emit AgreementFunded(agreementId, agreement.amount);
    }

    function submitMilestone(uint256 agreementId, uint256 milestoneId, string calldata submissionURI) external {
        Agreement storage agreement = _existingAgreement(agreementId);
        _onlyFreelancer(agreement);
        if (agreement.status != Status.Funded) revert InvalidStatus();
        if (_isEmpty(submissionURI)) revert EmptyURI();

        AgreementMilestone storage milestone = _existingMilestone(agreement, agreementId, milestoneId);
        if (milestone.status != MilestoneStatus.Pending) revert InvalidStatus();
        if (block.timestamp > milestone.dueDate) revert MilestoneOverdue();

        milestone.submissionURI = submissionURI;
        milestone.status = MilestoneStatus.Submitted;

        emit MilestoneSubmitted(agreementId, milestoneId, submissionURI);
    }

    function approveMilestone(uint256 agreementId, uint256 milestoneId) external nonReentrant {
        Agreement storage agreement = _existingAgreement(agreementId);
        _onlyClient(agreement);
        if (agreement.status != Status.Funded) revert InvalidStatus();

        AgreementMilestone storage milestone = _existingMilestone(agreement, agreementId, milestoneId);
        if (milestone.status != MilestoneStatus.Submitted) revert InvalidStatus();

        uint256 grossPayout = milestone.amount;
        (uint256 feeAmount, uint256 netPayout) = _calculatePayout(grossPayout, agreement.feeBps);

        milestone.status = MilestoneStatus.Approved;
        milestone.paidGrossAmount = grossPayout;
        agreement.paidGrossAmount += grossPayout;
        _completeIfFinished(agreementId, agreement);

        _payFreelancerAndFee(agreement, feeAmount, netPayout);

        emit MilestoneApproved(agreementId, milestoneId, grossPayout, feeAmount, netPayout);
        if (feeAmount > 0) emit PlatformFeeCollected(agreementId, agreement.feeRecipient, feeAmount);
    }

    function requestMilestoneRevision(uint256 agreementId, uint256 milestoneId, string calldata reasonURI) external {
        Agreement storage agreement = _existingAgreement(agreementId);
        _onlyClient(agreement);
        if (agreement.status != Status.Funded) revert InvalidStatus();
        if (_isEmpty(reasonURI)) revert EmptyURI();

        AgreementMilestone storage milestone = _existingMilestone(agreement, agreementId, milestoneId);
        if (milestone.status != MilestoneStatus.Submitted) revert InvalidStatus();

        milestone.status = MilestoneStatus.Pending;
        milestone.reasonURI = reasonURI;

        emit MilestoneRevisionRequested(agreementId, milestoneId, msg.sender, reasonURI);
    }

    function raiseMilestoneDispute(uint256 agreementId, uint256 milestoneId, string calldata reasonURI) external {
        Agreement storage agreement = _existingAgreement(agreementId);
        if (msg.sender != agreement.client && msg.sender != agreement.freelancer) revert Unauthorized();
        if (agreement.arbiter == address(0)) revert InvalidAddress();
        if (agreement.status != Status.Funded) revert InvalidStatus();

        AgreementMilestone storage milestone = _existingMilestone(agreement, agreementId, milestoneId);
        if (milestone.status != MilestoneStatus.Pending && milestone.status != MilestoneStatus.Submitted) {
            revert InvalidStatus();
        }

        milestone.status = MilestoneStatus.Disputed;
        milestone.reasonURI = reasonURI;

        emit MilestoneDisputeRaised(agreementId, milestoneId, msg.sender, reasonURI);
    }

    function resolveMilestoneDispute(
        uint256 agreementId,
        uint256 milestoneId,
        uint256 freelancerAmount,
        uint256 clientRefundAmount,
        string calldata resolutionURI
    ) external nonReentrant {
        Agreement storage agreement = _existingAgreement(agreementId);
        _onlyArbiter(agreement);
        if (agreement.status != Status.Funded) revert InvalidStatus();
        if (_isEmpty(resolutionURI)) revert EmptyURI();

        AgreementMilestone storage milestone = _existingMilestone(agreement, agreementId, milestoneId);
        if (milestone.status != MilestoneStatus.Disputed) revert InvalidStatus();
        if (clientRefundAmount > milestone.amount || freelancerAmount != milestone.amount - clientRefundAmount) {
            revert InvalidResolutionAmounts();
        }

        (uint256 feeAmount, uint256 netPayout) = _calculatePayout(freelancerAmount, agreement.feeBps);

        milestone.status = MilestoneStatus.Resolved;
        milestone.resolutionURI = resolutionURI;
        milestone.paidGrossAmount = freelancerAmount;
        milestone.refundedAmount = clientRefundAmount;
        agreement.paidGrossAmount += freelancerAmount;
        agreement.refundedAmount += clientRefundAmount;
        _completeIfFinished(agreementId, agreement);

        _payFreelancerAndFee(agreement, feeAmount, netPayout);
        if (clientRefundAmount > 0) {
            paymentToken.safeTransfer(agreement.client, clientRefundAmount);
        }

        emit MilestoneDisputeResolved(
            agreementId, milestoneId, freelancerAmount, feeAmount, netPayout, clientRefundAmount, resolutionURI
        );
        if (feeAmount > 0) emit PlatformFeeCollected(agreementId, agreement.feeRecipient, feeAmount);
    }

    function claimOverdueMilestoneRefund(uint256 agreementId, uint256 milestoneId) external nonReentrant {
        Agreement storage agreement = _existingAgreement(agreementId);
        _onlyClient(agreement);
        if (agreement.status != Status.Funded) revert InvalidStatus();

        AgreementMilestone storage milestone = _existingMilestone(agreement, agreementId, milestoneId);
        if (milestone.status != MilestoneStatus.Pending) revert InvalidStatus();
        if (block.timestamp <= milestone.dueDate) revert MilestoneNotOverdue();

        uint256 refundAmount = milestone.amount;
        milestone.status = MilestoneStatus.Resolved;
        milestone.refundedAmount = refundAmount;
        agreement.refundedAmount += refundAmount;
        _completeIfFinished(agreementId, agreement);

        paymentToken.safeTransfer(agreement.client, refundAmount);

        emit MilestoneOverdueRefunded(agreementId, milestoneId, agreement.client, refundAmount);
    }

    function cancelAgreement(uint256 agreementId) external {
        Agreement storage agreement = _existingAgreement(agreementId);
        _onlyClient(agreement);
        if (agreement.status != Status.Created) revert InvalidStatus();

        agreement.status = Status.Cancelled;

        emit AgreementCancelled(agreementId);
    }

    function getAgreement(uint256 agreementId) external view returns (Agreement memory) {
        return _existingAgreementView(agreementId);
    }

    function getMilestone(uint256 agreementId, uint256 milestoneId) external view returns (AgreementMilestone memory) {
        Agreement storage agreement = _existingAgreementView(agreementId);
        if (milestoneId == 0 || milestoneId > agreement.milestoneCount) revert AgreementNotFound();
        return _milestones[agreementId][milestoneId];
    }

    function agreementCount() external view returns (uint256) {
        return _agreementCount;
    }

    function _validateFeeConfig(address feeRecipient, uint16 feeBps) private pure {
        if (feeRecipient == address(0)) revert InvalidFeeRecipient();
        if (feeBps > MAX_FEE_BPS) revert InvalidFeeBps();
    }

    function _existingAgreement(uint256 agreementId) private view returns (Agreement storage agreement) {
        if (agreementId == 0 || agreementId > _agreementCount) revert AgreementNotFound();
        agreement = _agreements[agreementId];
    }

    function _existingAgreementView(uint256 agreementId) private view returns (Agreement storage agreement) {
        if (agreementId == 0 || agreementId > _agreementCount) revert AgreementNotFound();
        agreement = _agreements[agreementId];
    }

    function _existingMilestone(Agreement storage agreement, uint256 agreementId, uint256 milestoneId)
        private
        view
        returns (AgreementMilestone storage milestone)
    {
        if (milestoneId == 0 || milestoneId > agreement.milestoneCount) revert AgreementNotFound();
        milestone = _milestones[agreementId][milestoneId];
    }

    function _onlyClient(Agreement storage agreement) private view {
        if (msg.sender != agreement.client) revert Unauthorized();
    }

    function _onlyFreelancer(Agreement storage agreement) private view {
        if (msg.sender != agreement.freelancer) revert Unauthorized();
    }

    function _onlyArbiter(Agreement storage agreement) private view {
        if (msg.sender != agreement.arbiter) revert Unauthorized();
    }

    function _calculatePayout(uint256 grossPayout, uint16 feeBps)
        private
        pure
        returns (uint256 feeAmount, uint256 netPayout)
    {
        feeAmount = (grossPayout * feeBps) / BPS_DENOMINATOR;
        netPayout = grossPayout - feeAmount;
    }

    function _payFreelancerAndFee(Agreement storage agreement, uint256 feeAmount, uint256 netPayout) private {
        if (feeAmount > 0) {
            paymentToken.safeTransfer(agreement.feeRecipient, feeAmount);
        }
        if (netPayout > 0) {
            paymentToken.safeTransfer(agreement.freelancer, netPayout);
        }
    }

    function _completeIfFinished(uint256 agreementId, Agreement storage agreement) private {
        for (uint256 milestoneId = 1; milestoneId <= agreement.milestoneCount; milestoneId++) {
            MilestoneStatus status = _milestones[agreementId][milestoneId].status;
            if (status != MilestoneStatus.Approved && status != MilestoneStatus.Resolved) {
                return;
            }
        }

        agreement.status = Status.Completed;
        emit AgreementCompleted(agreementId);
    }

    function _isEmpty(string memory value) private pure returns (bool) {
        return bytes(value).length == 0;
    }
}
