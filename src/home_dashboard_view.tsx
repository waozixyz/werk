import * as Home from "home";
import * as Model from "home_dashboard";
import * as Widgets from "home_widgets";
import * as NativeScroll from "kryon/scroll";
import * as NativeText from "kryon/text";
import * as NativeImage from "kryon/image";
import * as Up from "mingcute/mingcute_regular_up";
import * as Down from "mingcute/mingcute_regular_down";
import { ButtonEmphasis, ButtonTone, ControlSize, IconPlacement } from "kryon/control_props";
import { ColorFromPacked } from "kryon/drawing_props";
import { Rectangle } from "kryon/geometry";
import { Session } from "kryon/session";
import { TextAlign } from "kryon/text_align";
import { Ring, Circle, Shape } from "kryon/tsx/shape";
import { SvgIcon } from "kryon/tsx/svg_icon";
import { Box } from "kryon/tsx/box";
import { Button } from "kryon/tsx/button";
import { Image } from "kryon/tsx/image";
import { Reorder } from "kryon/tsx/reorder";
import { Scroll } from "kryon/tsx/scroll";
import { Text } from "kryon/tsx/text";
import { TextUntilNul } from "std/text_buffer";

let homeScroll: s32 = s32(0);
let homeHeight: s32 = s32(600);
let editorScroll: s32 = s32(0);

function Rect(x: float32, y: float32, width: float32, height: float32): Rectangle {
    return {x: x, y: y, width: width, height: height};
}

interface LabelProps { session: Session; id: u64; value: string; bounds: Rectangle; size: s32; center: boolean; }
function Label(p: LabelProps): void {
    <Text session={p.session} props={{key: p.id, text: p.value, bounds: p.bounds, size: p.size,
        align: p.center ? TextAlign.TextAlignCenter : TextAlign.TextAlignStart,
        wrap: NativeText.Wrap.TextWrapEllipsis}}/>;
}

function Detail(id: string): string {
    if (id === "pass") { return "Generate a password"; }
    if (id === "auth") { return "Open one-time codes"; }
    if (id === "calculator") { return "Start a calculation"; }
    if (id === "clock") { return "Time and timers"; }
    if (id === "calendar") { return "Open your calendar"; }
    if (id === "gallery") { return "Choose a photo folder"; }
    if (id === "workbook") { return "Open your workbooks"; }
    if (id === "taskmgr") { return "Manage running apps"; }
    if (id === "cove") { return "Compare crypto projects"; }
    return "Open tool";
}

interface ToolProps { session: Session; index: s32; bounds: Rectangle; }
interface SurfaceProps { session: Session; id: u64; bounds: Rectangle; radius: float32; accent: boolean; }
function CardSurface(p: SurfaceProps): void {
    const hovered = Widgets.DashboardHover(p.session, p.id);
    const focused = Widgets.DashboardFocus(p.session, p.id);
    <Box session={p.session} props={{key: p.id + 100n, bounds: p.bounds, radius: p.radius,
        fill: ColorFromPacked(Widgets.DashboardColor(p.accent || hovered)),
        border: focused ? ColorFromPacked(u32(0x9275e9ffn)) :
            hovered ? ColorFromPacked(u32(0xb49bdcffn)) : ColorFromPacked(u32(0))}}/>;
}

function Artwork(p: ToolProps): void {
    if (Home.HomeId(p.index) === "cove") {
        <SvgIcon session={p.session} props={{shape: Home.HomeIcon(p.index), bounds: p.bounds,
            color: ColorFromPacked(u32(0x9275e9ffn))}}/>;
        return;
    }
    <Image session={p.session} props={{key: u64(36000n + p.index),
        asset_path: Home.HomeMiniArtwork(p.index), alt_text: Home.HomeTitle(p.index),
        bounds: p.bounds, fit: NativeImage.ImageFit.ImageFitContain, smooth: true}}/>;
}

