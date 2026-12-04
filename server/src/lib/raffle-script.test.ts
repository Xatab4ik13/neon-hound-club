import assert from "node:assert/strict";
import { pickScriptedUserId } from "./raffle-script.js";

const list = ["moto-winner", "helmet-1", "helmet-2"];
// каждый слот отдаёт своего заранее заданного победителя
assert.equal(pickScriptedUserId(list, 0), "moto-winner");
assert.equal(pickScriptedUserId(list, 2), "helmet-2");
// перекрут того же слота даёт того же человека
assert.equal(pickScriptedUserId(list, 1), pickScriptedUserId(list, 1));
// незаполненный слот — null, а не случайный
assert.equal(pickScriptedUserId(list, 3), null);
console.log("raffle-script ok");
