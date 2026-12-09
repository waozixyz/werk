import type {
  DocumentStorage,
  DocumentWrite
} from "../../../../modules/storage/documents";

const settingPrefix = ".kryon_pass_";
const settings = [
  "auto_copy",
  "clear_after_seconds",
  "show_fingerprint",
  "length",
  "counter",
  "lower",
  "upper",
  "digits",
  "symbols",
  "exclude",
  "theme_source",
  "theme_mode",
  "theme_id",
  "theme_style",
  "style_pack"
];
const files = settings.map((key) => settingPrefix + key + ".txt");
files.push("profiles.tsv", "settings.cfg");

export interface LegacyPassRead {
  ok: boolean;
  missing: boolean;
  text: string;
}

function setting(legacy: (name: string) => LegacyPassRead, key: string): number {
  const result = legacy(settingPrefix + key + ".txt");
  if (!result.ok) {
    return -2;
  }
  const text = result.text;
  if (result.missing || text.length === 0 || text.length > 9) {
    return -1;
  }
  let number = 0;
  for (let i = 0; i < text.length; i++) {
    const digit = text.charCodeAt(i) - 48;
    if (digit < 0 || digit > 9) {
      return -1;
    }
    number = number * 10 + digit;
  }
  return number;
}

export function legacyTheme(
  legacy: (name: string) => LegacyPassRead
): string | undefined {
  const mode = setting(legacy, "theme_mode");
  if (mode < -1) {
    return undefined;
  }
  if (mode < 0) {
    return "";
  }
  const accent = setting(legacy, "theme_id");
  const style = setting(legacy, "theme_style");
  if (accent < -1 || style < -1) {
    return undefined;
  }
  let text = mode <= 99 ? "theme_mode=" + mode + "\n" : "";
  if (accent >= 0 && accent <= 99) {
    text += "accent=" + accent + "\n";
  }
  return text + "material=" + (style === 1 ? 0 : 1) + "\n";
}

// Advance only on durable writes. Each copy is create-only so an interrupted
// migration can resume and an existing Werkzeug tool document always wins.
export function passMigration(
  legacy: (name: string) => LegacyPassRead,
  pass: DocumentStorage,
  profile: DocumentStorage
): () => string {
  const marker = ".tao-pass-migrated";
  let index = 0;
  let started = false;
  let write: DocumentWrite | undefined;
  let status = "pending";
  return () => {
    if (status !== "pending") {
      return status;
    }
    if (pass.failed() || profile.failed()) {
      status = "failed";
      return status;
    }
    if (!pass.ready() || !profile.ready()) {
      return status;
    }
    if (!started) {
      const previous = pass.read(marker);
      if (!previous.ok || !previous.missing) {
        status = previous.ok ? "done" : "failed";
        return status;
      }
      started = true;
    }
    if (write !== undefined) {
      if (write.done() || write.conflict()) {
        index++;
        write = undefined;
      } else if (write.failed()) {
        status = "failed";
        return status;
      } else {
        return status;
      }
    }
    while (index < files.length) {
      const name = files[index];
      const source = legacy(name);
      if (!source.ok) {
        status = "failed";
        return status;
      }
      if (!source.missing) {
        write = pass.writeIf(name, source.text, { missing: true });
        if (write === undefined) {
          status = "failed";
        }
        return status;
      }
      index++;
    }
    if (index === files.length) {
      const theme = legacyTheme(legacy);
      if (theme === undefined) {
        status = "failed";
        return status;
      }
      if (theme !== "") {
        write = profile.writeIf("settings.txt", theme, { missing: true });
        if (write === undefined) {
          status = "failed";
        }
        return status;
      }
      index++;
    }
    if (index === files.length + 1) {
      write = pass.writeIf(marker, "1\n", { missing: true });
      if (write === undefined) {
        status = "failed";
      }
    } else {
      status = "done";
    }
    return status;
  };
}
