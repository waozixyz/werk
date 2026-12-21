import { Snackbar } from "ziran/mui/snackbar";
import { createRoot } from "react";
import {
  Box,
  Typography,
  InputBase,
  Checkbox,
  ButtonBase,
  Button,
  Tabs,
  Tab
} from "@mui/material";
import { parseJson, signal } from "ziran";
import { focus } from "ziran";
import { service } from "ziran";
import { modes } from "ziran/app/protocol";
import { isObject } from "ziran/json/json";
import { documentClient } from "ziran/storage/client";
import type { DocumentVersion, DocumentWrite } from "ziran/storage/client";
import { byteLength } from "ziran/text/utf8";
import { generate, fingerprint } from "./generate";
import type { GenerationResult } from "./generate";
import type { PassOptions } from "./recipe";
import {
  clamp,
  profileError,
  profileLimit,
  readProfiles,
  readSettings,
  writeProfiles,
  writeSettings
} from "./store";
import type { Profile, Settings } from "./store";
import artwork from "../../assets/tools/pass.webp";
import "../modes.css";
import "./pass.css";

const documents = documentClient("", service("storage"));
const actions = service("pass-actions");
const tab = signal("generate");
const site = signal("");
const login = signal("");
const master = signal("");
const profileName = signal("");
const rulesOpen = signal(false);
const revealed = signal(false);
const result = signal("");
const status = signal("");
const ready = signal(false);
const working = signal(false);
const settings = signal<Settings | undefined>(undefined);
const profiles = signal<Profile[]>([]);
const saved = signal(false);
const canSave = signal(false);
let workingGeneration:
  { frame: () => GenerationResult; cancel: () => void } | undefined;
let settingsWrites: DocumentWrite[] = [];
let profileWrite: DocumentWrite | undefined;
let profileSuccess = "";
let deviceJob = "";
let copyPending = false;
let loadProblem = "";

/** Loading retries every frame. Report each problem once. */
function loadFailed(problem: string): boolean {
  if (loadProblem === problem) {
    return false;
  }
  loadProblem = problem;
  status.value = problem;
  return true;
}

function request(
  command: string,
  value: string = "",
  seconds: number = 0
): Record<string, unknown> | undefined {
  const response = actions(JSON.stringify({ command, value, seconds }));
  if (response === undefined) {
    return undefined;
  }
  const parsed = parseJson(response);
  return parsed.ok && isObject(parsed.value) ? parsed.value : undefined;
}

function changeText(set: (text: string) => void, text: string, size: number): void {
  if (byteLength(text) < size && !text.includes("\0")) {
    set(text);
  }
}

function changeSettings(update: (settings: Settings) => void): void {
  const current = settings.value;
  if (current === undefined) {
    return;
  }
  const o = current.options;
  const next: Settings = {
    autoCopy: current.autoCopy,
    clearSeconds: current.clearSeconds,
    showFingerprint: current.showFingerprint,
    options: {
      length: o.length,
      counter: o.counter,
      lowercase: o.lowercase,
      uppercase: o.uppercase,
      digits: o.digits,
      symbols: o.symbols,
      exclude: o.exclude
    }
  };
  update(next);
  settings.value = next;
}

function copy(): void {
  if (result.value === "") {
    status.value = "Generate a password first";
    return;
  }
  const current = settings.value;
  const response = request(
    "copy",
    result.value,
    current === undefined ? 20 : current.clearSeconds
  );
  copyPending = response !== undefined && response.state === "pending";
  status.value = copyPending
    ? "Copying…"
    : response !== undefined && response.state === "done"
      ? "Copied"
      : "Clipboard is unavailable";
}

function begin(forSite: string, forLogin: string, options: PassOptions): void {
  if (!ready.value || workingGeneration !== undefined) {
    return;
  }
  const task = generate(forSite, forLogin, master.value, options);
  result.value = "";
  if (!task.ok) {
    status.value = task.error;
    return;
  }
  workingGeneration = task.generation;
  working.value = true;
  status.value = "Generating…";
}

function beginCurrent(): void {
  const current = settings.value;
  if (current !== undefined) {
    begin(site.value, login.value, current.options);
  }
}

function beginProfile(profile: Profile): void {
  const o = profile.options;
  const options = {
    length: o.length,
    counter: String(clamp(Number(o.counter), 0, 2147483647)),
    lowercase: o.lowercase,
    uppercase: o.uppercase,
    digits: o.digits,
    symbols: o.symbols,
    exclude: o.exclude
  };
  site.value = profile.site;
  login.value = profile.login;
  changeSettings((next) => (next.options = options));
  tab.value = "generate";
  begin(profile.site, profile.login, options);
}

