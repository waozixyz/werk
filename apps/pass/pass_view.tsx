import { Session } from "kryon/session";
import { AppFieldInput } from "kryon/app_context";
import * as State from "pass";
import * as Spinbox from "kryon/spinbox";
import * as Checkbox from "kryon/checkbox";
import * as TextField from "kryon/text_field";
import * as Scroll from "kryon/scroll";
import * as Image from "kryon/image";
import * as Box from "kryon/box";
import * as Text from "kryon/text";
import * as Button from "kryon/button";
import * as Icon from "mingcute/mingcute_regular_keyhole";
import { CanSaveMaster, CopyPassword, DeleteProfile, FingerprintStatus, ForgetMaster, Generate, GenerateProfile, Generated, HasSavedMaster, SaveMaster, SaveProfile, SaveSettings, Status, UnlockMaster, runtime } from "pass_state";
import { TextUntilNul } from "std/text_buffer";
import { MasterEmoji, master_emoji_codepoints } from "pass_core";
import { ButtonEmphasis, ButtonTone } from "kryon/control_props";
import { End } from "kryon/tree";
import { Decode } from "std/utf8";
import { AppAssetPath, AppBounds, AppDark, AppKeyboard, AppSession } from "kryon/app_context";
import { Rectangle } from "kryon/geometry";

export function Label(value: string, x: float32, y: float32, width: float32, font: s32): void {
    let props: Text.Props = {};
    props.bounds = {x: x, y: y, width: width, height: float32((font + s32(8)))};
    props.text = value;
    props.size = font;
    <RenderText session={State.session} props={props}/>;
}

export function Action(id: s32, label: string, bounds: Rectangle, accent: boolean, disabled: boolean): boolean {
    let props: Button.Props = {};
    props.key = u64(id);
    props.id = id;
    props.bounds = bounds;
    props.label = label;
    props.disabled = disabled;
    props.tone = ButtonTone.ButtonToneNeutral;
    props.emphasis = ButtonEmphasis.ButtonEmphasisSoft;
    if (accent) {
        props.tone = ButtonTone.ButtonToneAccent;
        props.emphasis = ButtonEmphasis.ButtonEmphasisFilled;
    }
    return <RenderButton session={State.session} props={props}/> === s32(1);
}

export function Check(id: s32, label: string, value: boolean, bounds: Rectangle): boolean {
    let props: Checkbox.Props = {};
    props.key = u64(id);
    props.id = id;
    props.label = label;
    props.bounds = bounds;
    props.checked = value;
    return <RenderCheckbox session={State.session} props={props}/>.checked;
}

export function Integer(id: s32, label: string, value: s32, low: s32, high: s32, x: float32, y: float32, width: float32): s32 {
    Label(label, x, y + float32(8.0), width - float32(160.0), s32(16));
    let props: Spinbox.Props = {};
    props.key = u64(id);
    props.id = id;
    props.label = label;
    props.bounds = {x: x + width - float32(150.0), y: y, width: float32(150.0), height: float32(38.0)};
    props.value = value;
    props.min = low;
    props.max = high;
    props.step = s32(1);
    return <RenderSpinbox session={State.session} props={props}/>.value;
}

export function Fingerprint(x: float32, y: float32): void {
    let used = MasterEmoji(TextUntilNul(State.master[:]), State.emoji[:]);
    let atlas = AppAssetPath("fingerprint.png");
    let position: s32 = s32(0);
    for (let index = s32(0); index <= s32(3); index += s32(1)) {
        let decoded = Decode(TextView(State.emoji[s32(0):used]), position);
        let glyph: s32 = s32(0);
        while (glyph < s32(63) && u32(master_emoji_codepoints[glyph]) !== decoded.value) {
            glyph += s32(1);
        }
        let props: Image.Props = {};
        props.asset_path = atlas;
        props.alt_text = TextView(State.emoji[position:decoded.after]);
        props.bounds = {x: x + float32(index) * float32(28.0), y: y, width: float32(24.0), height: float32(24.0)};
        props.source = {x: float32((glyph % s32(8))) * float32(64.0), y: float32((glyph / s32(8))) * float32(64.0), width: float32(64.0), height: float32(64.0)};
        props.tint = (AppDark() ? u32(s32(0xe8e8e8ff)) : u32(s32(0x202c29ff)));
        <RenderImage session={State.session} props={props}/>;
        position = decoded.after;
    }
}

