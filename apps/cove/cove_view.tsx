import * as State from "cove";
import * as Data from "cove_data";
import * as NativeScroll from "kryon/scroll";
import * as NativeText from "kryon/text";
import { TextHeight } from "kryon/text_measure";
import { AppBounds, AppDark, AppSession, ClipboardCopy } from "kryon/app_context";
import { ButtonEmphasis, ButtonTone } from "kryon/control_props";
import { ColorFromPacked } from "kryon/drawing_props";
import { Rectangle } from "kryon/geometry";
import { Session } from "kryon/session";
import { Box } from "kryon/tsx/box";
import { Button } from "kryon/tsx/button";
import { Scroll } from "kryon/tsx/scroll";
import { Text } from "kryon/tsx/text";
import { FormatInteger } from "std/number_text";
import { TextUntilNul } from "std/text_buffer";

function Rect(x: float32, y: float32, width: float32, height: float32): Rectangle {
    return {x: x, y: y, width: width, height: height};
}

interface LabelProps { session: Session; id: u64; text: string; bounds: Rectangle; size: s32; }
function Label(p: LabelProps): void {
    <Text session={p.session} props={{key: p.id, text: p.text, bounds: p.bounds,
        size: p.size, wrap: NativeText.Wrap.TextWrapAuto, selectable: true}}/>;
}

function Action(session: Session, id: s32, text: string, bounds: Rectangle, selected: boolean): boolean {
    return <Button session={session} props={{key: u64(id), id: id, label: text, bounds: bounds,
        tone: selected ? ButtonTone.ButtonToneAccent : ButtonTone.ButtonToneNeutral,
        emphasis: selected ? ButtonEmphasis.ButtonEmphasisFilled : ButtonEmphasis.ButtonEmphasisSoft}}/>;
}

interface CardProps { session: Session; index: s32; bounds: Rectangle; }
function Card(p: CardProps): void {
    const project = Data.projects[p.index];
    const b = p.bounds;
    const key = u64(510000n + p.index * 20n);
    <Box session={p.session} props={{key: key, bounds: b, radius: 20.0,
        fill: ColorFromPacked(AppDark() ? u32(0x25232bffn) : u32(0xfffcfaffn))}}/>;
    <Label session={p.session} id={key + 1n} text={project.name}
        bounds={Rect(b.x + 16.0, b.y + 14.0, b.width - 32.0, 30.0)} size={s32(21)}/>;
    <Label session={p.session} id={key + 2n} text={project.category}
        bounds={Rect(b.x + 16.0, b.y + 49.0, b.width - 32.0, 36.0)} size={s32(12)}/>;
    let number = State.Empty64u8();
    <Label session={p.session} id={key + 3n} text={FormatInteger(s64(State.Score(p.index)), nativeSlice(number))}
        bounds={Rect(b.x + 16.0, b.y + 92.0, 80.0, 52.0)} size={s32(40)}/>;
    <Label session={p.session} id={key + 4n} text={State.priorities[State.priority]}
        bounds={Rect(b.x + 100.0, b.y + 108.0, b.width - 116.0, 28.0)} size={s32(16)}/>;
    <Label session={p.session} id={key + 5n} text={project.tagline}
        bounds={Rect(b.x + 16.0, b.y + 150.0, b.width - 32.0, 58.0)} size={s32(14)}/>;
    <Label session={p.session} id={key + 6n} text={project.summary}
        bounds={Rect(b.x + 16.0, b.y + 216.0, b.width - 32.0, 38.0)} size={s32(12)}/>;
    if (<Button session={p.session} props={{key: key + 7n, id: s32(key + 7n), bounds: b,
        label: project.name, invisible: true}}/>) { State.OpenProject(p.index); }
}