function saveProfile(): void {
  const current = settings.value;
  if (current === undefined || profileWrite !== undefined) {
    return;
  }
  const candidate = {
    name: profileName.value,
    site: site.value,
    login: login.value,
    options: current.options
  };
  const error = profileError(candidate);
  if (error !== "") {
    status.value = error;
    return;
  }
  const source = readProfiles(documents);
  if (source === undefined) {
    status.value = "Could not read profiles";
    return;
  }
  let index = 0;
  while (
    index < source.profiles.length &&
    source.profiles[index].name !== candidate.name
  ) {
    index++;
  }
  if (index === profileLimit) {
    status.value = "Profile limit reached";
    return;
  }
  if (index < source.profiles.length) {
    source.profiles[index] = candidate;
  } else {
    source.profiles.push(candidate);
  }
  stageProfiles(source, "Profile saved");
}

function stageProfiles(
  source: { version: DocumentVersion; profiles: Profile[] },
  success: string
): void {
  profileWrite = writeProfiles(documents, source.profiles, source.version);
  profileSuccess = success;
  status.value =
    profileWrite === undefined ? "Could not save profiles" : "Saving profiles…";
}

function removeProfile(profile: Profile): void {
  if (profileWrite !== undefined) {
    return;
  }
  const source = readProfiles(documents);
  if (source === undefined) {
    status.value = "Could not read profiles";
    return;
  }
  let at = -1;
  for (let index = 0; index < source.profiles.length; index++) {
    const existing = source.profiles[index];
    if (
      existing.name === profile.name &&
      existing.site === profile.site &&
      existing.login === profile.login
    ) {
      at = index;
      break;
    }
  }
  if (at < 0) {
    status.value = "Profile not found";
    return;
  }
  const updated: Profile[] = [];
  for (let index = 0; index < source.profiles.length; index++) {
    if (index !== at) {
      updated.push(source.profiles[index]);
    }
  }
  source.profiles = updated;
  stageProfiles(source, "Profile deleted");
}

function saveDefaults(): void {
  const current = settings.value;
  if (current !== undefined && settingsWrites.length === 0) {
    settingsWrites = writeSettings(documents, current);
    status.value = "Saving settings…";
  }
}

function updateMachineState(response: Record<string, unknown> | undefined): void {
  saved.value = response !== undefined && response.saved === true;
  canSave.value = response !== undefined && response.available === true;
}

function machineState(): void {
  const response = request("master-status");
  if (response !== undefined && response.state === "pending") {
    deviceJob = "master-status";
  } else {
    updateMachineState(response);
  }
}

function masterCommand(command: string): void {
  if (deviceJob !== "") {
    return;
  }
  if (command === "master-save" && master.value === "") {
    status.value = "Enter master password first";
    return;
  }
  const response = request(command, command === "master-save" ? master.value : "");
  if (
    response === undefined ||
    response.state === "error" ||
    response.state === "unavailable"
  ) {
    status.value = "Secure master failed";
  } else if (response.state === "pending") {
    deviceJob = command;
    status.value =
      command === "master-unlock"
        ? "Unlock requested"
        : command === "master-forget"
          ? "Removing saved master"
          : "Saving master";
  } else if (command === "master-forget") {
    master.value = "";
    machineState();
    status.value = "Saved master forgotten";
  }
}