function Widget(p: ToolProps): boolean {
    const session = p.session;
    const b = p.bounds;
    const id = Home.HomeId(p.index);
    const key = u64(33000n + p.index);
    <CardSurface session={session} id={key} bounds={b} radius={20.0} accent={id === "pass"}/>;
    <Label session={session} id={key + 200n} value={Home.HomeTitle(p.index)}
        bounds={Rect(b.x + 16.0, b.y + 14.0, b.width - 32.0, 26.0)} size={s32(18)} center={false}/>;
    if (id === "clock" || id === "calendar") {
        const snapshot = Widgets.DashboardRead();
        if (id === "clock") {
            <Label session={session} id={key + 201n} value={TextUntilNul(nativeSlice(snapshot.time))}
                bounds={Rect(b.x + 16.0, b.y + 52.0, b.width - 24.0, 54.0)}
                size={b.width < 180.0 ? s32(38) : s32(48)} center={false}/>;
            <Label session={session} id={key + 202n} value={TextUntilNul(nativeSlice(snapshot.date))}
                bounds={Rect(b.x + 16.0, b.y + 112.0, b.width - 32.0, 22.0)} size={s32(13)} center={false}/>;
            const arcRadius: float32 = b.width * 0.43;
            const cx: float32 = b.x + b.width * 0.5;
            const cy: float32 = b.y + b.height - 8.0;
            <Ring session={session} props={{key: key + 204n, center: {x: cx, y: cy},
                inner_radius: arcRadius - 2.0, outer_radius: arcRadius,
                start_angle: 205.0, end_angle: 335.0, color: ColorFromPacked(u32(0xd8c7e5ffn))}}/>;
            <Circle session={session} props={{key: key + 205n,
                center: {x: cx + arcRadius * 0.65, y: cy - arcRadius * 0.76},
                radius: 5.0, fill: ColorFromPacked(u32(0xd2b3f3ffn))}}/>;
            <Ring session={session} props={{key: key + 206n, center: {x: cx, y: cy - 22.0},
                inner_radius: 7.0, outer_radius: 8.5, start_angle: 180.0, end_angle: 360.0,
                color: ColorFromPacked(u32(0x83738fffn))}}/>;
            <Shape session={session} props={{key: key + 207n,
                start: {x: cx - 12.0, y: cy - 22.0}, end: {x: cx + 12.0, y: cy - 22.0},
                thickness: 1.5, color: ColorFromPacked(u32(0x83738fffn))}}/>;
        } else {
            <Label session={session} id={key + 201n} value={TextUntilNul(nativeSlice(snapshot.month))}
                bounds={Rect(b.x + 16.0, b.y + 46.0, b.width - 32.0, 24.0)} size={s32(13)} center={false}/>;
            <Label session={session} id={key + 202n} value={TextUntilNul(nativeSlice(snapshot.date))}
                bounds={Rect(b.x + 16.0, b.y + 77.0, b.width - 32.0, 24.0)} size={s32(16)} center={false}/>;
            const step: float32 = (b.width - 24.0) / 7.0;
            for (let at = s32(0); at < s32(7); at += 1n) {
                const x = b.x + 12.0 + float32(at) * step;
                <Label session={session} id={key + u64(210n + at)} value={TextUntilNul(nativeSlice(snapshot.weekdays[at]))}
                    bounds={Rect(x, b.y + b.height - 72.0, step, 20.0)} size={s32(11)} center={true}/>;
                if (snapshot.first + at === snapshot.day) {
                    <Box session={session} props={{key: key + 250n, radius: 10.0,
                        fill: ColorFromPacked(Widgets.DashboardColor(true)),
                        bounds: Rect(x, b.y + b.height - 48.0, step, 30.0)}}/>;
                }
                <Label session={session} id={key + u64(230n + at)} value={TextUntilNul(nativeSlice(snapshot.days[at]))}
                    bounds={Rect(x, b.y + b.height - 43.0, step, 22.0)} size={s32(12)} center={true}/>;
            }
        }
    } else if (id === "gallery") {
        const photos = Widgets.DashboardPhotos();
        const first = TextUntilNul(nativeSlice(photos.paths[0n]));
        const second = TextUntilNul(nativeSlice(photos.paths[1n]));
        if (first !== "") {
            const photoHeight: float32 = (b.height - 78.0) * 0.5;
            <Image session={session} props={{key: key + 201n, asset_path: first, alt_text: "Photo preview",
                bounds: Rect(b.x + 16.0, b.y + 52.0, b.width - 32.0, second === "" ? b.height - 70.0 : photoHeight),
                radius: 12.0, fit: NativeImage.ImageFit.ImageFitCover, smooth: true}}/>;
            if (second !== "") {
                <Image session={session} props={{key: key + 202n, asset_path: second, alt_text: "Photo preview",
                    bounds: Rect(b.x + 16.0, b.y + 60.0 + photoHeight, b.width - 32.0, photoHeight),
                    radius: 12.0, fit: NativeImage.ImageFit.ImageFitCover, smooth: true}}/>;
            }
        } else {
            <Artwork session={session} index={p.index}
                bounds={Rect(b.x + (b.width - 72.0) * 0.5, b.y + 55.0, 72.0, 72.0)}/>;
            <Label session={session} id={key + 203n} value="Choose a folder"
                bounds={Rect(b.x + 12.0, b.y + b.height - 46.0, b.width - 24.0, 28.0)} size={s32(13)} center={true}/>;
        }
    } else {
        <Artwork session={session} index={p.index}
            bounds={Rect(b.x + (b.width - 80.0) * 0.5, b.y + 52.0, 80.0, 80.0)}/>;
        <Label session={session} id={key + 201n} value={Detail(id)}
            bounds={Rect(b.x + 12.0, b.y + b.height - 48.0, b.width - 24.0, 30.0)} size={s32(13)} center={true}/>;
    }
    return <Button session={session} props={{key: key, id: s32(33000n + p.index),
        bounds: b, label: Home.HomeTitle(p.index), detail: Detail(id), invisible: true}}/>;
}