function Catalog(session: Session, area: Rectangle): void {
    const x = area.x + 16.0;
    const width = area.width - 32.0;
    <Label session={session} id={500001n} text="Crypto Project Analyzer"
        bounds={Rect(x, area.y + 10.0, width, 64.0)} size={s32(28)}/>;
    <Label session={session} id={500002n}
        text="Choose your priority. Scores weight it 70% and the other axes 15% each."
        bounds={Rect(x, area.y + 76.0, width, 48.0)} size={s32(14)}/>;
    const buttonWidth: float32 = (width - 16.0) / 3.0;
    for (let at = s32(0); at < 3n; at += 1n) {
        if (Action(session, 500010n + at, State.priorities[at],
            Rect(x + float32(at) * (buttonWidth + 8.0), area.y + 130.0, buttonWidth, 38.0),
            at === State.priority)) { State.priority = at; State.SavePreferences(); }
    }
    let filterColumns = s32(3);
    if (width >= 740.0) { filterColumns = s32(6); }
    const filterWidth: float32 = (width - float32(filterColumns - 1n) * 8.0) / float32(filterColumns);
    for (let at = s32(0); at < 6n; at += 1n) {
        if (Action(session, 500020n + at, State.groups[at],
            Rect(x + float32(at % filterColumns) * (filterWidth + 8.0),
                area.y + 180.0 + float32(at / filterColumns) * 44.0, filterWidth, 38.0),
            at === State.group)) { State.group = at; State.SavePreferences(); }
    }
    const top: float32 = area.y + 188.0 + float32(6n / filterColumns) * 44.0;
    let columns = s32(1);
    if (width >= 620.0) { columns = s32(2); }
    if (width >= 980.0) { columns = s32(3); }
    const cardWidth: float32 = (width - float32(columns - 1n) * 12.0) / float32(columns);
    const viewport = Rect(x, top, width, area.y + area.height - top - 12.0);
    const rows = (State.visible_count + columns - 1n) / columns;
    const scroll = <Scroll session={session} props={{key: 500030n, bounds: viewport,
        content_height: rows * 276n, scroll_offset: State.scroll}}
        children={(result: NativeScroll.ScrollResult): void => {
            State.scroll = result.scroll_offset;
            for (let at = s32(0); at < State.visible_count; at += 1n) {
                const y: float32 = result.content.y + float32(at / columns) * 276.0;
                if (y + 264.0 < viewport.y || y > viewport.y + viewport.height) { continue; }
                <Card session={session} index={State.order[at]}
                    bounds={Rect(x + float32(at % columns) * (cardWidth + 12.0), y, cardWidth, 264.0)}/>;
            }
        }}/>;
    if (!scroll.opened) { State.scroll = scroll.scroll_offset; }
}

function RowHeight(session: Session, index: s32, width: float32): float32 {
    const cached = State.CachedHeight(index, width);
    if (cached > 0n) { return float32(cached); }
    const row = Data.rows[index];
    if (row.kind === 0n) {
        State.height_cache[index] = TextHeight(session, {text: row.title, size: s32(22),
            bounds: Rect(0.0, 0.0, width - 24.0, 0.0), wrap: NativeText.Wrap.TextWrapAuto}) + 28n;
        return float32(State.height_cache[index]);
    }
    const heading: float32 = row.title === "" ? 0.0 :
        float32(TextHeight(session, {text: row.title, size: s32(16),
            bounds: Rect(0.0, 0.0, width - 24.0, 0.0), wrap: NativeText.Wrap.TextWrapAuto})) + 10.0;
    const body: float32 = row.body === "" ? 0.0 :
        float32(TextHeight(session, {text: row.body, size: s32(14),
            bounds: Rect(0.0, 0.0, width - 24.0, 0.0), wrap: NativeText.Wrap.TextWrapAuto}));
    let extra: float32 = 0.0;
    if (row.kind === 2n || row.kind === 3n || row.kind === 5n) { extra = 48.0; }
    if (row.kind === 4n) { extra = 48.0; }
    if (row.kind === 6n) { extra = 240.0; }
    State.height_cache[index] = s32(heading + body + extra + 32.0);
    return float32(State.height_cache[index]);
}

