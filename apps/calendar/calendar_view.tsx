import { Session } from "kryon/session";
import * as State from "calendar";
import * as NativeBox from "kryon/box";
import { Box } from "kryon/tsx/box";
import * as NativeButton from "kryon/button";
import { Button } from "kryon/tsx/button";
import * as NativeCheckbox from "kryon/checkbox";
import { Checkbox } from "kryon/tsx/checkbox";
import * as NativeScroll from "kryon/scroll";
import { Scroll } from "kryon/tsx/scroll";
import * as NativeText from "kryon/text";
import { Text } from "kryon/tsx/text";
import * as NativeTextField from "kryon/text_field";
import { ControlledTextField as TextField } from "kryon/tsx/text_field";
import * as Icon from "mingcute/mingcute_regular_calendar";
import { AgendaItem, AppendNumber, AppendText, BuildMonthGrid, COLOR_COUNT, CivilFromDays, CollectAgenda, CopyField, DateEventCount, DaysFromCivil, DeleteEvent, EventsOnDate, FormatDateISO, FormatDateLong, GridCell, MonthName, MonthShortName, REPEAT_NONE, RecurrenceLabel, StepMonth, VIEW_AGENDA, VIEW_MONTH, VIEW_WEEK, WeekStartDays, WeekdayShortName } from "calendar_model";
import { AppBounds, AppDark, AppFieldInput, AppKeyboard, AppSession } from "kryon/app_context";
import { Color } from "kryon/drawing_props";
import { Rectangle } from "kryon/geometry";
import { ButtonEmphasis, ButtonTone, ControlSize } from "kryon/control_props";
import { TextAlign } from "kryon/text_align";
import { TextUntilNul } from "std/text_buffer";

export function DrawField(id: s32, label: string, buffer: u8[], state: NativeRef<State.FieldState>, bounds: Rectangle): boolean {
    let snapshot = State.Empty512u8();
    CopyField(nativeSlice(snapshot), TextUntilNul(buffer));
    let props: NativeTextField.Props = {};
    props.key = u64((s32(900) + id));
    props.focus_id = s32(900) + id;
    props.bounds = bounds;
    props.label = label;
    props.value = TextUntilNul(nativeSlice(snapshot));
    props.cursor = state.cursor;
    props.anchor = state.anchor;
    props.scroll_x = state.scroll_x;
    props.focused = State.focused_field === id;
    props.max_bytes = s32(buffer.count) - s32(1);
    props.max_codepoints = props.max_bytes;
    if (props.focused) {
        props.input = AppFieldInput();
    }
    let result = <TextField session={State.session} props={props}/>;
    state.cursor = result.cursor;
    state.anchor = result.anchor;
    state.scroll_x = result.scroll_x;
    let changed = State.ApplyEdit(buffer, result.edit);
    if (result.focused) {
        State.focused_field = id;
    }
    if (result.escaped && State.focused_field === id) {
        State.focused_field = s32(0);
    }
    return changed;
}

export function Action(id: s32, label: string, bounds: Rectangle, accent: boolean): boolean {
    let props: NativeButton.Props = {};
    props.key = u64(id);
    props.id = id;
    props.bounds = bounds;
    props.label = label;
    props.size = ControlSize.ControlSizeSmall;
    props.tone = (accent ? ButtonTone.ButtonToneAccent : ButtonTone.ButtonToneNeutral);
    props.emphasis = (accent ? ButtonEmphasis.ButtonEmphasisFilled : ButtonEmphasis.ButtonEmphasisSoft);
    return <Button session={State.session} props={props}/>;
}

export function DangerAction(id: s32, label: string, bounds: Rectangle): boolean {
    let props: NativeButton.Props = {};
    props.key = u64(id);
    props.id = id;
    props.bounds = bounds;
    props.label = label;
    props.size = ControlSize.ControlSizeSmall;
    props.tone = ButtonTone.ButtonToneDanger;
    props.emphasis = ButtonEmphasis.ButtonEmphasisFilled;
    return <Button session={State.session} props={props}/>;
}

