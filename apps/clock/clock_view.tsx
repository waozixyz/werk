import { Session } from "kryon/session";
import * as State from "clock";
import * as Text from "kryon/text";
import * as Button from "kryon/button";
import * as Icon from "mingcute/mingcute_regular_time";
import { TextAlign } from "kryon/text_align";
import { AppBounds, AppNow, AppSession } from "kryon/app_context";
import { ButtonEmphasis, ButtonTone } from "kryon/control_props";
import { Rectangle } from "kryon/geometry";

export function Big(key: u64, text: string, area: Rectangle, y: float32, font: s32): void {
    <RenderText session={State.session} props={{key: key, bounds: {x: area.x + float32(16.0), y: y, width: area.width - float32(32.0), height: float32((font + s32(16)))}, text: text, size: font, align: TextAlign.TextAlignCenter}}/>;
}

export function Action(id: s32, label: string, bounds: Rectangle, accent: boolean): boolean {
    let props: Button.Props = {key: u64(id), id: id, bounds: bounds, label: label, tone: ButtonTone.ButtonToneNeutral, emphasis: ButtonEmphasis.ButtonEmphasisSoft};
    if (accent) {
        props.tone = ButtonTone.ButtonToneAccent;
        props.emphasis = ButtonEmphasis.ButtonEmphasisFilled;
    }
    return <RenderButton session={State.session} props={props}/> !== s32(0);
}

export function Draw(): void {
    State.session = AppSession();
    let area = AppBounds();
    let width = area.width - float32(32.0);
    if (width > float32(420.0)) {
        width = float32(420.0);
    }
    let left = area.x + (area.width - width) * float32(0.5);
    let half = (width - float32(8.0)) / float32(2.0);
    if (Action(s32(1), "Clock", {x: left, y: area.y + float32(16.0), width: half, height: float32(40.0)}, State.view === State.VIEW_CLOCK)) {
        State.view = State.VIEW_CLOCK;
    }
    if (Action(s32(2), "Stopwatch", {x: left + half + float32(8.0), y: area.y + float32(16.0), width: half, height: float32(40.0)}, State.view === State.VIEW_STOPWATCH)) {
        State.view = State.VIEW_STOPWATCH;
    }
    let middle = area.y + area.height * float32(0.35);
    let text = State.Empty64u8();
    if (State.view === State.VIEW_CLOCK) {
        Big(u64(s32(10)), State.TimeText(text[:]), area, middle - float32(40.0), s32(56));
        let date = State.Empty96u8();
        Big(u64(s32(11)), State.DateText(date[:]), area, middle + float32(40.0), s32(18));
        return;
    }
    Big(u64(s32(20)), State.StopwatchText(text[:]), area, middle - float32(40.0), s32(56));
    let buttons_y = middle + float32(56.0);
    if (Action(s32(21), (State.running ? "Stop" : "Start"), {x: left, y: buttons_y, width: half, height: float32(48.0)}, true)) {
        let now = AppNow();
        if (State.running) {
            State.elapsed = State.elapsed + (now - State.started_at);
        }
        else {
            State.started_at = now;
        }
        State.running = !State.running;
        State.SaveStopwatch();
    }
    if (Action(s32(22), "Reset", {x: left + half + float32(8.0), y: buttons_y, width: half, height: float32(48.0)}, false)) {
        State.running = false;
        State.elapsed = float32(0.0);
        State.started_at = float32(0.0);
        State.SaveStopwatch();
    }
}

interface RenderTextProps { session: Session; props: Text.Props; }
function RenderText(widget: RenderTextProps): void { Text.Draw(widget.session, widget.props); }

interface RenderButtonProps { session: Session; props: Button.Props; }
function RenderButton(widget: RenderButtonProps): s32 { return Button.Draw(widget.session, widget.props); }
