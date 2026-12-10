import { service } from "ziran";
import { byteLength } from "ziran/text/utf8";

const secrets = service("device-secret");
const alias = "pass_master_ziran";
const file = ".pass-master";

export function passDevice(request: Record<string, unknown>): string | undefined {
  const command = request.command;
  if (command === "master-status") {
    return secrets(JSON.stringify({ op: "status", alias, file }));
  }
  if (command === "master-forget") {
    return secrets(JSON.stringify({ op: "forget", alias, file }));
  }
  if (command === "master-poll") {
    return secrets(JSON.stringify({ op: "poll" }));
  }
  const saving = command === "master-save";
  if (!saving && command !== "master-unlock") {
    return undefined;
  }
  const value = saving ? request.value : "";
  if (
    typeof value !== "string" ||
    byteLength(value) >= 1024 ||
    value.includes("\0") ||
    (saving && value === "")
  ) {
    return undefined;
  }
  return secrets(
    JSON.stringify({
      op: saving ? "save" : "unlock",
      alias,
      file,
      value,
      title: "Werkzeug",
      reason: "Unlock your saved master password"
    })
  );
}

export function cancelPassDevice(): void {
  secrets(JSON.stringify({ op: "cancel" }));
}