export function DrawText(key: u64, value: string, bounds: Rectangle, size: s32, align: TextAlign): void {
    <Text session={State.session} props={{key: key, bounds: bounds, text: value, size: size, align: align, wrap: NativeText.Wrap.TextWrapEllipsis}}/>;
}

export function DrawEventRow(row_id: s32, ev_index: s32, bounds: Rectangle, show_date: boolean, y: s64, m: s32, d: s32): boolean {
    let ev = nativeRef(State.store.events[ev_index]);
    let dark = AppDark();
    let card_bg: Color = (dark ? {r: u8(38), g: u8(41), b: u8(48), a: u8(255)} : {r: u8(242), g: u8(245), b: u8(250), a: u8(255)});
    let border: Color = (dark ? {r: u8(66), g: u8(71), b: u8(87), a: u8(255)} : {r: u8(214), g: u8(219), b: u8(232), a: u8(255)});
    let base_key = u64((s32(5000) + row_id * s32(10)));
    <Box session={State.session} props={{key: base_key, bounds: bounds, fill: card_bg, border: border, radius: float32(8.0)}}/>;
    <Box session={State.session} props={{key: base_key + u64(1), bounds: {x: bounds.x + float32(2.0), y: bounds.y + float32(6.0), width: float32(5.0), height: bounds.height - float32(12.0)}, fill: State.SwatchColor(ev.color), radius: float32(2.5)}}/>;
    let time_buf = State.Empty32u8();
    let meta_buf = State.Empty160u8();
    let used: s32 = s32(0);
    if (show_date) {
        let iso = State.Empty16u8();
        used = AppendText(nativeSlice(meta_buf), used, FormatDateISO(y, m, d, nativeSlice(iso)));
        used = AppendText(nativeSlice(meta_buf), used, "  ");
    }
    used = AppendText(nativeSlice(meta_buf), used, State.FormatEventTimeRange(ev, nativeSlice(time_buf)));
    if (ev.recurrence !== REPEAT_NONE) {
        used = AppendText(nativeSlice(meta_buf), used, "  [");
        used = AppendText(nativeSlice(meta_buf), used, RecurrenceLabel(ev.recurrence));
        used = AppendText(nativeSlice(meta_buf), used, "]");
    }
    let loc = TextUntilNul(nativeSlice(ev.location));
    if (loc.count > s32(0)) {
        used = AppendText(nativeSlice(meta_buf), used, "  @ ");
        used = AppendText(nativeSlice(meta_buf), used, loc);
    }
    let text_w = bounds.width - float32(78.0);
    DrawText(base_key + u64(2), TextUntilNul(nativeSlice(ev.title)), {x: bounds.x + float32(14.0), y: bounds.y + float32(6.0), width: text_w, height: float32(20.0)}, s32(14), TextAlign.TextAlignStart);
    DrawText(base_key + u64(3), TextView(nativeSlice(meta_buf, 0n, used)), {x: bounds.x + float32(14.0), y: bounds.y + float32(27.0), width: text_w, height: float32(18.0)}, s32(12), TextAlign.TextAlignStart);
    return Action(s32(6000) + row_id, "Edit", {x: bounds.x + bounds.width - float32(58.0), y: bounds.y + float32(10.0), width: float32(50.0), height: float32(30.0)}, false);
}

