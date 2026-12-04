import { test } from "node:test";
import { strict as assert } from "node:assert";
import { raffleScriptNicks } from "./raffle-script-slots";

test("selected winners retain their prize slot order", () => {
  assert.deepEqual(raffleScriptNicks(["Winner1", "Winner2", ""]), ["Winner1", "Winner2"]);
});
test("an empty interior slot cannot move a later winner into another slot", () => {
  assert.equal(raffleScriptNicks(["", "Winner2"]), null);
});
test("clearing every slot allows removal of the configured list", () => {
  assert.deepEqual(raffleScriptNicks(["", ""]), []);
});