export function MasterField(x: float32, y: float32, width: float32): float32 {
    Label("Master password", x, y, width, s32(14));
    State.Field(s32(2), "Master password", State.master[:], {x: x, y: y + float32(24.0), width: width - float32(86.0), height: float32(40.0)}, !State.reveal);
    if (Action(s32(13), (State.reveal ? "Hide" : "Show"), {x: x + width - float32(78.0), y: y + float32(24.0), width: float32(78.0), height: float32(40.0)}, false, false)) {
        State.reveal = !State.reveal;
    }
    y += float32(76.0);
    if (runtime.settings.show_fingerprint && State.master[s32(0)] !== u8(s32(0))) {
        Fingerprint(x, y);
        y += float32(34.0);
    }
    if (HasSavedMaster()) {
        if (Action(s32(14), "Unlock master password", {x: x, y: y, width: width, height: float32(38.0)}, false, false)) {
            State.focused = s32(0);
            UnlockMaster();
        }
        y += float32(48.0);
    }
    return y;
}

export function OptionsForm(x: float32, y: float32, width: float32): float32 {
    runtime.settings.length = Integer(s32(20), "Length", runtime.settings.length, s32(5), s32(35), x, y, width);
    y += float32(50.0);
    runtime.settings.counter = Integer(s32(21), "Counter", runtime.settings.counter, s32(1), s32(999999), x, y, width);
    y += float32(50.0);
    let part = width / float32(4.0);
    runtime.settings.lower = Check(s32(31), "a-z", runtime.settings.lower, {x: x, y: y, width: part, height: float32(36.0)});
    runtime.settings.upper = Check(s32(32), "A-Z", runtime.settings.upper, {x: x + part, y: y, width: part, height: float32(36.0)});
    runtime.settings.digits = Check(s32(33), "0-9", runtime.settings.digits, {x: x + part * float32(2.0), y: y, width: part, height: float32(36.0)});
    runtime.settings.symbols = Check(s32(34), "#", runtime.settings.symbols, {x: x + part * float32(3.0), y: y, width: part, height: float32(36.0)});
    y += float32(48.0);
    Label("Exclude", x, y, width, s32(14));
    State.Field(s32(3), "Exclude", runtime.settings.exclude[:], {x: x, y: y + float32(24.0), width: width, height: float32(40.0)}, false);
    return y + float32(76.0);
}

export function GenerateForm(x: float32, y: float32, width: float32): void {
    Label("Site", x, y, width, s32(14));
    State.Field(s32(0), "Site", State.site[:], {x: x, y: y + float32(24.0), width: width, height: float32(40.0)}, false);
    y += float32(76.0);
    Label("Login", x, y, width, s32(14));
    State.Field(s32(1), "Login", State.login[:], {x: x, y: y + float32(24.0), width: width, height: float32(40.0)}, false);
    y += float32(76.0);
    y = MasterField(x, y, width);
    y = OptionsForm(x, y, width);
    if (Action(s32(40), "Generate", {x: x, y: y, width: width, height: float32(44.0)}, true, false)) {
        State.focused = s32(0);
        Generate(TextUntilNul(State.site[:]), TextUntilNul(State.login[:]), TextUntilNul(State.master[:]), State.CurrentOptions());
        State.scroll_offsets[s32(0)] = s32(10000);
    }
    y += float32(60.0);
    Label("Generated password", x, y, width, s32(14));
    y += float32(28.0);
    let props: Box.Props = {};
    props.key = u64(s32(42));
    props.bounds = {x: x, y: y, width: width, height: float32(54.0)};
    props.radius = float32(8.0);
    <RenderBox session={State.session} props={props}/>;
    Label((Generated() === "" ? "Password will appear here" : Generated()), x + float32(10.0), y + float32(16.0), width - float32(20.0), s32(16));
    y += float32(68.0);
    if (Action(s32(41), "Copy", {x: x, y: y, width: width, height: float32(40.0)}, false, false)) {
        CopyPassword();
    }
}