export function DrawMonthView(area: Rectangle): void {
    let today = State.TodayCivil();
    let nav_y = area.y;
    if (Action(s32(100), "<", {x: area.x, y: nav_y, width: float32(34.0), height: float32(32.0)}, false)) {
        let step = StepMonth(State.display_year, State.display_month, -s32(1));
        State.display_year = step.year;
        State.display_month = step.month;
    }
    if (Action(s32(101), ">", {x: area.x + float32(38.0), y: nav_y, width: float32(34.0), height: float32(32.0)}, false)) {
        let step = StepMonth(State.display_year, State.display_month, s32(1));
        State.display_year = step.year;
        State.display_month = step.month;
    }
    let title_buf = State.Empty48u8();
    let tu = AppendText(nativeSlice(title_buf), s32(0), MonthName(State.display_month));
    tu = AppendText(nativeSlice(title_buf), tu, " ");
    tu = AppendNumber(nativeSlice(title_buf), tu, State.display_year);
    DrawText(u64(102), TextView(nativeSlice(title_buf, 0n, tu)), {x: area.x + float32(78.0), y: nav_y + float32(5.0), width: area.width - float32(216.0), height: float32(24.0)}, s32(16), TextAlign.TextAlignCenter);
    if (Action(s32(103), "Today", {x: area.x + area.width - float32(134.0), y: nav_y, width: float32(58.0), height: float32(32.0)}, false)) {
        State.JumpToday();
    }
    if (Action(s32(104), (State.store.week_starts_monday ? "Mon" : "Sun"), {x: area.x + area.width - float32(72.0), y: nav_y, width: float32(36.0), height: float32(32.0)}, false)) {
        State.store.week_starts_monday = !State.store.week_starts_monday;
        State.dirty = true;
        State.SaveCalendar();
    }
    if (Action(s32(105), "+", {x: area.x + area.width - float32(32.0), y: nav_y, width: float32(32.0), height: float32(32.0)}, true)) {
        State.OpenNewEvent(State.selected_year, State.selected_month, State.selected_day);
    }
    let wd_y = nav_y + float32(38.0);
    let col_w = area.width / float32(7.0);
    for (let col = s32(0); col <= s32(6); col += s32(1)) {
        let wd_idx = (State.store.week_starts_monday ? (s32(col) + s32(1)) % s32(7) : s32(col));
        DrawText(u64((s32(110) + col)), WeekdayShortName(wd_idx), {x: area.x + float32(col) * col_w, y: wd_y, width: col_w, height: float32(18.0)}, s32(12), TextAlign.TextAlignCenter);
    }
    let grid = State.Empty42GridCell();
    BuildMonthGrid(State.display_year, State.display_month, State.store.week_starts_monday, nativeSlice(grid));
    let grid_y = wd_y + float32(22.0);
    let cell_h: float32 = float32(38.0);
    if (area.height < float32(480.0)) {
        cell_h = float32(32.0);
    }
    let dark = AppDark();
    let today_border: Color = {r: u8(56), g: u8(140), b: u8(235), a: u8(255)};
    let dot_color: Color = {r: u8(61), g: u8(173), b: u8(115), a: u8(255)};
    let muted_fill: Color = (dark ? {r: u8(28), g: u8(31), b: u8(36), a: u8(255)} : {r: u8(245), g: u8(247), b: u8(250), a: u8(255)});
    for (let idx = s32(0); idx <= s32(41); idx += s32(1)) {
        let row = idx / s32(7);
        let col = idx % s32(7);
        let cell = grid[idx];
        let cx = area.x + float32(col) * col_w + float32(1.5);
        let cy = grid_y + float32(row) * cell_h + float32(1.5);
        let cw = col_w - float32(3.0);
        let ch = cell_h - float32(3.0);
        let is_sel = cell.year === State.selected_year && cell.month === State.selected_month && cell.day === State.selected_day;
        let is_today = cell.year === today.year && cell.month === today.month && cell.day === today.day;
        let ev_count = DateEventCount(nativeRef(State.store), cell.year, cell.month, cell.day);
        if (!cell.in_month && !is_sel) {
            <Box session={State.session} props={{key: u64((s32(200) + idx)), bounds: {x: cx, y: cy, width: cw, height: ch}, fill: muted_fill, radius: float32(6.0)}}/>;
        }
        let label_buf = State.Empty16u8();
        let lu = AppendNumber(nativeSlice(label_buf), s32(0), s64(cell.day));
        if (ev_count > s32(0)) {
            lu = AppendText(nativeSlice(label_buf), lu, "*");
        }
        let props: NativeButton.Props = {};
        props.key = u64((s32(300) + idx));
        props.id = s32(300) + s32(idx);
        props.bounds = {x: cx, y: cy, width: cw, height: ch};
        props.label = TextView(nativeSlice(label_buf, 0n, lu));
        props.size = ControlSize.ControlSizeSmall;
        props.tone = (is_sel ? ButtonTone.ButtonToneAccent : ButtonTone.ButtonToneNeutral);
        props.emphasis = (is_sel ? ButtonEmphasis.ButtonEmphasisFilled : ((cell.in_month ? ButtonEmphasis.ButtonEmphasisSoft : ButtonEmphasis.ButtonEmphasisGhost)));
        if (<Button session={State.session} props={props}/>) {
            State.selected_year = cell.year;
            State.selected_month = cell.month;
            State.selected_day = cell.day;
            State.display_year = cell.year;
            State.display_month = cell.month;
            State.day_scroll_y = s32(0);
        }
        if (is_today && !is_sel) {
            <Box session={State.session} props={{key: u64((s32(400) + idx)), bounds: {x: cx, y: cy, width: cw, height: ch}, border: today_border, radius: float32(6.0)}}/>;
        }
        if (ev_count > s32(0)) {
            <Box session={State.session} props={{key: u64((s32(450) + idx)), bounds: {x: cx + cw * float32(0.5) - float32(3.0), y: cy + ch - float32(5.0), width: float32(6.0), height: float32(3.0)}, fill: (is_sel ? {r: u8(255), g: u8(255), b: u8(255), a: u8(230)} : dot_color), radius: float32(1.5)}}/>;
        }
    }
    let panel_y = grid_y + cell_h * float32(6.0) + float32(10.0);
    let date_buf = State.Empty64u8();
    DrawText(u64(500), FormatDateLong(State.selected_year, State.selected_month, State.selected_day, nativeSlice(date_buf)), {x: area.x, y: panel_y + float32(4.0), width: area.width - float32(102.0), height: float32(22.0)}, s32(15), TextAlign.TextAlignStart);
    if (Action(s32(501), "+ Event", {x: area.x + area.width - float32(94.0), y: panel_y, width: float32(94.0), height: float32(30.0)}, true)) {
        State.OpenNewEvent(State.selected_year, State.selected_month, State.selected_day);
    }
    let list_y = panel_y + float32(36.0);
    let list_h = area.y + area.height - list_y;
    if (list_h < float32(56.0)) {
        list_h = float32(56.0);
    }
    let day_events = State.Empty64s32();
    let found = EventsOnDate(nativeRef(State.store), State.selected_year, State.selected_month, State.selected_day, nativeSlice(day_events));
    if (found === s32(0)) {
        DrawText(u64(502), "No events scheduled for this day.", {x: area.x + float32(4.0), y: list_y + float32(10.0), width: area.width - float32(8.0), height: float32(22.0)}, s32(13), TextAlign.TextAlignStart);
        return;
    }
    let row_h: float32 = float32(54.0);
    let content_h = s32((float32(found) * row_h)) + s32(8);
    if (content_h < s32(list_h)) {
        content_h = s32(list_h);
    }
    let list_bounds: Rectangle = {x: area.x, y: list_y, width: area.width, height: list_h};
    const scroll = <Scroll session={State.session} props={{key: u64(505), bounds: list_bounds, scroll_offset: State.day_scroll_y, content_height: content_h, scale: float32(1.0)}} children={(scroll: NativeScroll.ScrollResult): void => {
        State.day_scroll_y = scroll.scroll_offset;
        for (let i = s32(0); i <= found - s32(1); i += s32(1)) {
            let y = scroll.content.y + float32(i) * row_h;
            if (DrawEventRow(s32(i), day_events[i], {x: scroll.content.x, y: y, width: scroll.content.width - float32(10.0), height: row_h - float32(4.0)}, false, State.selected_year, State.selected_month, State.selected_day)) {
                State.OpenEditEvent(day_events[i]);
            }
        }
    }}/>;
    if (!scroll.opened) { State.day_scroll_y = scroll.scroll_offset; }
}

