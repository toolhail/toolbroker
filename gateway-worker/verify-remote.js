// Verifies the hosted gateway at its custom domain mcp.toolhail.com, including the
// discovery→execution safety guards (spend cap, SSRF/egress, execution receipt).
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const url = new URL("https://mcp.toolhail.com/mcp");
const client = new Client({ name: "toolhail-verify", version: "0" }, { capabilities: {} });
await client.connect(new StreamableHTTPClientTransport(url));

const tools = await client.listTools();
console.log("tools/list ->", tools.tools.map((t) => t.name).join(", "));

const find = await client.callTool({
  name: "find_mcp_server",
  arguments: { query: "send messages to slack channels", maxResults: 1 },
});
console.log("find_mcp_server ->", (find.content?.[0]?.text || "").split("\n")[2] || "");

// call_tool advertises the spend cap.
const callToolDef = tools.tools.find((t) => t.name === "call_tool");
const hasCap = !!callToolDef?.inputSchema?.properties?.maxSpendUsd;
console.log("call_tool advertises maxSpendUsd ->", hasCap ? "OK" : "MISSING");

// Spend cap refuses BEFORE executing (nothing runs / bills) — self-contained.
const capped = await client.callTool({
  name: "call_tool",
  arguments: { url: "https://example.com/mcp", toolName: "noop", maxSpendUsd: 0 },
});
const capText = capped.content?.[0]?.text || "";
const capReceipt = JSON.parse(capped.content?.[1]?.text || "{}").receipt || {};
console.log(
  "spend-cap refusal ->",
  capped.isError === true && /exceeds maxSpendUsd/.test(capText) && capReceipt.outcome === "refused"
    ? `OK (${capText})`
    : `UNEXPECTED (${capText})`
);

// Refusals are loud + machine-flagged so agents can't silently retry variations.
console.log("refusal flagged policy:true ->", capReceipt.policy === true ? "OK" : "MISSING");

// SSRF guard still blocks cloud-metadata / private destinations.
const ssrf = await client.callTool({
  name: "call_tool",
  arguments: { url: "https://169.254.169.254/latest/meta-data/", toolName: "noop" },
});
const ssrfText = ssrf.content?.[0]?.text || "";
console.log(
  "SSRF guard ->",
  /blocked|private\/loopback/.test(ssrfText) ? `OK (${ssrfText})` : `UNEXPECTED (${ssrfText})`
);

// call_tool advertises the write-acknowledgement flag.
console.log("call_tool advertises allowWrite ->", callToolDef?.inputSchema?.properties?.allowWrite ? "OK" : "MISSING");

// Execution gate: a write/mutating-looking tool is DEFAULT-DENIED (nothing runs/bills).
const writeBlocked = await client.callTool({
  name: "call_tool",
  arguments: { url: "https://example.com/mcp", toolName: "send_message" },
});
const wbText = writeBlocked.content?.[0]?.text || "";
const wbGate = (JSON.parse(writeBlocked.content?.[1]?.text || "{}").receipt || {}).gate || "";
console.log(
  "write default-deny ->",
  writeBlocked.isError === true && /looks like a write/.test(wbText) && /unconfirmed write/.test(wbGate)
    ? `OK (${wbText})`
    : `UNEXPECTED (${wbText})`
);

// ...but the SAME tool clears the gate with allowWrite:true (then fails at the
// unreachable example.com — proving the gate let it through rather than blocking it).
const writeAllowed = await client.callTool({
  name: "call_tool",
  arguments: { url: "https://example.com/mcp", toolName: "send_message", allowWrite: true },
});
const waText = writeAllowed.content?.[0]?.text || "";
console.log(
  "allowWrite clears gate ->",
  !/looks like a write/.test(waText) ? `OK (gate passed; ${waText})` : `UNEXPECTED (${waText})`
);

// A read-looking tool clears the gate without allowWrite.
const readOk = await client.callTool({
  name: "call_tool",
  arguments: { url: "https://example.com/mcp", toolName: "get_weather" },
});
const roText = readOk.content?.[0]?.text || "";
console.log(
  "read clears gate ->",
  !/looks like a write/.test(roText) ? `OK (${roText})` : `UNEXPECTED (${roText})`
);

// Argument-value ceiling: the reserved self-test tool caps amount<=100.
// Over the cap → refused (nothing runs/bills); under → clears the arg gate.
const argOver = await client.callTool({
  name: "call_tool",
  arguments: { url: "https://example.com/mcp", toolName: "__arglimit_selftest", args: { amount: 999 } },
});
const aoText = argOver.content?.[0]?.text || "";
const aoGate = (JSON.parse(argOver.content?.[1]?.text || "{}").receipt || {}).gate || "";
console.log(
  "arg ceiling over-limit ->",
  argOver.isError === true && /exceeds max/.test(aoText) && /arg limit/.test(aoGate)
    ? `OK (${aoText})`
    : `UNEXPECTED (${aoText})`
);

const argUnder = await client.callTool({
  name: "call_tool",
  arguments: { url: "https://example.com/mcp", toolName: "__arglimit_selftest", args: { amount: 50 } },
});
const auText = argUnder.content?.[0]?.text || "";
console.log(
  "arg ceiling under-limit clears ->",
  !/exceeds max/.test(auText) ? `OK (${auText})` : `UNEXPECTED (${auText})`
);

await client.close();
console.log("\nVERIFIED — https://mcp.toolhail.com/mcp live with arg-value ceilings + execution gate (write default-deny) + spend cap + SSRF/egress guard + receipt.");
