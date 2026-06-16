// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {MockUSDC} from "../src/MockUSDC.sol";

contract MockUSDCTest is Test {
    MockUSDC private token;
    address private alice = address(0xA11CE);
    address private bob = address(0xB0B);

    function setUp() public {
        token = new MockUSDC();
    }

    function testMetadataUsesUsdcLikeDecimals() public view {
        assertEq(token.name(), "Mock USDC");
        assertEq(token.symbol(), "mUSDC");
        assertEq(token.decimals(), 6);
    }

    function testMintIncreasesBalance() public {
        token.mint(alice, 1_000_000);

        assertEq(token.balanceOf(alice), 1_000_000);
    }

    function testTransferWorksAfterMint() public {
        token.mint(alice, 1_000_000);

        vm.prank(alice);
        assertTrue(token.transfer(bob, 400_000));

        assertEq(token.balanceOf(alice), 600_000);
        assertEq(token.balanceOf(bob), 400_000);
    }
}
