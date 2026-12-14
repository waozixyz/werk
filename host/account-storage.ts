import type {
  DocumentVersion,
  DocumentWrite,
  RemovableDocuments
} from "ziran/storage/documents";
import type { LocalKey } from "./local-key";
import { isLocalSeal } from "./local-seal";
import { protectedRecords } from "./record-store";

export const accountFile = "account.key";
export const meshDeviceFile = "mesh-device.json";

const unreadable: { ok: boolean; missing: boolean; text: string } = {
  ok: false,
  missing: false,
  text: ""
};
const changed: DocumentWrite = {
  done: () => false,
  failed: () => false,
  conflict: () => true
};

export function accountStorage(
  documents: RemovableDocuments,
  key: LocalKey
): RemovableDocuments {
  const account = protectedRecords("account/recovery", key.get);
  const meshDevice = protectedRecords("account/mesh-device", key.get);

  // Entity polls for account changes while a tool is open. Read the file on
  // every poll, but open an unchanged selection only once per local key.
  let selection: { wire: string; local: number[]; text: string } | undefined;

  function protectedDocument(name: string) {
    return name === accountFile
      ? account
      : name === meshDeviceFile
        ? meshDevice
        : undefined;
  }

  function read(name: string): { ok: boolean; missing: boolean; text: string } {
    const saved = documents.read(name);
    const codec = protectedDocument(name);
    if (name === accountFile) {
      if (
        saved.ok &&
        !saved.missing &&
        selection !== undefined &&
        selection.wire === saved.text &&
        selection.local === key.get(false)
      ) {
        return { ok: true, missing: false, text: selection.text };
      }
      selection = undefined;
    }
    if (codec === undefined || !saved.ok || saved.missing) {
      return saved;
    }
    const decoded = isLocalSeal(saved.text) ? codec.open(saved.text) : undefined;
    if (decoded === undefined) {
      return unreadable;
    }
    if (name === accountFile) {
      const local = key.get(false);
      if (local !== undefined) {
        selection = { wire: saved.text, local, text: decoded };
      }
    }
    return { ok: true, missing: false, text: decoded };
  }

  function expectedWire(
    name: string,
    expected: DocumentVersion
  ): DocumentVersion | null | undefined {
    if (name === accountFile) {
      selection = undefined;
    }
    const codec = protectedDocument(name);
    const saved = documents.read(name);
    if (!saved.ok) {
      return undefined;
    }
    if (saved.missing) {
      return expected.missing === true ? { missing: true } : null;
    }
    const decoded =
      codec !== undefined && isLocalSeal(saved.text)
        ? codec.open(saved.text)
        : undefined;
    if (decoded === undefined) {
      return undefined;
    }
    return expected.text === decoded ? { text: saved.text } : null;
  }

  function writeIf(
    name: string,
    text: string,
    expected: DocumentVersion
  ): DocumentWrite | undefined {
    const codec = protectedDocument(name);
    if (codec === undefined) {
      return documents.writeIf(name, text, expected);
    }
    const wire = expectedWire(name, expected);
    if (wire === null) {
      return changed;
    }
    if (wire === undefined) {
      return undefined;
    }
    const version = wire;
    const seal = codec.seal;
    let write: DocumentWrite | undefined;
    let error = false;
    function poll() {
      if (write !== undefined || error) {
        return;
      }
      const sealed = seal(text);
      if (sealed === undefined) {
        error = key.state() !== "pending";
      } else {
        write = documents.writeIf(name, sealed, version);
        error = write === undefined;
      }
    }
    return {
      done: () => {
        poll();
        return write !== undefined && write.done();
      },
      failed: () => {
        poll();
        return error || (write !== undefined && write.failed());
      },
      conflict: () => {
        poll();
        return write !== undefined && write.conflict();
      }
    };
  }

  function removeIf(
    name: string,
    expected: DocumentVersion
  ): DocumentWrite | undefined {
    if (protectedDocument(name) === undefined) {
      return documents.removeIf(name, expected);
    }
    const wire = expectedWire(name, expected);
    return wire === null
      ? changed
      : wire === undefined
        ? undefined
        : documents.removeIf(name, wire);
  }

  function write(name: string, text: string) {
    if (protectedDocument(name) === undefined) {
      return documents.write(name, text);
    }
    const saved = read(name);
    return saved.ok ? writeIf(name, text, saved) : undefined;
  }

  function remove(name: string) {
    if (protectedDocument(name) === undefined) {
      return documents.remove(name);
    }
    const saved = read(name);
    return saved.ok ? removeIf(name, saved) : undefined;
  }

  return {
    ready: documents.ready,
    failed: documents.failed,
    read,
    write,
    writeIf,
    remove,
    removeIf
  };
}