export function DrawWeekView(area: Rectangle): void {
    let sel_days = DaysFromCivil(State.selected_year, State.selected_month, State.selected_day);
    let start_days = WeekStartDays(sel_days, State.store.week_starts_monday);
    let start_c = CivilFromDays(start_days);
    let end_c = CivilFromDays(start_days + s32(6));
    let today = State.TodayCivil();
    let nav_y = area.y;
    if (Action(s32(150), "<", {x: area.x, y: nav_y, width: float32(34.0), height: float32(32.0)}, false)) {
        let c = CivilFromDays(sel_days - s32(7));
        State.selected_year = c.year;
        State.selected_month = c.month;
        State.selected_day = c.day;
        State.display_year = c.year;
        State.display_month = c.month;
    }
    if (Action(s32(151), ">", {x: area.x + float32(38.0), y: nav_y, width: float32(34.0), height: float32(32.0)}, false)) {
        let c = CivilFromDays(sel_days + s32(7));
        State.selected_year = c.year;
        State.selected_month = c.month;
        State.selected_day = c.day;
        State.display_year = c.year;
        State.display_month = c.month;
    }
    let range_buf = State.Empty64u8();
    let ru = AppendNumber(nativeSlice(range_buf), s32(0), s64(start_c.day));
    ru = AppendText(nativeSlice(range_buf), ru, " ");
    ru = AppendText(nativeSlice(range_buf), ru, MonthShortName(start_c.month));
    ru = AppendText(nativeSlice(range_buf), ru, " - ");
    ru = AppendNumber(nativeSlice(range_buf), ru, s64(end_c.day));
    ru = AppendText(nativeSlice(range_buf), ru, " ");
    ru = AppendText(nativeSlice(range_buf), ru, MonthShortName(end_c.month));
    ru = AppendText(nativeSlice(range_buf), ru, " ");
    ru = AppendNumber(nativeSlice(range_buf), ru, end_c.year);
    DrawText(u64(152), TextView(nativeSlice(range_buf, 0n, ru)), {x: area.x + float32(76.0), y: nav_y + float32(5.0), width: area.width - float32(176.0), height: float32(24.0)}, s32(15), TextAlign.TextAlignCenter);
    if (Action(s32(153), "Today", {x: area.x + area.width - float32(96.0), y: nav_y, width: float32(58.0), height: float32(32.0)}, false)) {
        State.JumpToday();
    }
    if (Action(s32(154), "+", {x: area.x + area.width - float32(34.0), y: nav_y, width: float32(34.0), height: float32(32.0)}, true)) {
        State.OpenNewEvent(State.selected_year, State.selected_month, State.selected_day);
    }
    let list_y = nav_y + float32(40.0);
    let list_h = area.y + area.height - list_y;
    if (list_h < float32(60.0)) {
        list_h = float32(60.0);
    }
    let list_bounds: Rectangle = {x: area.x, y: list_y, width: area.width, height: list_h};
    let day_counts = State.Empty7s32();
    let total_h: float32 = float32(8.0);
    for (let d = s32(0); d <= s32(6); d += s32(1)) {
        let c = CivilFromDays(start_days + s64(d));
        day_counts[d] = DateEventCount(nativeRef(State.store), c.year, c.month, c.day);
        total_h += float32(34.0) + ((day_counts[d] > s32(0) ? float32(day_counts[d]) * float32(54.0) : float32(26.0))) + float32(6.0);
    }
    let content_h = s32(total_h);
    if (content_h < s32(list_h)) {
        content_h = s32(list_h);
    }
    const scroll = <Scroll session={State.session} props={{key: u64(160), bounds: list_bounds, scroll_offset: State.week_scroll_y, content_height: content_h, scale: float32(1.0)}} children={(scroll: NativeScroll.ScrollResult): void => {
        State.week_scroll_y = scroll.scroll_offset;
        let cur_y = scroll.content.y;
        let cw = scroll.content.width - float32(10.0);
        let row_counter: s32 = s32(100);
        let day_events = State.Empty32s32();
        for (let d = s32(0); d <= s32(6); d += s32(1)) {
            let c = CivilFromDays(start_days + s64(d));
            let is_today = c.year === today.year && c.month === today.month && c.day === today.day;
            let is_sel = c.year === State.selected_year && c.month === State.selected_month && c.day === State.selected_day;
            let hdr_buf = State.Empty64u8();
            let hu = AppendText(nativeSlice(hdr_buf), s32(0), WeekdayShortName(c.weekday));
            hu = AppendText(nativeSlice(hdr_buf), hu, ", ");
            hu = AppendNumber(nativeSlice(hdr_buf), hu, s64(c.day));
            hu = AppendText(nativeSlice(hdr_buf), hu, " ");
            hu = AppendText(nativeSlice(hdr_buf), hu, MonthShortName(c.month));
            if (is_today) {
                hu = AppendText(nativeSlice(hdr_buf), hu, " (Today)");
            }
            if (Action(s32(700) + s32(d), TextView(nativeSlice(hdr_buf, 0n, hu)), {x: scroll.content.x, y: cur_y, width: cw - float32(66.0), height: float32(28.0)}, is_sel)) {
                State.selected_year = c.year;
                State.selected_month = c.month;
                State.selected_day = c.day;
                State.display_year = c.year;
                State.display_month = c.month;
            }
            if (Action(s32(710) + s32(d), "+ Add", {x: scroll.content.x + cw - float32(60.0), y: cur_y, width: float32(60.0), height: float32(28.0)}, false)) {
                State.OpenNewEvent(c.year, c.month, c.day);
            }
            cur_y += float32(34.0);
            let found = EventsOnDate(nativeRef(State.store), c.year, c.month, c.day, nativeSlice(day_events));
            if (found === s32(0)) {
                DrawText(u64((s32(720) + d)), "No events", {x: scroll.content.x + float32(10.0), y: cur_y, width: cw - float32(20.0), height: float32(20.0)}, s32(12), TextAlign.TextAlignStart);
                cur_y += float32(26.0);
            }
            else {
                for (let k = s32(0); k <= found - s32(1); k += s32(1)) {
                    if (DrawEventRow(row_counter, day_events[k], {x: scroll.content.x, y: cur_y, width: cw, height: float32(50.0)}, false, c.year, c.month, c.day)) {
                        State.OpenEditEvent(day_events[k]);
                    }
                    row_counter += s32(1);
                    cur_y += float32(54.0);
                }
            }
            cur_y += float32(6.0);
        }
    }}/>;
    if (!scroll.opened) { State.week_scroll_y = scroll.scroll_offset; }
}

