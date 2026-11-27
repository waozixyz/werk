import * as Shell from "werk";
import * as Back from "mingcute/mingcute_regular_left";
import * as NativeBox from "kryon/box";
import * as NativeButton from "kryon/button";
import * as NativeField from "kryon/text_field";
import * as NativeImage from "kryon/image";
import * as NativeLayout from "kryon/layout";
import * as NativeScroll from "kryon/scroll";
import * as NativeText from "kryon/text";
import * as NativeToggle from "kryon/toggle";
import { ButtonEmphasis, ButtonTone } from "kryon/control_props";
import { Color } from "kryon/drawing_props";
import { Rectangle } from "kryon/geometry";
import { Session } from "kryon/session";
import { TextAlign } from "kryon/text_align";
import { End } from "kryon/tree";
import { TextUntilNul } from "std/text_buffer";

interface BoxProps { session: Session; props: NativeBox.Props; }
interface ButtonProps { session: Session; props: NativeButton.Props; }
interface FieldProps { session: Session; props: NativeField.Props; }
interface ScrollProps { session: Session; props: NativeScroll.Props; }
interface TextProps { session: Session; props: NativeText.Props; }
interface ToggleProps { session: Session; props: NativeToggle.Props; }
interface GroupProps { session: Session; props: NativeLayout.Props; }

function Box(widget: BoxProps): void { NativeBox.Draw(widget.session, widget.props); }
function Button(widget: ButtonProps): boolean { return NativeButton.Draw(widget.session, widget.props) !== s32(0); }
function TextField(widget: FieldProps): NativeField.Result { return NativeField.Draw(widget.session, widget.props); }
function Scroll(widget: ScrollProps): NativeScroll.ScrollResult { return NativeScroll.Draw(widget.session, widget.props); }
function Text(widget: TextProps): void { NativeText.Draw(widget.session, widget.props); }
function Toggle(widget: ToggleProps): NativeToggle.ToggleValueResult { return NativeToggle.Draw(widget.session, widget.props); }
function Group(widget: GroupProps): NativeLayout.LayoutContainer { return NativeLayout.Group(widget.session, widget.props); }

function Rect(x: float32, y: float32, width: float32, height: float32): Rectangle {
    return {x: x, y: y, width: width, height: height};
}

interface LabelProps { session: Session; id: u64; value: string; bounds: Rectangle; size: s32; }
interface NoteProps { session: Session; id: u64; value: string; bounds: Rectangle; }
interface ActionProps { session: Session; id: s32; label: string; bounds: Rectangle; selected: boolean; }

function Label(label: LabelProps): void {
    <Text session={label.session} props={{key: label.id, text: label.value, bounds: label.bounds,
        size: label.size, wrap: NativeText.Wrap.TextWrapEllipsis}}/>;
}

function Note(note: NoteProps): void {
    <Text session={note.session} props={{key: note.id, text: note.value, bounds: note.bounds,
        size: s32(14), wrap: NativeText.Wrap.TextWrapAuto}}/>;
}

function Action(action: ActionProps): boolean {
    return <Button session={action.session} props={{key: u64(action.id), id: action.id,
        bounds: action.bounds, label: action.label,
        tone: action.selected ? ButtonTone.ButtonToneAccent : ButtonTone.ButtonToneNeutral,
        emphasis: action.selected ? ButtonEmphasis.ButtonEmphasisFilled : ButtonEmphasis.ButtonEmphasisSoft}}/>;
}

export function DrawProfileButton(session: Session, bounds: Rectangle, label: string, image: NativeImage.Props): boolean {
    return <Button session={session} props={{key: u64(12), id: s32(12), label: label, bounds: bounds,
        image: image, tone: ButtonTone.ButtonToneNeutral, emphasis: ButtonEmphasis.ButtonEmphasisSoft}}/>;
}

interface NavigationProps { session: Session; viewport: Rectangle; }
interface AvatarProps { session: Session; label: string; bounds: Rectangle; }

function Avatar(avatar: AvatarProps): boolean {
    return Shell.DrawAvatar(avatar.session, avatar.bounds, avatar.label);
}