function DashboardContent(session: Session, bounds: Rectangle): s32 {
    const tools = Model.DashboardTools();
    let widgetCount = s32(0);
    let pinCount = s32(0);
    for (let at = s32(0); at < tools.count; at += 1n) {
        const mode = Model.DashboardMode(tools.indices[at]);
        if (mode === s32(Model.DASHBOARD_WIDGET)) { widgetCount += 1n; }
        if (mode === s32(Model.DASHBOARD_PINNED)) { pinCount += 1n; }
    }
    let columns = s32(2);
    if (bounds.width >= 600.0) { columns = s32(3); }
    if (bounds.width >= 900.0) { columns = s32(4); }
    if (bounds.width < 300.0) { columns = s32(1); }
    const gap: float32 = 12.0;
    const width: float32 = (bounds.width - gap * float32(columns - 1n)) / float32(columns);
    const height: float32 = 210.0;
    let opened = s32(-1);
    let widgetAt = s32(0);
    for (let at = s32(0); at < tools.count; at += 1n) {
        const index = tools.indices[at];
        if (Model.DashboardMode(index) !== s32(Model.DASHBOARD_WIDGET)) { continue; }
        const x = bounds.x + float32(widgetAt % columns) * (width + gap);
        const widgetY: float32 = bounds.y + float32(widgetAt / columns) * (height + gap);
        if (<Widget session={session} index={index} bounds={Rect(x, widgetY, width, height)}/>) { opened = index; }
        widgetAt += 1n;
    }
    let y: float32 = bounds.y;
    if (widgetCount > s32(0)) { y += float32((widgetCount + columns - 1n) / columns) * (height + gap); }
    if (widgetCount + pinCount === s32(0)) {
        <Label session={session} id={u64(33991)} value="Your home is clear"
            bounds={Rect(bounds.x, y + 40.0, bounds.width, 32.0)} size={s32(24)} center={false}/>;
        <Label session={session} id={u64(33992)} value="Use Edit to add widgets or pin tools."
            bounds={Rect(bounds.x, y + 80.0, bounds.width, 28.0)} size={s32(14)} center={false}/>;
        y += 140.0;
    }
    homeHeight = s32(y - bounds.y + 20.0);
    return opened;
}

