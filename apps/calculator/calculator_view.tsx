import * as Model from "calculator";
import * as Arithmetic from "arithmetic";
import * as Context from "kryon/app_context";
import * as NativeButton from "kryon/button";
import * as Box from "kryon/box";
import * as Text from "kryon/text";
import * as DeleteBack from "mingcute/mingcute_regular_delete_back";
import { Session } from "kryon/session";
import { Rectangle } from "kryon/geometry";
import { ButtonTone, ButtonEmphasis, ControlSize } from "kryon/control_props";
import { TextAlign } from "kryon/text_align";
import { TextUntilNul } from "std/text_buffer";

interface TabProps { session: Session; id: s32; label: string; bounds: Rectangle; active: boolean; }
function Tab(p: TabProps): boolean {
    return NativeButton.Draw(p.session, {key: u64(p.id), id: p.id, bounds: p.bounds, label: p.label,
        tone: p.active ? ButtonTone.ButtonToneAccent : ButtonTone.ButtonToneNeutral,
        emphasis: p.active ? ButtonEmphasis.ButtonEmphasisFilled : ButtonEmphasis.ButtonEmphasisSoft}) !== s32(0);
}
interface KeyProps { session: Session; index: s32; value: Model.Key; bounds: Rectangle; }
function CalculatorKey(p: KeyProps): void {
    let props: NativeButton.Props = {key: u64(s32(100) + p.index), id: s32(100) + p.index,
        bounds: p.bounds, label: p.value.label,
        tone: p.value.accent ? ButtonTone.ButtonToneAccent : ButtonTone.ButtonToneNeutral,
        emphasis: p.value.accent ? ButtonEmphasis.ButtonEmphasisFilled : ButtonEmphasis.ButtonEmphasisSoft};
    if (p.value.action === Model.ACTION_DELETE) { props.icon_shape = DeleteBack.Shape; props.label = ""; }
    if (NativeButton.Draw(p.session, props) !== s32(0)) { Model.Press(p.value); }
}

export function CalculatorScreen(): void {
    const session = Context.AppSession();
    const area = Context.AppBounds();
    const gap = float32(8);
    let width = area.width - float32(32);
    if (width > float32(460)) { width = float32(460); }
    const left = area.x + (area.width - width) * float32(0.5);
    let top = area.y + float32(12);
    const half = (width - gap) / float32(2);
    if (<Tab session={session} id={s32(1)} label="Basic" bounds={{x: left, y: top, width: half, height: float32(36)}} active={!Model.scientific}/> && Model.scientific) {
        Model.scientific = false; Model.SaveSettings();
    }
    if (<Tab session={session} id={s32(2)} label="Scientific" bounds={{x: left + half + gap, y: top, width: half, height: float32(36)}} active={Model.scientific}/> && !Model.scientific) {
        Model.scientific = true; Model.SaveSettings();
    }
    top += float32(36) + gap;
    const displayHeight = Model.scientific ? float32(104) : float32(112);
    <RenderBox session={session} props={{key: u64(3), bounds: {x: left, y: top, width: width, height: displayHeight}, radius: float32(12)}}/>;
    let shown = Model.ExpressionText();
    if (shown === "") { shown = "0"; }
    let font = s32(32);
    if (shown.count > s64(18)) { font = s32(24); }
    if (shown.count > s64(28)) { font = s32(18); }
    <RenderText session={session} props={{key: u64(4), bounds: {x: left + float32(16), y: top + float32(14), width: width - float32(32), height: float32(48)},
        text: shown, size: font, align: TextAlign.TextAlignEnd, wrap: Text.Wrap.TextWrapEllipsis}}/>;
    <RenderText session={session} props={{key: u64(5), bounds: {x: left + float32(16), y: top + displayHeight - float32(36), width: width - float32(32), height: float32(24)},
        text: TextUntilNul(Model.result_text[:]), size: s32(16), align: TextAlign.TextAlignEnd}}/>;
    if (Model.scientific) {
        if (NativeButton.Draw(session, {key: u64(6), id: s32(6), bounds: {x: left + float32(10), y: top + displayHeight - float32(38), width: float32(64), height: float32(28)},
            label: Arithmetic.degrees ? "DEG" : "RAD", size: ControlSize.ControlSizeSmall,
            tone: ButtonTone.ButtonToneNeutral, emphasis: ButtonEmphasis.ButtonEmphasisSoft}) !== s32(0)) {
            Arithmetic.degrees = !Arithmetic.degrees; Model.SaveSettings();
        }
    }
    const padTop = top + displayHeight + gap * float32(2);
    const columns = Model.scientific ? s32(5) : s32(4);
    const rows = Model.scientific ? s32(8) : s32(5);
    const keyWidth = (width - gap * float32(columns - s32(1))) / float32(columns);
    let keyHeight = (area.y + area.height - float32(16) - padTop - gap * float32(rows - s32(1))) / float32(rows);
    if (keyHeight > float32(72)) { keyHeight = float32(72); }
    if (keyHeight < float32(34)) { keyHeight = float32(34); }
    const count = Model.scientific ? Model.SCIENTIFIC_KEYS : Model.BASIC_KEYS;
    for (let index = s32(0); index < count; index += s32(1)) {
        const value = Model.scientific ? Model.ScientificKey(index) : Model.BasicKey(index);
        const column = float32(index % columns);
        const row = float32(index / columns);
        let bounds: Rectangle = {x: left + column * (keyWidth + gap), y: padTop + row * (keyHeight + gap), width: keyWidth, height: keyHeight};
        if (Model.scientific && index === Model.SCIENTIFIC_KEYS - s64(1)) { bounds.width = keyWidth * float32(2) + gap; }
        <CalculatorKey session={session} index={index} value={value} bounds={bounds}/>;
    }
}

interface RenderTextProps { session: Session; props: Text.Props; }
function RenderText(widget: RenderTextProps): void { Text.Draw(widget.session, widget.props); }

interface RenderBoxProps { session: Session; props: Box.Props; }
function RenderBox(widget: RenderBoxProps): void { Box.Draw(widget.session, widget.props); }