function TopBar(navigation: NavigationProps): void {
    const session = navigation.session;
    const viewport = navigation.viewport;
    let title = "Werkzeug";
    let left = viewport.x + 16.0;
    const home = Shell.screen === s32(Shell.SCREEN_HOME);
    if (!home) {
        if (<Button session={session} props={{key: u64(10), id: s32(10), label: "Home",
            bounds: Rect(viewport.x + 8.0, viewport.y + 8.0, 40.0, 40.0), icon_shape: Back.Shape, icon_only: true,
            tone: ButtonTone.ButtonToneNeutral, emphasis: ButtonEmphasis.ButtonEmphasisSoft}}/>) {
            Shell.GoBack();
            return;
        }
        left = viewport.x + 56.0;
        if (Shell.screen === s32(Shell.SCREEN_APP)) {
            title = Shell.WerkWindowTitle();
        } else {
            title = Shell.entity_account ? "Account" : "Profile";
        }
    }
    const profileWidth: float32 = home ? 150.0 : 0.0;
    // Auth draws its search field in the title area beside Back.
    if (!Shell.AuthOpen()) {
        <Label session={session} id={u64(11)} value={title}
            bounds={Rect(left, viewport.y + 16.0, viewport.width - left - profileWidth - 24.0, 26.0)} size={s32(20)}/>;
    }
    if (home && <Avatar session={session} label={Shell.ProfileButtonLabel()}
        bounds={Rect(viewport.x + viewport.width - profileWidth - 8.0, viewport.y + 8.0, profileWidth, 40.0)}/>) {
        Shell.OpenProfile();
    }
}

interface ScreenProps { session: Session; area: Rectangle; input: NativeField.Input; key: s32; modifiers: s32; }

function Home(screen: ScreenProps): void {
    const area = screen.area;
    if (!Shell.RunHome(screen.session, area, screen.input, screen.key, screen.modifiers)) {
        <Label session={screen.session} id={u64(20)} value="Apps are unavailable."
            bounds={Rect(area.x + 16.0, area.y + 16.0, area.width - 32.0, 28.0)} size={s32(16)}/>;
    }
}

interface AccountProps { session: Session; x: float32; y: float32; width: float32; input: NativeField.Input; }
interface CodeProps { session: Session; bounds: Rectangle; input: NativeField.Input; }
interface SecretProps { session: Session; id: s32; bounds: Rectangle; input: NativeField.Input; label: string; placeholder: string; }

function CodeField(field: CodeProps): void {
    const props = Shell.CodeFieldProps(field.input);
    props.key = u64(31);
    props.focus_id = s32(31);
    props.bounds = field.bounds;
    props.label = "Code";
    props.placeholder = "Code from your other device";
    const result = <TextField session={field.session} props={props}/>;
    Shell.ApplyCodeField(field.bounds, result);
}

function SecretField(field: SecretProps): void {
    const props = Shell.SecretFieldProps(field.id, field.input);
    props.key = u64(field.id);
    props.focus_id = field.id;
    props.bounds = field.bounds;
    props.label = field.label;
    props.placeholder = field.placeholder;
    props.secure = true;
    if (props.value.count > s64(0)) { props.display_value = "••••••••"; }
    const result = <TextField session={field.session} props={props}/>;
    Shell.ApplySecretField(field.id, field.bounds, result);
}

function KeySignIn(section: AccountProps): float32 {
    const session = section.session;
    const x = section.x;
    let y = section.y;
    const width = section.width;
    <Note session={session} id={u64(84)} value="Or sign in with an account key:" bounds={Rect(x, y, width, 40.0)}/>;
    y += 40.0;
    <SecretField session={session} id={s32(33)} bounds={Rect(x, y, width, 40.0)}
        input={section.input} label="Account key" placeholder="Paste the account key"/>;
    y += 48.0;
    <SecretField session={session} id={s32(34)} bounds={Rect(x, y, width, 40.0)}
        input={section.input} label="Passphrase" placeholder="Its passphrase, if it has one"/>;
    y += 48.0;
    if (<Action session={session} id={s32(85)} label="Sign in with key"
        bounds={Rect(x, y, width, 40.0)} selected={false}/>) {
        Shell.SignInWithKey();
    }
    y += 48.0;
    const status = TextUntilNul(Shell.account_key_status[:]);
    if (status !== "") {
        <Label session={session} id={u64(86)} value={status} bounds={Rect(x, y, width, 20.0)} size={s32(14)}/>;
    }
    return y;
}