// Navigation stays outside the widget scroll, in the owner's saved order.
function NavigationColumns(width: float32, count: s32): s32 {
    let columns = s32((width + 12.0) / 76.0);
    if (columns < s32(1)) { columns = s32(1); }
    if (columns > count) { columns = count; }
    return columns;
}

function NavigationCount(): s32 {
    const tools = Model.DashboardTools();
    let count = s32(0);
    for (let at = s32(0); at < tools.count; at += 1n) {
        if (Model.DashboardMode(tools.indices[at]) === s32(Model.DASHBOARD_PINNED)) { count += 1n; }
    }
    return count;
}

function BottomNavigation(session: Session, bounds: Rectangle, count: s32): s32 {
    const tools = Model.DashboardTools();
    const columns = NavigationColumns(bounds.width, count);
    const gap: float32 = 12.0;
    let width: float32 = (bounds.width - gap * float32(columns - 1n)) / float32(columns);
    if (width > 112.0) { width = 112.0; }
    let pinAt = s32(0);
    let opened = s32(-1);
    for (let at = s32(0); at < tools.count; at += 1n) {
        const index = tools.indices[at];
        if (Model.DashboardMode(index) !== s32(Model.DASHBOARD_PINNED)) { continue; }
        const row = pinAt / columns;
        let inRow = count - row * columns;
        if (inRow > columns) { inRow = columns; }
        const left: float32 = bounds.x + (bounds.width - float32(inRow) * width - float32(inRow - 1n) * gap) * 0.5;
        const b = Rect(left + float32(pinAt % columns) * (width + gap),
            bounds.y + float32(row) * 92.0, width, 80.0);
        const key = u64(34000n + index);
        <CardSurface session={session} id={key} bounds={b} radius={18.0} accent={false}/>;
        <Artwork session={session} index={index}
            bounds={Rect(b.x + (b.width - 32.0) * 0.5, b.y + 10.0, 32.0, 32.0)}/>;
        <Label session={session} id={key + 600n} value={Home.HomeTitle(index)}
            bounds={Rect(b.x + 3.0, b.y + 50.0, b.width - 6.0, 22.0)} size={s32(12)} center={true}/>;
        if (<Button session={session} props={{key: key, id: s32(key), label: Home.HomeTitle(index),
            bounds: b, invisible: true}}/>) { opened = index; }
        pinAt += 1n;
    }
    return opened;
}

