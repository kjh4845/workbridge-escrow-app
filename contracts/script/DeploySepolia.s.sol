// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script} from "forge-std/Script.sol";
import {console2} from "forge-std/console2.sol";
import {MockUSDC} from "../src/MockUSDC.sol";
import {FreelanceEscrow} from "../src/FreelanceEscrow.sol";

contract DeploySepolia is Script {
    function run() external returns (MockUSDC mockUSDC, FreelanceEscrow escrow) {
        uint256 deployerPrivateKey = vm.envUint("PRIVATE_KEY");
        address feeRecipient = vm.envAddress("FEE_RECIPIENT");
        uint256 feeBpsValue = vm.envOr("FEE_BPS", uint256(250));
        require(feeBpsValue <= type(uint16).max, "FEE_BPS_TOO_LARGE");
        // casting to uint16 is safe because feeBpsValue is bounded above.
        // forge-lint: disable-next-line(unsafe-typecast)
        uint16 feeBps = uint16(feeBpsValue);

        vm.startBroadcast(deployerPrivateKey);
        mockUSDC = new MockUSDC();
        escrow = new FreelanceEscrow(mockUSDC, feeRecipient, feeBps);
        vm.stopBroadcast();

        console2.log("MockUSDC:", address(mockUSDC));
        console2.log("FreelanceEscrow:", address(escrow));
        console2.log("Fee recipient:", feeRecipient);
        console2.log("Fee bps:", feeBps);
    }
}