function AccountSetup(section: AccountProps, state: Shell.AccountScreenState): float32 {
    const session = section.session;
    const x = section.x;
    let y = section.y;
    const width = section.width;
    <Note session={session} id={u64(47)} value="Connect your devices with an account." bounds={Rect(x, y, width, 40.0)}/>;
    y += 48.0;
    if (state.joining) {
        <Label session={session} id={u64(48)} value={Shell.AccountLinkStatus()} bounds={Rect(x, y, width, 20.0)} size={s32(14)}/>;
        if (<Action session={session} id={s32(72)} label="Cancel"
            bounds={Rect(x, y + 28.0, width, 40.0)} selected={false}/>) {
            Shell.CancelAccountLink();
        }
        return y + 76.0;
    }
    if (<Action session={session} id={s32(70)} label="Create account" bounds={Rect(x, y, width, 40.0)} selected={false}/>) {
        if (!Shell.CreateSyncAccount()) {
            <Label session={session} id={u64(48)} value="Could not create the account"
                bounds={Rect(x, y + 104.0, width, 20.0)} size={s32(14)}/>;
        }
    }
    y += 56.0;
    <Label session={session} id={u64(49)} value="Or connect to the account on another device:"
        bounds={Rect(x, y, width, 20.0)} size={s32(14)}/>;
    y += 24.0;
    <CodeField session={session} bounds={Rect(x, y, width - 120.0, 40.0)} input={section.input}/>;
    if (<Action session={session} id={s32(71)} label="Connect"
        bounds={Rect(x + width - 112.0, y, 112.0, 40.0)} selected={false}/>) {
        Shell.ConnectAccount();
    }
    y += 48.0;
    if (state.failed) {
        <Label session={session} id={u64(48)} value={Shell.AccountLinkStatus()} bounds={Rect(x, y, width, 20.0)} size={s32(14)}/>;
        y += 28.0;
    }
    if (Shell.AccountKeyAvailable()) {
        y = <KeySignIn session={session} x={x} y={y + 8.0} width={width} input={section.input}/>;
    }
    return y + 48.0;
}

function SyncedAccount(section: AccountProps, state: Shell.AccountScreenState): float32 {
    const session = section.session;
    const x = section.x;
    let y = section.y;
    const width = section.width;
    const half = (width - 8.0) / 2.0;
    <Label session={session} id={u64(80)} value={Shell.AccountServerName()} bounds={Rect(x, y, width, 24.0)} size={s32(14)}/>;
    y += 32.0;
    const enabled = Shell.AccountSyncOn();
    <Label session={session} id={u64(83)} value="Sync" bounds={Rect(x, y + 8.0, width - 80.0, 24.0)} size={s32(14)}/>;
    const toggle = <Toggle session={session} props={{key: u64(81), id: s32(81),
        bounds: Rect(x + width - 64.0, y, 64.0, 40.0), label: "Sync", value: enabled}}/>;
    if (toggle.changed) { Shell.ChangeAccountSync(toggle.value); }
    y += 48.0;
    if (!Shell.AccountSyncOn()) {
        <Note session={session} id={u64(82)} value="Sync is off. Your account and records stay on this device."
            bounds={Rect(x, y, width, 40.0)}/>;
        y += 48.0;
    }
    const status = Shell.AccountSyncStatus();
    if (Shell.AccountSyncOn()) {
        <Label session={session} id={u64(47)} value={status === "" ? "Sync is on" : status}
            bounds={Rect(x, y, width, 20.0)} size={s32(14)}/>;
        y += 28.0;
    }
    if (Shell.AccountSyncOn() && <Action session={session} id={s32(73)} label="Sync now"
        bounds={Rect(x, y, half, 40.0)} selected={false}/>) {
        Shell.SyncAccountNow();
    }
    if (Shell.AccountSyncOn() && <Action session={session} id={s32(74)} label="Connect a device"
        bounds={Rect(x + half + 8.0, y, half, 40.0)} selected={state.showing}/>) {
        if (state.showing) {
            Shell.CancelAccountLink();
        } else {
            Shell.ShowAccountLink();
        }
    }
    y += 56.0;
    if (state.showing) {
        const code = Shell.ReadAccountLinkCode();
        <Text session={session} props={{key: u64(75), bounds: Rect(x, y, width, 40.0),
            text: TextUntilNul(code.bytes[:]), size: s32(28), align: TextAlign.TextAlignCenter}}/>;
        y += 48.0;
        <Note session={session} id={u64(76)} bounds={Rect(x, y, width, 40.0)}
            value="On your other device, open Profile, then Account, and enter this code. It works for 10 minutes."/>;
        y += 48.0;
    } else if (!state.idle) {
        <Label session={session} id={u64(76)} value={Shell.AccountLinkStatus()} bounds={Rect(x, y, width, 20.0)} size={s32(14)}/>;
        y += 28.0;
    }
    if (<Action session={session} id={s32(77)} selected={false} bounds={Rect(x, y, width, 40.0)}
        label={Shell.forget_pending ? "Tap again to forget account here" : "Forget account on this device"}/>) {
        Shell.ConfirmForgetAccount();
    }
    return y + 48.0;
}