export function DrawAgendaView(area: Rectangle): void {
    let top_y = area.y;
    if (DrawField(s32(10), "Search events...", nativeSlice(State.search_buf), nativeRef(State.search_state), {x: area.x, y: top_y, width: area.width - float32(76.0), height: float32(36.0)})) {
        State.agenda_scroll_y = s32(0);
    }
    if (Action(s32(170), "+ New", {x: area.x + area.width - float32(70.0), y: top_y, width: float32(70.0), height: float32(36.0)}, true)) {
        State.OpenNewEvent(State.selected_year, State.selected_month, State.selected_day);
    }
    let today = State.TodayCivil();
    let items = State.Empty128AgendaItem();
    let query = TextUntilNul(nativeSlice(State.search_buf));
    let count = CollectAgenda(nativeRef(State.store), DaysFromCivil(today.year, today.month, today.day), s32(60), query, nativeSlice(items));
    let list_y = top_y + float32(44.0);
    let list_h = area.y + area.height - list_y;
    if (list_h < float32(60.0)) {
        list_h = float32(60.0);
    }
    if (count === s32(0)) {
        DrawText(u64(171), (query.count > s32(0) ? "No matching events found." : "No upcoming events in the next 60 days."), {x: area.x + float32(4.0), y: list_y + float32(10.0), width: area.width - float32(8.0), height: float32(24.0)}, s32(14), TextAlign.TextAlignStart);
        return;
    }
    let row_h: float32 = float32(54.0);
    let content_h = s32((float32(count) * row_h)) + s32(8);
    if (content_h < s32(list_h)) {
        content_h = s32(list_h);
    }
    let list_bounds: Rectangle = {x: area.x, y: list_y, width: area.width, height: list_h};
    const scroll = <Scroll session={State.session} props={{key: u64(175), bounds: list_bounds, scroll_offset: State.agenda_scroll_y, content_height: content_h, scale: float32(1.0)}} children={(scroll: NativeScroll.ScrollResult): void => {
        State.agenda_scroll_y = scroll.scroll_offset;
        for (let i = s32(0); i <= count - s32(1); i += s32(1)) {
            let y = scroll.content.y + float32(i) * row_h;
            let it = items[i];
            if (DrawEventRow(s32(400) + s32(i), it.event_index, {x: scroll.content.x, y: y, width: scroll.content.width - float32(10.0), height: row_h - float32(4.0)}, true, it.year, it.month, it.day)) {
                State.OpenEditEvent(it.event_index);
            }
        }
    }}/>;
    if (!scroll.opened) { State.agenda_scroll_y = scroll.scroll_offset; }
}