export function ProfilesForm(x: float32, y: float32, width: float32): void {
    Label("Profile name", x, y, width, s32(14));
    State.Field(s32(4), "Profile name", State.profile_name[:], {x: x, y: y + float32(24.0), width: width, height: float32(40.0)}, false);
    y += float32(76.0);
    if (Action(s32(210), "Save Current Profile", {x: x, y: y, width: width, height: float32(42.0)}, true, false)) {
        SaveProfile(State.CurrentProfile());
    }
    y += float32(60.0);
    if (runtime.profile_count === s32(0)) {
        Label("No saved profiles", x, y, width, s32(16));
    }
    let index: s32 = s32(0);
    while (index < runtime.profile_count) {
        Label(TextUntilNul(runtime.profiles[index].name[:]), x, y, width, s32(16));
        Label(TextUntilNul(runtime.profiles[index].site[:]), x, y + float32(26.0), width, s32(12));
        if (Action(s32(300) + index, "Generate", {x: x, y: y + float32(50.0), width: width * float32(0.6) - float32(4.0), height: float32(36.0)}, false, false)) {
            GenerateProfile(index, TextUntilNul(State.master[:]));
            State.view = s32(0);
            State.focused = s32(0);
            State.scroll_offsets[s32(0)] = s32(10000);
        }
        if (Action(s32(400) + index, "Delete", {x: x + width * float32(0.6) + float32(4.0), y: y + float32(50.0), width: width * float32(0.4) - float32(4.0), height: float32(36.0)}, false, false)) {
            DeleteProfile(index);
            break;
        }
        y += float32(102.0);
        index += s32(1);
    }
}

export function SettingsForm(x: float32, y: float32, width: float32): void {
    runtime.settings.auto_copy = Check(s32(501), "Auto-copy after Generate", runtime.settings.auto_copy, {x: x, y: y, width: width, height: float32(36.0)});
    y += float32(48.0);
    runtime.settings.clear_seconds = Integer(s32(502), "Clipboard seconds", runtime.settings.clear_seconds, s32(0), s32(3600), x, y, width);
    y += float32(50.0);
    runtime.settings.show_fingerprint = Check(s32(503), "Show master fingerprint", runtime.settings.show_fingerprint, {x: x, y: y, width: width, height: float32(36.0)});
    y += float32(54.0);
    Label("Generation defaults", x, y, width, s32(20));
    y += float32(38.0);
    y = OptionsForm(x, y, width);
    if (Action(s32(510), "Save Settings", {x: x, y: y, width: width, height: float32(42.0)}, true, false)) {
        SaveSettings();
    }
    y += float32(60.0);
    Label("Secure master password", x, y, width, s32(20));
    y += float32(38.0);
    y = MasterField(x, y, width);
    Label(FingerprintStatus(), x, y, width, s32(12));
    y += float32(36.0);
    if (Action(s32(520), "Save", {x: x, y: y, width: width / float32(2.0) - float32(4.0), height: float32(42.0)}, true, !CanSaveMaster())) {
        State.focused = s32(0);
        SaveMaster(TextUntilNul(State.master[:]));
    }
    if (Action(s32(522), "Forget", {x: x + width / float32(2.0) + float32(4.0), y: y, width: width / float32(2.0) - float32(4.0), height: float32(42.0)}, false, !HasSavedMaster())) {
        ForgetMaster();
    }
}

export function Draw(): void {
    State.session = AppSession();
    let area = AppBounds();
    State.AdoptUnlockedMaster();
    State.FocusNext();
    let pad: float32 = float32(18.0);
    let width = area.width - pad * float32(2.0);
    if (width > float32(480.0)) {
        width = float32(480.0);
    }
    let left = area.x + (area.width - width) * float32(0.5);
    let height = area.height - float32(110.0);
    if (height < float32(60.0)) {
        height = float32(60.0);
    }
    let content_height: s32 = s32(648);
    if (runtime.settings.show_fingerprint && State.master[s32(0)] !== u8(s32(0))) {
        content_height += s32(34);
    }
    if (HasSavedMaster()) {
        content_height += s32(48);
    }
    if (State.view === s32(1)) {
        content_height = s32(180) + runtime.profile_count * s32(102);
    }
    if (State.view === s32(2)) {
        content_height = s32(760);
    }
    let props: Scroll.Props = {};
    props.key = u64((s32(10) + State.view));
    props.bounds = {x: left, y: area.y + float32(12.0), width: width, height: height};
    props.content_height = content_height;
    props.scroll_offset = State.scroll_offsets[State.view];
    props.scale = float32(1.0);
    let scroll = <RenderScroll session={State.session} props={props}/>;
    State.scroll_offsets[State.view] = scroll.scroll_offset;
    if (scroll.opened) {
        if (State.view === s32(0)) {
            GenerateForm(scroll.content.x, scroll.content.y, scroll.content.width - float32(10.0));
        }
        if (State.view === s32(1)) {
            ProfilesForm(scroll.content.x, scroll.content.y, scroll.content.width - float32(10.0));
        }
        if (State.view === s32(2)) {
            SettingsForm(scroll.content.x, scroll.content.y, scroll.content.width - float32(10.0));
        }
        End(State.session);
    }
    Label(Status(), left, area.y + area.height - float32(88.0), width, s32(12));
    let labels: [string, string, string] = ["Generate", "Profiles", "Settings"];
    for (let index = s32(0); index <= s32(2); index += s32(1)) {
        let tab = s32(index);
        let bounds: Rectangle = {x: left + float32(index) * width / float32(3.0), y: area.y + area.height - float32(58.0), width: width / float32(3.0) - float32(4.0), height: float32(46.0)};
        if (Action(s32(700) + tab, labels[index], bounds, State.view === tab, false)) {
            State.view = tab;
            State.focused = s32(0);
        }
    }
    AppKeyboard(State.focused !== s32(0));
}