function frame(): boolean {
  let changed = false;
  if (!ready.value) {
    if (documents.failed()) {
      return loadFailed("Could not open Pass data");
    }
    if (!documents.ready()) {
      return false;
    }
    const current = readSettings(documents);
    const loaded = readProfiles(documents);
    if (current === undefined || loaded === undefined) {
      return loadFailed("Could not read Pass data");
    }
    settings.value = current;
    profiles.value = loaded.profiles;
    machineState();
    ready.value = true;
    status.value = "";
    return true;
  }
  if (workingGeneration !== undefined) {
    const next = workingGeneration.frame();
    if (next.state !== "pending") {
      workingGeneration = undefined;
      working.value = false;
      if (next.state === "done") {
        result.value = next.password;
        status.value = "Password generated locally";
        const current = settings.value;
        if (current !== undefined && current.autoCopy) {
          copy();
        }
        focus("pass-result");
      } else if (next.state === "error") {
        status.value = next.error;
      }
      changed = true;
    }
  }
  if (settingsWrites.length !== 0) {
    let pending = false;
    let failed = false;
    for (let i = 0; i < settingsWrites.length; i++) {
      const write = settingsWrites[i];
      if (write.failed() || write.conflict()) {
        failed = true;
      } else if (!write.done()) {
        pending = true;
      }
    }
    if (!pending) {
      settingsWrites = [];
      status.value = failed ? "Could not save settings" : "Settings saved";
      changed = true;
    }
  }
  if (profileWrite !== undefined) {
    const completed = profileWrite.done();
    const conflict = profileWrite.conflict();
    if (completed || conflict || profileWrite.failed()) {
      profileWrite = undefined;
      const latest = readProfiles(documents);
      if (latest !== undefined) {
        profiles.value = latest.profiles;
      }
      status.value = completed
        ? profileSuccess
        : conflict
          ? "Profiles changed. Try again."
          : "Could not save profiles";
      changed = true;
    }
  }
  if (copyPending) {
    const response = request("copy-status");
    if (response === undefined || response.state !== "pending") {
      copyPending = false;
      status.value =
        response !== undefined && response.state === "done"
          ? "Copied"
          : "Clipboard is unavailable";
      changed = true;
    }
  }
  if (deviceJob !== "") {
    const response = request("master-poll");
    if (response === undefined || response.state !== "pending") {
      const completed = deviceJob;
      deviceJob = "";
      if (completed === "master-status") {
        updateMachineState(response);
      } else {
        if (response === undefined || response.state !== "done") {
          status.value = "Secure master failed or cancelled";
        } else if (completed === "master-unlock") {
          if (typeof response.value === "string") {
            master.value = response.value;
            status.value = "Master unlocked";
          } else {
            status.value = "Secure master returned no password";
          }
        } else if (completed === "master-forget") {
          master.value = "";
          status.value = "Saved master forgotten";
        } else {
          status.value = "Master password saved";
        }
        machineState();
      }
      changed = true;
    }
  }
  return changed;
}

interface FieldProps {
  label: string;
  id: string;
  value: string;
  change: (text: string) => void;
  password?: boolean;
  placeholder?: string;
}

function Field(props: FieldProps) {
  return (
    <label className="pass-field" htmlFor={props.id}>
      <span className="pass-label">{props.label}</span>
      <InputBase
        id={props.id}
        type={props.password ? "password" : "text"}
        placeholder={props.placeholder}
        autoComplete="off"
        inputProps={{ spellCheck: false }}
        value={props.value}
        onChange={(event) => props.change(event.target.value)}
      />
    </label>
  );
}

interface CheckProps {
  id: string;
  label: string;
  checked: boolean;
  change: (value: boolean) => void;
}

function Check(props: CheckProps) {
  return (
    <label className="pass-check" htmlFor={props.id}>
      <Checkbox
        id={props.id}
        checked={props.checked}
        onChange={(_, checked) => props.change(checked)}
      />
      <span>{props.label}</span>
    </label>
  );
}

interface IntegerProps {
  id: string;
  label: string;
  value: number;
  minimum: number;
  maximum: number;
  change: (value: number) => void;
}

function Integer(props: IntegerProps) {
  function update(text: string) {
    const number = Number(text);
    if (Math.floor(number) === number && text !== "") {
      props.change(clamp(number, props.minimum, props.maximum));
    }
  }
  return (
    <label className="pass-field" htmlFor={props.id}>
      <span className="pass-label">{props.label}</span>
      <span className="pass-row pass-stepper">
        <ButtonBase
          type="button"
          aria-label={"Decrease " + props.label}
          disabled={props.value <= props.minimum}
          onClick={() => update(String(props.value - 1))}
        >
          −
        </ButtonBase>
        <InputBase
          id={props.id}
          type="number"
          inputProps={{ min: props.minimum, max: props.maximum }}
          value={props.value}
          onChange={(event) => update(event.target.value)}
        />
        <ButtonBase
          type="button"
          aria-label={"Increase " + props.label}
          disabled={props.value >= props.maximum}
          onClick={() => update(String(props.value + 1))}
        >
          +
        </ButtonBase>
      </span>
    </label>
  );
}

function Master() {
  const current = settings.value;
  const visible =
    current !== undefined && current.showFingerprint && master.value !== "";
  return (
    <section className="pass-stack">
      <div className="pass-row">
        <Field
          id="pass-master"
          label="Master password"
          value={master.value}
          password={!revealed.value}
          change={(value) => changeText((text) => (master.value = text), value, 1024)}
        />
        <ButtonBase
          type="button"
          className="pass-reveal"
          aria-pressed={revealed.value}
          onClick={() => {
            revealed.value = !revealed.value;
          }}
        >
          {revealed.value ? "Hide" : "Show"}
        </ButtonBase>
      </div>
      <p className="pass-fingerprint" id="pass-fingerprint" when={visible}>
        {visible ? fingerprint(master.value) : ""}
      </p>
      {saved.value ? (
        <ButtonBase
          type="button"
          disabled={deviceJob !== ""}
          onClick={() => masterCommand("master-unlock")}
        >
          Unlock master password
        </ButtonBase>
      ) : null}
    </section>
  );
}