export function DrawEditor(area: Rectangle): void {
    DrawText(u64(800), (State.edit_index >= s32(0) ? "Edit Event" : "New Event"), {x: area.x, y: area.y, width: area.width, height: float32(26.0)}, s32(18), TextAlign.TextAlignStart);
    let body_y = area.y + float32(32.0);
    let body_h = area.height - float32(84.0);
    if (body_h < float32(120.0)) {
        body_h = float32(120.0);
    }
    let list_bounds: Rectangle = {x: area.x, y: body_y, width: area.width, height: body_h};
    let content_h: s32 = s32(430);
    if (content_h < s32(body_h)) {
        content_h = s32(body_h);
    }
    const scroll = <Scroll session={State.session} props={{key: u64(805), bounds: list_bounds, scroll_offset: State.editor_scroll_y, content_height: content_h, scale: float32(1.0)}} children={(scroll: NativeScroll.ScrollResult): void => {
        State.editor_scroll_y = scroll.scroll_offset;
        let y = scroll.content.y;
        let x = scroll.content.x;
        let w = scroll.content.width - float32(10.0);
        DrawField(s32(1), "Title", nativeSlice(State.edit_title), nativeRef(State.edit_fields[s32(0)]), {x: x, y: y, width: w, height: float32(38.0)});
        y += float32(46.0);
        DrawField(s32(2), "Date (YYYY-MM-DD)", nativeSlice(State.edit_date), nativeRef(State.edit_fields[s32(1)]), {x: x, y: y, width: w - float32(92.0), height: float32(38.0)});
        if (Action(s32(810), "-1d", {x: x + w - float32(88.0), y: y, width: float32(42.0), height: float32(38.0)}, false)) {
            State.StepEditorDate(-s32(1));
        }
        if (Action(s32(811), "+1d", {x: x + w - float32(42.0), y: y, width: float32(42.0), height: float32(38.0)}, false)) {
            State.StepEditorDate(s32(1));
        }
        y += float32(46.0);
        let cb_props: NativeCheckbox.Props = {key: u64(812), id: s32(812), label: "All-day event", bounds: {x: x, y: y, width: w, height: float32(30.0)}, checked: State.edit_all_day};
        State.edit_all_day = <Checkbox session={State.session} props={cb_props}/>.checked;
        y += float32(36.0);
        if (!State.edit_all_day) {
            let half = (w - float32(8.0)) * float32(0.5);
            DrawField(s32(3), "Start (HH:MM)", nativeSlice(State.edit_start), nativeRef(State.edit_fields[s32(2)]), {x: x, y: y, width: half, height: float32(38.0)});
            DrawField(s32(4), "End (HH:MM)", nativeSlice(State.edit_end), nativeRef(State.edit_fields[s32(3)]), {x: x + half + float32(8.0), y: y, width: half, height: float32(38.0)});
            y += float32(46.0);
        }
        DrawText(u64(813), "Repeat", {x: x, y: y, width: w, height: float32(18.0)}, s32(13), TextAlign.TextAlignStart);
        y += float32(22.0);
        let rep_w = (w - float32(16.0)) / float32(5.0);
        for (let r = s32(0); r <= s32(4); r += s32(1)) {
            if (Action(s32(820) + s32(r), RecurrenceLabel(s32(r)), {x: x + float32(r) * (rep_w + float32(4.0)), y: y, width: rep_w, height: float32(30.0)}, State.edit_recurrence === s32(r))) {
                State.edit_recurrence = s32(r);
            }
        }
        y += float32(38.0);
        DrawText(u64(814), "Color", {x: x, y: y, width: w, height: float32(18.0)}, s32(13), TextAlign.TextAlignStart);
        y += float32(22.0);
        let sw_w = (w - float32(20.0)) / float32(COLOR_COUNT);
        for (let c = s32(0); c <= COLOR_COUNT - s32(1); c += s32(1)) {
            let sx = x + float32(c) * (sw_w + float32(4.0));
            if (Action(s32(830) + s32(c), State.SwatchName(s32(c)), {x: sx, y: y, width: sw_w, height: float32(28.0)}, State.edit_color === s32(c))) {
                State.edit_color = s32(c);
            }
            <Box session={State.session} props={{key: u64((s32(840) + c)), bounds: {x: sx + float32(4.0), y: y + float32(29.0), width: sw_w - float32(8.0), height: float32(4.0)}, fill: State.SwatchColor(s32(c)), radius: float32(2.0)}}/>;
        }
        y += float32(42.0);
        DrawField(s32(5), "Location (optional)", nativeSlice(State.edit_location), nativeRef(State.edit_fields[s32(4)]), {x: x, y: y, width: w, height: float32(38.0)});
        y += float32(46.0);
        DrawField(s32(6), "Notes (optional)", nativeSlice(State.edit_notes), nativeRef(State.edit_fields[s32(5)]), {x: x, y: y, width: w, height: float32(38.0)});
        y += float32(46.0);
        let err = TextUntilNul(nativeSlice(State.edit_error));
        if (err.count > s32(0)) {
            DrawText(u64(850), err, {x: x, y: y, width: w, height: float32(22.0)}, s32(13), TextAlign.TextAlignStart);
        }
    }}/>;
    if (!scroll.opened) { State.editor_scroll_y = scroll.scroll_offset; }
    let btn_y = area.y + area.height - float32(42.0);
    if (Action(s32(860), "Save", {x: area.x, y: btn_y, width: float32(96.0), height: float32(38.0)}, true)) {
        State.CommitEditor();
    }
    if (Action(s32(861), "Cancel", {x: area.x + float32(104.0), y: btn_y, width: float32(96.0), height: float32(38.0)}, false)) {
        State.editing = false;
        State.focused_field = s32(0);
    }
    if (State.edit_index >= s32(0)) {
        if (DangerAction(s32(862), "Delete", {x: area.x + area.width - float32(96.0), y: btn_y, width: float32(96.0), height: float32(38.0)})) {
            DeleteEvent(nativeRef(State.store), State.edit_index);
            State.editing = false;
            State.focused_field = s32(0);
            State.dirty = true;
            State.SaveCalendar();
        }
    }
}