export function Field(index: s32, label: string, buffer: u8[], bounds: Rectangle, secure: boolean): void {
    let snapshot = State.Empty1024u8();
    let mask = State.Empty1024u8();
    {
        let props: TextField.Props = {};
        let position: s32 = s32(0);
        while (position < s32(buffer.count) && position < s32(1023)) {
            snapshot[position] = buffer[position];
            if (buffer[position] === u8(s32(0))) {
                break;
            }
            position += s32(1);
        }
        props.key = u64((s32(100) + index));
        props.focus_id = s32(100) + index;
        props.bounds = bounds;
        props.label = label;
        props.value = TextUntilNul(snapshot[:]);
        props.cursor = State.fields[index].cursor;
        props.anchor = State.fields[index].anchor;
        props.scroll_x = State.fields[index].scroll_x;
        props.focused = State.focused === index + s32(1);
        props.max_bytes = s32(buffer.count) - s32(1);
        props.max_codepoints = props.max_bytes;
        props.secure = secure;
        if (secure) {
            let count = State.Codepoints(props.value);
            if (count > s32(1023)) {
                count = s32(1023);
            }
            let masked: s32 = s32(0);
            while (masked < count) {
                mask[masked] = u8(s32(42));
                masked += s32(1);
            }
            props.display_value = TextView(mask[s32(0):count]);
        }
        if (props.focused) {
            props.input = AppFieldInput();
        }
        let result = <RenderTextField session={State.session} props={props}/>;
        State.fields[index].cursor = result.cursor;
        State.fields[index].anchor = result.anchor;
        State.fields[index].scroll_x = result.scroll_x;
        State.ApplyEdit(buffer, result.edit);
        if (result.focused) {
            State.focused = index + s32(1);
        }
        if (result.escaped && State.focused === index + s32(1)) {
            State.focused = s32(0);
        }
    }
    for (let wipe = s32(0); wipe <= s32(1023); wipe += s32(1)) {
        snapshot[wipe] = u8(s32(0));
        mask[wipe] = u8(s32(0));
    }
}

interface RenderTextProps { session: Session; props: Text.Props; }
function RenderText(widget: RenderTextProps): void { Text.Draw(widget.session, widget.props); }

interface RenderBoxProps { session: Session; props: Box.Props; }
function RenderBox(widget: RenderBoxProps): void { Box.Draw(widget.session, widget.props); }

interface RenderButtonProps { session: Session; props: Button.Props; }
function RenderButton(widget: RenderButtonProps): s32 { return Button.Draw(widget.session, widget.props); }

interface RenderImageProps { session: Session; props: Image.Props; }
function RenderImage(widget: RenderImageProps): void { Image.Draw(widget.session, widget.props); }

interface RenderSpinboxProps { session: Session; props: Spinbox.Props; }
function RenderSpinbox(widget: RenderSpinboxProps): Spinbox.SpinboxStepResult { return Spinbox.Draw(widget.session, widget.props); }

interface RenderCheckboxProps { session: Session; props: Checkbox.Props; }
function RenderCheckbox(widget: RenderCheckboxProps): Checkbox.CheckboxValueResult { return Checkbox.Draw(widget.session, widget.props); }

interface RenderTextFieldProps { session: Session; props: TextField.Props; }
function RenderTextField(widget: RenderTextFieldProps): TextField.Result { return TextField.Draw(widget.session, widget.props); }

interface RenderScrollProps { session: Session; props: Scroll.Props; }
function RenderScroll(widget: RenderScrollProps): Scroll.ScrollResult { return Scroll.Draw(widget.session, widget.props); }
