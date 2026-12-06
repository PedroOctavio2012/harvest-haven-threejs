import process from "node:process";
import { SIM_VERSION, createDemoScenario, createSimulation } from "../src/engine/octo-vet-engine.mjs";

console.log("OCTO VET ENVIRONMENT CHECK");
console.log(`Node.js: ${process.version}`);
console.log(`Engine: ${SIM_VERSION}`);
const sim = createSimulation(createDemoScenario({ config: { randomDelayChance: 0 } }));
sim.run(60);
const diagnostics = sim.getDiagnostics();
console.log(`Herd: ${sim.getOperationalReport().herdSize}`);
console.log(`Clock: ${sim.getTime().label}`);
console.log(`Invariants: ${diagnostics.ok ? "PASS" : "FAIL"}`);
if (!diagnostics.ok) {
  console.error(diagnostics.issues);
  process.exitCode = 1;
}