function Account(section: AccountProps): float32 {
    const session = section.session;
    const x = section.x;
    const y = section.y;
    const width = section.width;
    <Label session={session} id={u64(46)} value="Account" bounds={Rect(x, y, width, 24.0)} size={s32(16)}/>;
    if (!Shell.AccountSyncAvailable()) {
        <Note session={session} id={u64(47)} value="Sync Auth between your devices in the desktop and Android apps."
            bounds={Rect(x, y + 32.0, width, 40.0)}/>;
        return y + 80.0;
    }
    const content: AccountProps = {session: session, x: x, y: y + 32.0, width: width, input: section.input};
    const state = Shell.ReadAccountScreen();
    return state.ready ? SyncedAccount(content, state) : AccountSetup(content, state);
}

function Profile(screen: ScreenProps): void {
    const session = screen.session;
    const area = screen.area;
    if (Shell.entity_account) {
        const scroll = <Scroll session={session} props={{key: u64(40),
            bounds: Rect(area.x + 16.0, area.y, area.width - 32.0, area.height),
            content_height: Shell.profile_content_height, scroll_offset: Shell.profile_scroll}}/>;
        Shell.profile_scroll = scroll.scroll_offset;
        if (scroll.opened) {
            const bottom = <Account session={session} x={scroll.content.x} y={scroll.content.y + 16.0}
                width={scroll.content.width - 12.0} input={screen.input}/>;
            const height = s32(bottom - scroll.content.y + 16.0);
            Shell.profile_content_height = height < s32(0) ? s32(0) : height;
            End(session);
        }
        Shell.UpdateAccountKeyboard();
        return;
    }
    const index = Shell.PrepareEntity();
    const group = <Group session={session} props={{key: u64(69), bounds: area}}/>;
    if (!group.opened) { return; }
    const ran = index >= s32(0) && Shell.RunTool(index, session, area, screen.input, screen.key, screen.modifiers);
    End(session);
    if (!ran) {
        <Label session={session} id={u64(40)} value="Entity could not be loaded" bounds={area} size={s32(16)}/>;
        return;
    }
    Shell.UpdateToolKeyboard();
    Shell.HandleEntityReply(index);
}

function Tool(screen: ScreenProps): void {
    const session = screen.session;
    const area = screen.area;
    // The tool's widget keys are scoped to its own container.
    const group = <Group session={session} props={{key: u64(69), bounds: area}}/>;
    if (!group.opened) { return; }
    const ran = Shell.RunTool(Shell.open_app, session, area, screen.input, screen.key, screen.modifiers);
    End(session);
    if (!ran) {
        <Label session={session} id={u64(70)} value="This app stopped. Go back and open it again."
            bounds={Rect(area.x + 16.0, area.y + 16.0, area.width - 32.0, 24.0)} size={s32(16)}/>;
    }
    Shell.UpdateToolKeyboard();
}

export function DrawShell(session: Session, viewport: Rectangle, key: s32, modifiers: s32,
    input: NativeField.Input, background: Color): void {
    <Box session={session} props={{key: u64(1), bounds: viewport, fill: background}}/>;
    Shell.keyboard_wanted = false;
    let content = viewport;
    // Mini Home is the tool tiles alone, without the bar.
    if (!Shell.mini || Shell.screen !== s32(Shell.SCREEN_HOME)) {
        <TopBar session={session} viewport={viewport}/>;
        content = Rect(viewport.x, viewport.y + 56.0, viewport.width, viewport.height - 56.0);
    }
    if (Shell.screen === s32(Shell.SCREEN_HOME)) {
        <Home session={session} area={content} input={input} key={key} modifiers={modifiers}/>;
    } else if (Shell.screen === s32(Shell.SCREEN_PROFILE)) {
        <Profile session={session} area={content} input={input} key={key} modifiers={modifiers}/>;
    } else if (Shell.screen === s32(Shell.SCREEN_APP) && Shell.open_app >= s32(0)) {
        <Tool session={session} area={Shell.AuthOpen() ? viewport : content} input={input} key={key} modifiers={modifiers}/>;
    }
}