function Options() {
  const current = settings.value;
  if (current === undefined) {
    return null;
  }
  const options = current.options;
  return (
    <section className="pass-stack">
      <div className="pass-row">
        <Integer
          id="pass-length"
          label="Length"
          value={options.length}
          minimum={5}
          maximum={35}
          change={(value) => changeSettings((next) => (next.options.length = value))}
        />
        <Integer
          id="pass-counter"
          label="Counter"
          value={Number(options.counter)}
          minimum={1}
          maximum={999999}
          change={(value) =>
            changeSettings((next) => (next.options.counter = String(value)))
          }
        />
      </div>
      <div className="pass-checks">
        <Check
          id="pass-lower"
          label="a–z"
          checked={options.lowercase}
          change={(value) => changeSettings((next) => (next.options.lowercase = value))}
        />
        <Check
          id="pass-upper"
          label="A–Z"
          checked={options.uppercase}
          change={(value) => changeSettings((next) => (next.options.uppercase = value))}
        />
        <Check
          id="pass-digits"
          label="0–9"
          checked={options.digits}
          change={(value) => changeSettings((next) => (next.options.digits = value))}
        />
        <Check
          id="pass-symbols"
          label="Symbols"
          checked={options.symbols}
          change={(value) => changeSettings((next) => (next.options.symbols = value))}
        />
      </div>
      <Field
        id="pass-exclude"
        label="Characters to exclude"
        value={options.exclude}
        change={(value) =>
          changeText(
            (text) => changeSettings((next) => (next.options.exclude = text)),
            value,
            128
          )
        }
      />
    </section>
  );
}

function Generator() {
  const current = settings.value;
  return (
    <section className="pass-stack">
      <Box className="pass-card">
        <Field
          id="pass-site"
          label="Site or app"
          placeholder="Website or app name"
          value={site.value}
          change={(value) => changeText((text) => (site.value = text), value, 256)}
        />
        <Field
          id="pass-login"
          label="Login"
          placeholder="Email or username"
          value={login.value}
          change={(value) => changeText((text) => (login.value = text), value, 256)}
        />
        <Master />
      </Box>
      {current ? (
        <Box className="pass-card pass-rules">
          <ButtonBase
            id="pass-rules"
            type="button"
            className="pass-disclosure"
            aria-expanded={rulesOpen.value}
            onClick={() => {
              rulesOpen.value = !rulesOpen.value;
            }}
          >
            <span>Password rules</span>
            <span className="pass-summary">
              {current.options.length + " characters"}
            </span>
            <span className="pass-toggle">{rulesOpen.value ? "−" : "+"}</span>
          </ButtonBase>
          {rulesOpen.value ? <Options /> : null}
        </Box>
      ) : null}
      <Button
        variant="contained"
        type="button"
        className="pass-primary"
        id="pass-generate"
        disabled={working.value || !ready.value}
        onClick={beginCurrent}
      >
        {working.value ? "Generating…" : "Generate password"}
      </Button>
      {result.value !== "" ? (
        <Box className="pass-card pass-output">
          <label className="pass-label" htmlFor="pass-result">
            Generated password
          </label>
          <div className="pass-row">
            <InputBase id="pass-result" readOnly={true} value={result.value} />
            <Button id="pass-copy" variant="outlined" onClick={copy}>
              Copy
            </Button>
          </div>
        </Box>
      ) : null}
    </section>
  );
}

function Profiles() {
  return (
    <section className="pass-stack">
      <Box className="pass-card">
        <p>
          Save the site, login and password rules from Generator. Your master password
          stays out of the profile.
        </p>
        <Field
          id="pass-profile-name"
          placeholder="Name this profile"
          label="Profile name"
          value={profileName.value}
          change={(value) =>
            changeText((text) => (profileName.value = text), value, 64)
          }
        />
        <Button
          variant="contained"
          id="pass-save-profile"
          type="button"
          className="pass-primary"
          disabled={!ready.value}
          onClick={saveProfile}
        >
          Save current profile
        </Button>
      </Box>
      <h2>Saved profiles</h2>
      <p className="pass-empty" when={profiles.value.length === 0}>
        No profiles saved yet
      </p>
      {profiles.value.map((profile) => (
        <article key={profile.name} className="pass-card">
          <strong>{profile.name}</strong>
          <p>{profile.site}</p>
          <div className="pass-row">
            <ButtonBase type="button" onClick={() => beginProfile(profile)}>
              Generate
            </ButtonBase>
            <ButtonBase type="button" onClick={() => removeProfile(profile)}>
              Delete
            </ButtonBase>
          </div>
        </article>
      ))}
    </section>
  );
}