export function Draw(): void {
    State.session = AppSession();
    let bounds = AppBounds();
    let pad: float32 = float32(12.0);
    let area: Rectangle = {x: bounds.x + pad, y: bounds.y + float32(8.0), width: bounds.width - pad * float32(2.0), height: bounds.height - float32(16.0)};
    if (State.editing) {
        DrawEditor(area);
        AppKeyboard(State.focused_field !== s32(0));
        return;
    }
    let tab_w = (area.width - float32(12.0)) / float32(3.0);
    if (Action(s32(10), "Month", {x: area.x, y: area.y, width: tab_w, height: float32(34.0)}, State.view_mode === VIEW_MONTH)) {
        State.view_mode = VIEW_MONTH;
        State.focused_field = s32(0);
        State.dirty = true;
    }
    if (Action(s32(11), "Week", {x: area.x + tab_w + float32(6.0), y: area.y, width: tab_w, height: float32(34.0)}, State.view_mode === VIEW_WEEK)) {
        State.view_mode = VIEW_WEEK;
        State.focused_field = s32(0);
        State.dirty = true;
    }
    if (Action(s32(12), "Agenda", {x: area.x + (tab_w + float32(6.0)) * float32(2.0), y: area.y, width: tab_w, height: float32(34.0)}, State.view_mode === VIEW_AGENDA)) {
        State.view_mode = VIEW_AGENDA;
        State.dirty = true;
    }
    let body: Rectangle = {x: area.x, y: area.y + float32(42.0), width: area.width, height: area.height - float32(42.0)};
    if (State.view_mode === VIEW_MONTH) {
        DrawMonthView(body);
    }
    else if (State.view_mode === VIEW_WEEK) {
        DrawWeekView(body);
    }
    else {
        DrawAgendaView(body);
    }
    AppKeyboard(State.focused_field !== s32(0));
}