function EditorContent(session: Session, view: NativeScroll.ScrollResult): void {
    const b = view.content;
    const tools = Model.DashboardTools();
    <Label session={session} id={u64(35002)} value="Drag to rearrange, or use the arrows."
        bounds={Rect(b.x, b.y + 8.0, b.width, 24.0)} size={s32(13)} center={false}/>;
    <Label session={session} id={u64(35005)} value={Model.DashboardStatus()}
        bounds={Rect(b.x, b.y + 46.0, b.width - 140.0, 24.0)} size={s32(13)} center={false}/>;
    if (<Button session={session} props={{key: u64(35004), id: s32(35004), label: "Reset layout",
        bounds: Rect(b.x + b.width - 136.0, b.y + 36.0, 136.0, 38.0), emphasis: ButtonEmphasis.ButtonEmphasisGhost}}/>) {
        Model.DashboardReset();
    }
    const top = b.y + 86.0;
    for (let at = s32(0); at < tools.count; at += 1n) {
        const index = tools.indices[at];
        const key = u64(35100n + index * 16n);
        const y = top + float32(at) * 76.0;
        <Box session={session} props={{key: key, bounds: Rect(b.x, y, b.width, 68.0),
            radius: 14.0, fill: ColorFromPacked(Widgets.DashboardColor(false))}}/>;
        <Artwork session={session} index={index} bounds={Rect(b.x + 32.0, y + 10.0, 24.0, 24.0)}/>;
        <Label session={session} id={key + 1n} value={Home.HomeTitle(index)}
            bounds={Rect(b.x + 64.0, y + 6.0, b.width < 340.0 ? 76.0 : 108.0, 24.0)} size={s32(14)} center={false}/>;
        if (<Button session={session} props={{key: key + 2n, id: s32(key + 2n), label: "Move up",
            icon_shape: Up.Shape, icon_only: true, disabled: at === s32(0),
            emphasis: ButtonEmphasis.ButtonEmphasisGhost,
            bounds: Rect(b.x + 64.0, y + 32.0, 36.0, 32.0)}}/>) { Model.DashboardMove(index, s32(-1)); }
        if (<Button session={session} props={{key: key + 3n, id: s32(key + 3n), label: "Move down",
            icon_shape: Down.Shape, icon_only: true, disabled: at === tools.count - 1n,
            emphasis: ButtonEmphasis.ButtonEmphasisGhost,
            bounds: Rect(b.x + 104.0, y + 32.0, 36.0, 32.0)}}/>) { Model.DashboardMove(index, s32(1)); }
        const optionStart: float32 = b.width < 340.0 ? 144.0 : 176.0;
        const optionWidth: float32 = (b.width - optionStart - 12.0) / 3.0;
        for (let mode = s32(0); mode < s32(3); mode += 1n) {
            const value = mode === s32(0) ? s32(Model.DASHBOARD_WIDGET) :
                (mode === s32(1) ? s32(Model.DASHBOARD_PINNED) : s32(Model.DASHBOARD_HIDDEN));
            const selected = Model.DashboardMode(index) === value;
            if (<Button session={session} props={{key: key + u64(4n + mode), id: s32(key + u64(4n + mode)),
                label: mode === s32(0) ? "Widget" : (mode === s32(1) ? "Pinned" : "Hidden"),
                selected: selected, fit_content: true,
                tone: selected ? ButtonTone.ButtonToneAccent : ButtonTone.ButtonToneNeutral,
                emphasis: selected ? ButtonEmphasis.ButtonEmphasisFilled : ButtonEmphasis.ButtonEmphasisSoft,
                bounds: Rect(b.x + optionStart + float32(mode) * (optionWidth + 4.0), y + 16.0, optionWidth, 38.0)}}/>) {
                Model.DashboardSetMode(index, value);
            }
        }
    }
    const dragItems = Widgets.DashboardDragItems(b.x, top, b.width, 76.0);
    const drag = <Reorder session={session} props={{id: s32(34999), bounds: view.viewport,
        handle_width: s32(32), handle_height: s32(48), scroll_offset: view.scroll_offset,
        max_scroll: view.max_scroll, viewport_top: s32(view.viewport.y),
        viewport_bottom: s32(view.viewport.y + view.viewport.height)}}
        items={nativeSlice(dragItems.items, s32(0), tools.count)}/>;
    if (drag.committed !== s32(0) && drag.from_index >= s32(0) && drag.from_index < tools.count) {
        Model.DashboardMove(tools.indices[drag.from_index], drag.to_index - drag.from_index);
    }
    if (drag.active !== s32(0)) { editorScroll = drag.scroll_offset; }
}