function Preferences() {
  const current = settings.value;
  if (current === undefined) {
    return null;
  }
  return (
    <section className="pass-stack">
      <Box className="pass-card">
        <h2>Clipboard and display</h2>
        <Check
          id="pass-auto-copy"
          label="Copy after generating"
          checked={current.autoCopy}
          change={(value) => changeSettings((next) => (next.autoCopy = value))}
        />
        <Integer
          id="pass-clear"
          label="Clear clipboard after (seconds)"
          value={current.clearSeconds}
          minimum={0}
          maximum={3600}
          change={(value) => changeSettings((next) => (next.clearSeconds = value))}
        />
        <Check
          id="pass-show-fingerprint"
          label="Show master fingerprint"
          checked={current.showFingerprint}
          change={(value) => changeSettings((next) => (next.showFingerprint = value))}
        />
      </Box>
      <Box className="pass-card">
        <h2>Default password rules</h2>
        <Options />
      </Box>
      <Button
        variant="contained"
        type="button"
        id="pass-save-settings"
        className="pass-primary"
        onClick={saveDefaults}
      >
        Save settings
      </Button>
      <Box className="pass-card">
        <h2>Master password on this device</h2>
        <Master />
        <p>
          {canSave.value
            ? saved.value
              ? "Master password saved in device credentials"
              : "No saved master password"
            : "Device credentials are unavailable"}
        </p>
        <div className="pass-row">
          <ButtonBase
            type="button"
            disabled={!canSave.value || deviceJob !== ""}
            onClick={() => masterCommand("master-save")}
          >
            Save
          </ButtonBase>
          <ButtonBase
            type="button"
            disabled={!saved.value || deviceJob !== ""}
            onClick={() => masterCommand("master-forget")}
          >
            Forget
          </ButtonBase>
        </div>
      </Box>
    </section>
  );
}

function PassView() {
  const generateTab = tab.value === "generate";
  const profilesTab = tab.value === "profiles";
  return (
    <main className="pass-root" onFrame={frame}>
      <div className="pass-scroll" key={tab.value}>
        <Box className="pass-stack">
          <Box className="pass-heading">
            <img src={artwork} alt="" width={46} height={46} />
            <Box>
              <Typography variant="h5" component="h2">
                {generateTab
                  ? "Password generator"
                  : profilesTab
                    ? "Profiles"
                    : "Settings"}
              </Typography>
              <p>
                {generateTab
                  ? "Generated locally on this device"
                  : profilesTab
                    ? "Reuse your account details and rules"
                    : "Choose how Pass works on this device"}
              </p>
            </Box>
          </Box>
          {generateTab ? <Generator /> : profilesTab ? <Profiles /> : <Preferences />}
        </Box>
      </div>
      <footer className="pass-footer">
        <Tabs
          className="werk-tabs"
          aria-label="Pass"
          value={generateTab ? 0 : profilesTab ? 1 : 2}
          onChange={(_, value) => {
            tab.value =
              value === 0 ? "generate" : value === 1 ? "profiles" : "settings";
          }}
        >
          <Tab id="pass-tab-generate" value={0} label="Generator" />
          <Tab id="pass-tab-profiles" value={1} label="Profiles" />
          <Tab id="pass-tab-settings" value={2} label="Settings" />
        </Tabs>
      </footer>
      <Snackbar
        id="pass-status"
        open={() => status.value !== ""}
        message={() => status.value}
        onClose={() => {
          status.value = "";
        }}
      />
    </main>
  );
}

const renderPass = createRoot(PassView);

export function hostedView() {
  return renderPass();
}

export function hostedCommand(raw: string): string | undefined {
  const decoded = parseJson(raw);
  if (!decoded.ok || !isObject(decoded.value)) {
    return undefined;
  }
  if (decoded.value.mode === modes.save) {
    if (settingsWrites.length !== 0 || profileWrite !== undefined) {
      return JSON.stringify({ reply: "failed" });
    }
    if (workingGeneration !== undefined) {
      workingGeneration.cancel();
      workingGeneration = undefined;
    }
    master.value = "";
    result.value = "";
    return JSON.stringify({ reply: "saved" });
  }
  return undefined;
}
