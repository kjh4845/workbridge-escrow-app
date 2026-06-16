// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {MockUSDC} from "../src/MockUSDC.sol";
import {FreelanceEscrow} from "../src/FreelanceEscrow.sol";

contract FreelanceEscrowTest is Test {
    uint256 private constant USDC = 1e6;
    uint16 private constant FEE_BPS = 250;

    address private owner = address(0x0A11);
    address private client = address(0xC11E17);
    address private freelancer = address(0xF2EE);
    address private arbiter = address(0xA2B17E2);
    address private feeRecipient = address(0xFEE);
    address private other = address(0x0B0B);

    MockUSDC private token;
    FreelanceEscrow private escrow;

    function setUp() public {
        vm.warp(1_800_000_000);
        vm.prank(owner);
        token = new MockUSDC();
        vm.prank(owner);
        escrow = new FreelanceEscrow(token, feeRecipient, FEE_BPS);

        token.mint(client, 20_000 * USDC);
    }

    function testConstructorRejectsInvalidConfig() public {
        vm.expectRevert(FreelanceEscrow.InvalidAddress.selector);
        new FreelanceEscrow(MockUSDC(address(0)), feeRecipient, FEE_BPS);

        vm.expectRevert(FreelanceEscrow.InvalidFeeRecipient.selector);
        new FreelanceEscrow(token, address(0), FEE_BPS);

        vm.expectRevert(FreelanceEscrow.InvalidFeeBps.selector);
        new FreelanceEscrow(token, feeRecipient, 1_001);
    }

    function testOwnerCanUpdateFutureFeeConfig() public {
        address newRecipient = address(0xFEE2);

        vm.prank(owner);
        escrow.setFeeConfig(newRecipient, 300);

        assertEq(escrow.currentFeeRecipient(), newRecipient);
        assertEq(escrow.currentFeeBps(), 300);
    }

    function testFeeConfigUpdateDoesNotChangeExistingAgreementSnapshot() public {
        uint256 agreementId = _createDefaultAgreement();

        vm.prank(owner);
        escrow.setFeeConfig(address(0xFEE2), 300);

        FreelanceEscrow.Agreement memory agreement = escrow.getAgreement(agreementId);
        assertEq(agreement.feeRecipient, feeRecipient);
        assertEq(agreement.feeBps, FEE_BPS);
    }

    function testCreateAgreementStoresSnapshotAndMilestones() public {
        uint256 agreementId = _createDefaultAgreement();

        FreelanceEscrow.Agreement memory agreement = escrow.getAgreement(agreementId);
        assertEq(agreement.id, 1);
        assertEq(agreement.title, "Escrow API implementation");
        assertEq(agreement.client, client);
        assertEq(agreement.freelancer, freelancer);
        assertEq(agreement.arbiter, arbiter);
        assertEq(agreement.amount, 6_750 * USDC);
        assertEq(agreement.feeRecipient, feeRecipient);
        assertEq(agreement.feeBps, FEE_BPS);
        assertEq(uint8(agreement.status), uint8(FreelanceEscrow.Status.Created));
        assertEq(agreement.milestoneCount, 3);
        assertEq(agreement.requirementsURI, "ipfs://requirements");
        assertEq(escrow.agreementCount(), 1);

        FreelanceEscrow.AgreementMilestone memory milestone = escrow.getMilestone(agreementId, 2);
        assertEq(milestone.title, "Security pass");
        assertEq(milestone.amount, 2_250 * USDC);
        assertEq(uint8(milestone.status), uint8(FreelanceEscrow.MilestoneStatus.Pending));
    }

    function testCreateAgreementAllowsNoArbiter() public {
        vm.prank(client);
        uint256 agreementId = escrow.createAgreement(
            "Escrow API implementation",
            freelancer,
            address(0),
            6_750 * USDC,
            uint64(block.timestamp + 30 days),
            "ipfs://requirements",
            _defaultMilestones()
        );

        FreelanceEscrow.Agreement memory agreement = escrow.getAgreement(agreementId);
        assertEq(agreement.arbiter, address(0));
    }

    function testCreateAgreementRejectsMismatchedMilestoneTotal() public {
        FreelanceEscrow.MilestoneInput[] memory milestones = _defaultMilestones();
        milestones[0].amount = 1_000 * USDC;

        vm.prank(client);
        vm.expectRevert(FreelanceEscrow.InvalidAmount.selector);
        escrow.createAgreement(
            "Escrow API implementation",
            freelancer,
            arbiter,
            6_750 * USDC,
            uint64(block.timestamp + 30 days),
            "ipfs://requirements",
            milestones
        );
    }

    function testCreateAgreementRejectsMilestoneAfterAgreementDeadline() public {
        vm.prank(client);
        vm.expectRevert(FreelanceEscrow.InvalidDeadline.selector);
        escrow.createAgreement(
            "Escrow API implementation",
            freelancer,
            arbiter,
            6_750 * USDC,
            uint64(block.timestamp + 10 days),
            "ipfs://requirements",
            _defaultMilestones()
        );
    }

    function testCreateAgreementRejectsArbiterSameAsClientOrFreelancer() public {
        vm.prank(client);
        vm.expectRevert(FreelanceEscrow.InvalidAddress.selector);
        escrow.createAgreement(
            "Escrow API implementation",
            freelancer,
            client,
            6_750 * USDC,
            uint64(block.timestamp + 30 days),
            "ipfs://requirements",
            _defaultMilestones()
        );

        vm.prank(client);
        vm.expectRevert(FreelanceEscrow.InvalidAddress.selector);
        escrow.createAgreement(
            "Escrow API implementation",
            freelancer,
            freelancer,
            6_750 * USDC,
            uint64(block.timestamp + 30 days),
            "ipfs://requirements",
            _defaultMilestones()
        );
    }

    function testFundAgreementRequiresClientAndAllowance() public {
        uint256 agreementId = _createDefaultAgreement();

        vm.prank(other);
        vm.expectRevert(FreelanceEscrow.Unauthorized.selector);
        escrow.fundAgreement(agreementId);

        vm.prank(client);
        token.approve(address(escrow), 6_750 * USDC);
        vm.prank(client);
        escrow.fundAgreement(agreementId);

        FreelanceEscrow.Agreement memory agreement = escrow.getAgreement(agreementId);
        assertEq(uint8(agreement.status), uint8(FreelanceEscrow.Status.Funded));
        assertEq(agreement.fundedAmount, 6_750 * USDC);
        assertEq(token.balanceOf(address(escrow)), 6_750 * USDC);
    }

    function testSubmitMilestoneRequiresFreelancerAndFundedAgreement() public {
        uint256 agreementId = _createDefaultAgreement();

        vm.prank(freelancer);
        vm.expectRevert(FreelanceEscrow.InvalidStatus.selector);
        escrow.submitMilestone(agreementId, 1, "ipfs://submission");

        _fund(agreementId);

        vm.prank(other);
        vm.expectRevert(FreelanceEscrow.Unauthorized.selector);
        escrow.submitMilestone(agreementId, 1, "ipfs://submission");

        vm.prank(freelancer);
        escrow.submitMilestone(agreementId, 1, "ipfs://submission");

        FreelanceEscrow.AgreementMilestone memory milestone = escrow.getMilestone(agreementId, 1);
        assertEq(uint8(milestone.status), uint8(FreelanceEscrow.MilestoneStatus.Submitted));
        assertEq(milestone.submissionURI, "ipfs://submission");
    }

    function testSubmitMilestoneRejectsLateSubmission() public {
        uint256 agreementId = _createDefaultAgreement();
        _fund(agreementId);

        vm.warp(block.timestamp + 7 days + 1);

        vm.prank(freelancer);
        vm.expectRevert(FreelanceEscrow.MilestoneOverdue.selector);
        escrow.submitMilestone(agreementId, 1, "ipfs://late-submission");
    }

    function testApproveMilestonePaysNetAndFee() public {
        uint256 agreementId = _createDefaultAgreement();
        _fund(agreementId);
        _submit(agreementId, 1);

        uint256 gross = 2_250 * USDC;
        uint256 fee = (gross * FEE_BPS) / 10_000;
        uint256 net = gross - fee;

        vm.prank(client);
        escrow.approveMilestone(agreementId, 1);

        assertEq(token.balanceOf(freelancer), net);
        assertEq(token.balanceOf(feeRecipient), fee);

        FreelanceEscrow.Agreement memory agreement = escrow.getAgreement(agreementId);
        assertEq(uint8(agreement.status), uint8(FreelanceEscrow.Status.Funded));
        assertEq(agreement.paidGrossAmount, gross);

        FreelanceEscrow.AgreementMilestone memory milestone = escrow.getMilestone(agreementId, 1);
        assertEq(uint8(milestone.status), uint8(FreelanceEscrow.MilestoneStatus.Approved));
        assertEq(milestone.paidGrossAmount, gross);
    }

    function testClientCanRequestRevisionAndFreelancerCanResubmit() public {
        uint256 agreementId = _createDefaultAgreement();
        _fund(agreementId);
        _submit(agreementId, 1);

        vm.prank(client);
        escrow.requestMilestoneRevision(agreementId, 1, "ipfs://revision-request");

        FreelanceEscrow.AgreementMilestone memory milestone = escrow.getMilestone(agreementId, 1);
        assertEq(uint8(milestone.status), uint8(FreelanceEscrow.MilestoneStatus.Pending));
        assertEq(milestone.reasonURI, "ipfs://revision-request");

        vm.prank(freelancer);
        escrow.submitMilestone(agreementId, 1, "ipfs://revised-submission");

        milestone = escrow.getMilestone(agreementId, 1);
        assertEq(uint8(milestone.status), uint8(FreelanceEscrow.MilestoneStatus.Submitted));
        assertEq(milestone.submissionURI, "ipfs://revised-submission");
    }

    function testRevisionRequiresClientFundedSubmittedAndReason() public {
        uint256 agreementId = _createDefaultAgreement();

        vm.prank(client);
        vm.expectRevert(FreelanceEscrow.InvalidStatus.selector);
        escrow.requestMilestoneRevision(agreementId, 1, "ipfs://revision-request");

        _fund(agreementId);

        vm.prank(client);
        vm.expectRevert(FreelanceEscrow.EmptyURI.selector);
        escrow.requestMilestoneRevision(agreementId, 1, "");

        vm.prank(client);
        vm.expectRevert(FreelanceEscrow.InvalidStatus.selector);
        escrow.requestMilestoneRevision(agreementId, 1, "ipfs://revision-request");

        _submit(agreementId, 1);

        vm.prank(other);
        vm.expectRevert(FreelanceEscrow.Unauthorized.selector);
        escrow.requestMilestoneRevision(agreementId, 1, "ipfs://revision-request");
    }

    function testAllMilestonesFinishedCompletesAgreement() public {
        uint256 agreementId = _createDefaultAgreement();
        _fund(agreementId);

        for (uint256 milestoneId = 1; milestoneId <= 3; milestoneId++) {
            _submit(agreementId, milestoneId);
            vm.prank(client);
            escrow.approveMilestone(agreementId, milestoneId);
        }

        FreelanceEscrow.Agreement memory agreement = escrow.getAgreement(agreementId);
        assertEq(uint8(agreement.status), uint8(FreelanceEscrow.Status.Completed));
    }

    function testRaiseDisputeFromPendingOrSubmittedMilestone() public {
        uint256 agreementId = _createDefaultAgreement();
        _fund(agreementId);

        vm.prank(freelancer);
        escrow.raiseMilestoneDispute(agreementId, 1, "ipfs://reason");

        FreelanceEscrow.AgreementMilestone memory milestone = escrow.getMilestone(agreementId, 1);
        assertEq(uint8(milestone.status), uint8(FreelanceEscrow.MilestoneStatus.Disputed));
        assertEq(milestone.reasonURI, "ipfs://reason");
    }

    function testClientCanRaiseDisputeForSubmittedMilestone() public {
        uint256 agreementId = _createDefaultAgreement();
        _fund(agreementId);
        _submit(agreementId, 1);

        vm.prank(client);
        escrow.raiseMilestoneDispute(agreementId, 1, "ipfs://client-reason");

        FreelanceEscrow.AgreementMilestone memory milestone = escrow.getMilestone(agreementId, 1);
        assertEq(uint8(milestone.status), uint8(FreelanceEscrow.MilestoneStatus.Disputed));
        assertEq(milestone.reasonURI, "ipfs://client-reason");
    }

    function testDisputeRequiresConfiguredArbiter() public {
        vm.prank(client);
        uint256 agreementId = escrow.createAgreement(
            "Escrow API implementation",
            freelancer,
            address(0),
            6_750 * USDC,
            uint64(block.timestamp + 30 days),
            "ipfs://requirements",
            _defaultMilestones()
        );
        _fund(agreementId);

        vm.prank(client);
        vm.expectRevert(FreelanceEscrow.InvalidAddress.selector);
        escrow.raiseMilestoneDispute(agreementId, 1, "ipfs://reason");
    }

    function testResolveDisputeRequiresExactMilestoneSplit() public {
        uint256 agreementId = _createDefaultAgreement();
        _fund(agreementId);

        vm.prank(client);
        escrow.raiseMilestoneDispute(agreementId, 1, "ipfs://reason");

        vm.prank(arbiter);
        vm.expectRevert(FreelanceEscrow.InvalidResolutionAmounts.selector);
        escrow.resolveMilestoneDispute(agreementId, 1, 1_000 * USDC, 1_000 * USDC, "ipfs://resolution");

        vm.prank(arbiter);
        vm.expectRevert(FreelanceEscrow.InvalidResolutionAmounts.selector);
        escrow.resolveMilestoneDispute(agreementId, 1, 2_000 * USDC, 1_000 * USDC, "ipfs://resolution");

        vm.prank(arbiter);
        escrow.resolveMilestoneDispute(agreementId, 1, 1_500 * USDC, 750 * USDC, "ipfs://resolution");

        uint256 fee = (1_500 * USDC * FEE_BPS) / 10_000;
        assertEq(token.balanceOf(freelancer), 1_500 * USDC - fee);
        assertEq(token.balanceOf(feeRecipient), fee);
        assertEq(token.balanceOf(client), 20_000 * USDC - 6_750 * USDC + 750 * USDC);

        FreelanceEscrow.AgreementMilestone memory milestone = escrow.getMilestone(agreementId, 1);
        assertEq(uint8(milestone.status), uint8(FreelanceEscrow.MilestoneStatus.Resolved));
        assertEq(milestone.paidGrossAmount, 1_500 * USDC);
        assertEq(milestone.refundedAmount, 750 * USDC);
    }

    function testOnlyAssignedArbiterCanResolveDispute() public {
        uint256 agreementId = _createDefaultAgreement();
        _fund(agreementId);

        vm.prank(client);
        escrow.raiseMilestoneDispute(agreementId, 1, "ipfs://reason");

        vm.prank(client);
        vm.expectRevert(FreelanceEscrow.Unauthorized.selector);
        escrow.resolveMilestoneDispute(agreementId, 1, 1_000 * USDC, 1_250 * USDC, "ipfs://resolution");

        vm.prank(freelancer);
        vm.expectRevert(FreelanceEscrow.Unauthorized.selector);
        escrow.resolveMilestoneDispute(agreementId, 1, 1_000 * USDC, 1_250 * USDC, "ipfs://resolution");

        vm.prank(other);
        vm.expectRevert(FreelanceEscrow.Unauthorized.selector);
        escrow.resolveMilestoneDispute(agreementId, 1, 1_000 * USDC, 1_250 * USDC, "ipfs://resolution");
    }

    function testArbiterCannotResolveNonDisputedMilestone() public {
        uint256 agreementId = _createDefaultAgreement();
        _fund(agreementId);

        vm.prank(arbiter);
        vm.expectRevert(FreelanceEscrow.InvalidStatus.selector);
        escrow.resolveMilestoneDispute(agreementId, 1, 1_000 * USDC, 1_250 * USDC, "ipfs://resolution");
    }

    function testFullRefundCollectsNoPlatformFee() public {
        uint256 agreementId = _createDefaultAgreement();
        _fund(agreementId);

        vm.prank(client);
        escrow.raiseMilestoneDispute(agreementId, 1, "ipfs://reason");

        vm.prank(arbiter);
        escrow.resolveMilestoneDispute(agreementId, 1, 0, 2_250 * USDC, "ipfs://resolution");

        assertEq(token.balanceOf(freelancer), 0);
        assertEq(token.balanceOf(feeRecipient), 0);
        assertEq(token.balanceOf(client), 20_000 * USDC - 6_750 * USDC + 2_250 * USDC);
    }

    function testClientCanClaimOverduePendingMilestoneRefund() public {
        uint256 agreementId = _createDefaultAgreement();
        _fund(agreementId);

        vm.warp(block.timestamp + 7 days + 1);

        vm.prank(client);
        escrow.claimOverdueMilestoneRefund(agreementId, 1);

        FreelanceEscrow.AgreementMilestone memory milestone = escrow.getMilestone(agreementId, 1);
        assertEq(uint8(milestone.status), uint8(FreelanceEscrow.MilestoneStatus.Resolved));
        assertEq(milestone.paidGrossAmount, 0);
        assertEq(milestone.refundedAmount, 2_250 * USDC);

        FreelanceEscrow.Agreement memory agreement = escrow.getAgreement(agreementId);
        assertEq(uint8(agreement.status), uint8(FreelanceEscrow.Status.Funded));
        assertEq(agreement.refundedAmount, 2_250 * USDC);
        assertEq(token.balanceOf(client), 20_000 * USDC - 6_750 * USDC + 2_250 * USDC);
        assertEq(token.balanceOf(freelancer), 0);
        assertEq(token.balanceOf(feeRecipient), 0);
    }

    function testOverdueRefundRequiresClientFundedPendingAndPastDueDate() public {
        uint256 agreementId = _createDefaultAgreement();

        vm.prank(client);
        vm.expectRevert(FreelanceEscrow.InvalidStatus.selector);
        escrow.claimOverdueMilestoneRefund(agreementId, 1);

        _fund(agreementId);

        vm.prank(other);
        vm.expectRevert(FreelanceEscrow.Unauthorized.selector);
        escrow.claimOverdueMilestoneRefund(agreementId, 1);

        vm.prank(client);
        vm.expectRevert(FreelanceEscrow.MilestoneNotOverdue.selector);
        escrow.claimOverdueMilestoneRefund(agreementId, 1);

        _submit(agreementId, 1);
        vm.warp(block.timestamp + 7 days + 1);

        vm.prank(client);
        vm.expectRevert(FreelanceEscrow.InvalidStatus.selector);
        escrow.claimOverdueMilestoneRefund(agreementId, 1);
    }

    function testOverdueRefundCanCompleteAgreement() public {
        uint256 agreementId = _createDefaultAgreement();
        _fund(agreementId);

        vm.warp(block.timestamp + 21 days + 1);
        for (uint256 milestoneId = 1; milestoneId <= 3; milestoneId++) {
            vm.prank(client);
            escrow.claimOverdueMilestoneRefund(agreementId, milestoneId);
        }

        FreelanceEscrow.Agreement memory agreement = escrow.getAgreement(agreementId);
        assertEq(uint8(agreement.status), uint8(FreelanceEscrow.Status.Completed));
        assertEq(agreement.refundedAmount, 6_750 * USDC);
        assertEq(token.balanceOf(client), 20_000 * USDC);
        assertEq(token.balanceOf(address(escrow)), 0);
    }

    function testCancelOnlyBeforeFundingByClient() public {
        uint256 agreementId = _createDefaultAgreement();

        vm.prank(other);
        vm.expectRevert(FreelanceEscrow.Unauthorized.selector);
        escrow.cancelAgreement(agreementId);

        vm.prank(client);
        escrow.cancelAgreement(agreementId);

        FreelanceEscrow.Agreement memory agreement = escrow.getAgreement(agreementId);
        assertEq(uint8(agreement.status), uint8(FreelanceEscrow.Status.Cancelled));
    }

    function _createDefaultAgreement() private returns (uint256 agreementId) {
        vm.prank(client);
        agreementId = escrow.createAgreement(
            "Escrow API implementation",
            freelancer,
            arbiter,
            6_750 * USDC,
            uint64(block.timestamp + 30 days),
            "ipfs://requirements",
            _defaultMilestones()
        );
    }

    function _defaultMilestones() private view returns (FreelanceEscrow.MilestoneInput[] memory milestones) {
        milestones = new FreelanceEscrow.MilestoneInput[](3);
        milestones[0] = FreelanceEscrow.MilestoneInput({
            title: "Architecture review",
            acceptanceCriteria: "Lifecycle, fee, and role notes accepted",
            amount: 2_250 * USDC,
            dueDate: uint64(block.timestamp + 7 days)
        });
        milestones[1] = FreelanceEscrow.MilestoneInput({
            title: "Security pass",
            acceptanceCriteria: "Issue report and recommended patches accepted",
            amount: 2_250 * USDC,
            dueDate: uint64(block.timestamp + 14 days)
        });
        milestones[2] = FreelanceEscrow.MilestoneInput({
            title: "Test review",
            acceptanceCriteria: "Normal, dispute, refund, and cancel tests reviewed",
            amount: 2_250 * USDC,
            dueDate: uint64(block.timestamp + 21 days)
        });
    }

    function _fund(uint256 agreementId) private {
        vm.prank(client);
        token.approve(address(escrow), 6_750 * USDC);
        vm.prank(client);
        escrow.fundAgreement(agreementId);
    }

    function _submit(uint256 agreementId, uint256 milestoneId) private {
        vm.prank(freelancer);
        escrow.submitMilestone(agreementId, milestoneId, "ipfs://submission");
    }
}