export function DrawDashboard(session: Session, area: Rectangle): s32 {
    const editing = Model.DashboardEditing();
    const margin: float32 = area.width < 360.0 ? 12.0 : 20.0;
    let width: float32 = area.width - margin * 2.0;
    if (width > 1100.0) { width = 1100.0; }
    const bounds = Rect(area.x + (area.width - width) * 0.5, area.y + 12.0, width, area.height - 12.0);
    const pinCount = editing ? s32(0) : NavigationCount();
    let navHeight: float32 = 0.0;
    if (pinCount > s32(0)) {
        const columns = NavigationColumns(width, pinCount);
        navHeight = float32((pinCount + columns - 1n) / columns) * 92.0;
    }
    const scrollBounds = Rect(bounds.x, bounds.y, bounds.width, bounds.height - navHeight);
    let opened = s32(-1);
    const scroll = <Scroll session={session} props={{key: editing ? u64(34991) : u64(34990),
        bounds: scrollBounds, content_height: editing ? s32(98n + Model.DashboardTools().count * 76n) : homeHeight,
        scroll_offset: editing ? editorScroll : homeScroll}}
        children={(view: NativeScroll.ScrollResult): void => {
            if (editing) {
                editorScroll = view.scroll_offset;
                EditorContent(session, view);
            } else {
                homeScroll = view.scroll_offset;
                opened = DashboardContent(session, view.content);
            }
        }}/>;
    if (!scroll.opened) {
        if (editing) { editorScroll = scroll.scroll_offset; } else { homeScroll = scroll.scroll_offset; }
    }
    if (pinCount > s32(0)) {
        const selected = BottomNavigation(session,
            Rect(bounds.x, bounds.y + bounds.height - navHeight + 4.0, width, navHeight), pinCount);
        if (selected >= s32(0)) { opened = selected; }
    }
    return opened;
}

export function RefreshDashboard(): void { Widgets.DashboardRefresh(); }

export function ButtonFocused(session: Session, key: u64): boolean { return Widgets.DashboardFocus(session, key); }

// Mini Home keeps the original square-tile layout and native catalog policy.
export function DrawMiniHome(session: Session, bounds: Rectangle): s32 {
    const tools = Home.HomeMiniTools();
    const count = tools.count;
    if (count === 0n) { return -1n; }
    const gap = float32(12.0);
    const area = Rect(bounds.x + 16.0, bounds.y + 16.0, bounds.width - 32.0, bounds.height - 32.0);
    let columns = s32(1);
    let best = float32(0.0);
    for (let choice = s32(1); choice <= count; choice += 1n) {
        const rows = (count + choice - 1n) / choice;
        const width = (area.width - gap * float32(choice - 1n)) / float32(choice);
        const height = (area.height - gap * float32(rows - 1n)) / float32(rows);
        const shape = width < height ? width / height : height / width;
        if (shape > best) {
            best = shape;
            columns = choice;
        }
    }
    const rows = (count + columns - 1n) / columns;
    let width = (area.width - gap * float32(columns - 1n)) / float32(columns);
    let height = (area.height - gap * float32(rows - 1n)) / float32(rows);
    if (width > 240.0) { width = 240.0; }
    if (height > 240.0) { height = 240.0; }
    const left = area.x + (area.width - width * float32(columns) - gap * float32(columns - 1n)) * 0.5;
    const top = area.y + (area.height - height * float32(rows) - gap * float32(rows - 1n)) * 0.5;
    let opened = s32(-1);
    for (let at = s32(0); at < count; at += 1n) {
        const index = tools.indices[at];
        const picture = Home.HomeMiniArtwork(index);
        if (<Button session={session} props={{key: u64(31000n + at), id: 31000n + at,
            label: Home.HomeTitle(index),
            icon_shape: picture === "" ? Home.HomeIcon(index) : "",
            image: {asset_path: picture, alt_text: Home.HomeTitle(index)},
            icon_placement: IconPlacement.IconPlacementAbove,
            size: ControlSize.ControlSizeLarge, fit_content: true,
            tone: ButtonTone.ButtonToneNeutral, emphasis: ButtonEmphasis.ButtonEmphasisSoft,
            bounds: Rect(left + float32(at % columns) * (width + gap),
                top + float32(at / columns) * (height + gap), width, height)}}/>) {
            opened = index;
        }
    }
    return opened;
}