interface RowProps { session: Session; index: s32; bounds: Rectangle; }
function DocumentRow(p: RowProps): void {
    const row = Data.rows[p.index];
    const b = p.bounds;
    const key = u64(600000n + p.index * 16n);
    if (row.kind !== 0n) {
        <Box session={p.session} props={{key: key, bounds: Rect(b.x, b.y, b.width, b.height - 8.0),
            radius: 16.0, fill: ColorFromPacked(AppDark() ? u32(0x25232bffn) : u32(0xfffcfaffn))}}/>;
    }
    let y: float32 = b.y + 12.0;
    if (row.title !== "") {
        const size = row.kind === 0n ? s32(22) : s32(16);
        const height = float32(TextHeight(p.session, {text: row.title, size: size,
            bounds: Rect(0.0, 0.0, b.width - 24.0, 0.0), wrap: NativeText.Wrap.TextWrapAuto}));
        <Label session={p.session} id={key + 1n} text={row.title}
            bounds={Rect(b.x + 12.0, y, b.width - 24.0, height)} size={size}/>;
        y += height + 10.0;
    }
    if (row.kind === 4n) {
        let score = State.Empty64u8();
        <Label session={p.session} id={key + 2n} text={FormatInteger(s64(row.score), nativeSlice(score))}
            bounds={Rect(b.x + 12.0, y, b.width - 24.0, 38.0)} size={s32(28)}/>;
        y += 48.0;
    }
    if (row.body !== "") {
        const height = float32(TextHeight(p.session, {text: row.body, size: s32(14),
            bounds: Rect(0.0, 0.0, b.width - 24.0, 0.0), wrap: NativeText.Wrap.TextWrapAuto}));
        <Label session={p.session} id={key + 3n} text={row.body}
            bounds={Rect(b.x + 12.0, y, b.width - 24.0, height)} size={s32(14)}/>;
        y += height + 6.0;
    }
    if (row.kind === 2n && Action(p.session, s32(key + 4n), "Open source",
        Rect(b.x + 12.0, y, 150.0, 36.0), false)) { State.OpenLink(row.link); }
    if (row.kind === 3n && Action(p.session, s32(key + 4n), "Contract details",
        Rect(b.x + 12.0, y, 180.0, 36.0), false)) { State.OpenContract(row.target); }
    if (row.kind === 5n && Action(p.session, s32(key + 4n), "Copy address",
        Rect(b.x + 12.0, y, 160.0, 36.0), false)) {
        if (ClipboardCopy(row.body, s32(0))) { State.SetStatus("Address copied."); }
    }
    if (row.kind === 6n) {
        if (<Button session={p.session} props={{key: key + 4n, id: s32(key + 4n),
            label: State.monitor_stage > 0n ? "Checking on-chain…" : "Check on-chain now",
            bounds: Rect(b.x + 12.0, y, b.width - 24.0, 40.0),
            disabled: State.monitor_stage > 0n, tone: ButtonTone.ButtonToneAccent}}/>) { State.StartMonitor(); }
        <Label session={p.session} id={key + 5n} text={TextUntilNul(nativeSlice(State.monitor_status))}
            bounds={Rect(b.x + 12.0, y + 50.0, b.width - 24.0, 84.0)} size={s32(14)}/>;
        <Label session={p.session} id={key + 6n} text={TextUntilNul(nativeSlice(State.monitor_impl))}
            bounds={Rect(b.x + 12.0, y + 136.0, b.width - 24.0, 42.0)} size={s32(12)}/>;
        <Label session={p.session} id={key + 7n} text={TextUntilNul(nativeSlice(State.monitor_admin))}
            bounds={Rect(b.x + 12.0, y + 180.0, b.width - 24.0, 42.0)} size={s32(12)}/>;
    }
}

function Detail(session: Session, area: Rectangle): void {
    const contract = State.selected_contract >= 0n;
    const title = contract ? Data.contracts[State.selected_contract].name : Data.projects[State.selected_project].name;
    const start = contract ? Data.contracts[State.selected_contract].start : Data.projects[State.selected_project].start;
    const count = contract ? Data.contracts[State.selected_contract].count : Data.projects[State.selected_project].count;
    if (Action(session, 500040n, contract ? "Project overview" : "All projects",
        Rect(area.x + 16.0, area.y + 8.0, area.width - 32.0, 38.0), false)) { State.Back(); return; }
    let titleHeight = float32(TextHeight(session, {text: title, size: s32(26),
        bounds: Rect(0.0, 0.0, area.width - 32.0, 0.0), wrap: NativeText.Wrap.TextWrapAuto}));
    if (titleHeight < 40.0) { titleHeight = 40.0; }
    <Label session={session} id={500041n} text={title}
        bounds={Rect(area.x + 16.0, area.y + 56.0, area.width - 32.0, titleHeight)} size={s32(26)}/>;
    const viewport = Rect(area.x + 16.0, area.y + 66.0 + titleHeight, area.width - 32.0,
        area.height - 78.0 - titleHeight);
    let total: float32 = 0.0;
    for (let at = s32(0); at < count; at += 1n) { total += RowHeight(session, start + at, viewport.width); }
    const scroll = <Scroll session={session} props={{key: 500042n, bounds: viewport,
        content_height: s32(total), scroll_offset: State.scroll}}
        children={(result: NativeScroll.ScrollResult): void => {
            State.scroll = result.scroll_offset;
            let y: float32 = result.content.y;
            for (let at = s32(0); at < count; at += 1n) {
                const height = RowHeight(session, start + at, viewport.width);
                if (y + height >= viewport.y && y < viewport.y + viewport.height) {
                    <DocumentRow session={session} index={start + at}
                        bounds={Rect(viewport.x, y, viewport.width, height)}/>;
                }
                y += height;
            }
        }}/>;
    if (!scroll.opened) { State.scroll = scroll.scroll_offset; }
}

export function Draw(): void {
    const session = AppSession();
    const area = AppBounds();
    if (State.selected_project < 0n) { Catalog(session, area); }
    else { Detail(session, area); }
    if (State.status[0n] !== 0n) {
        <Box session={session} props={{key: 500090n,
            bounds: Rect(area.x + 16.0, area.y + area.height - 52.0, area.width - 32.0, 44.0),
            radius: 12.0, fill: ColorFromPacked(AppDark() ? u32(0x3a2e50ffn) : u32(0xeee5fbffn))}}/>;
        <Label session={session} id={500091n} text={TextUntilNul(nativeSlice(State.status))}
            bounds={Rect(area.x + 24.0, area.y + area.height - 46.0, area.width - 48.0, 36.0)} size={s32(14)}/>;
    }
}
