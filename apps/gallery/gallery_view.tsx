import { Session } from "kryon/session";
import * as State from "gallery";
import * as Text from "kryon/text";
import * as Button from "kryon/button";
import * as Model from "gallery_model";
import * as Icon from "mingcute/mingcute_regular_photo_album";
import * as Folder from "mingcute/mingcute_regular_folder";
import * as Image from "kryon/image";
import * as Showing from "kryon/image_showing";
import * as Scroll from "kryon/scroll";
import { End } from "kryon/tree";
import { TextUntilNul } from "std/text_buffer";
import { CopyCString } from "std/c_string";
import { Rectangle } from "kryon/geometry";
import { AppKey } from "kryon/app_context";
import { ButtonEmphasis, ButtonTone } from "kryon/control_props";

export function Action(id: s32, label: string, bounds: Rectangle, disabled: boolean): boolean {
    return <RenderButton session={State.session} props={{key: u64((State.KEY_BASE + id)), id: State.KEY_BASE + id, bounds: bounds, label: label, disabled: disabled, tone: ButtonTone.ButtonToneNeutral, emphasis: ButtonEmphasis.ButtonEmphasisSoft, fit_content: true}}/> !== s32(0);
}

export function Label(key: u64, text: string, bounds: Rectangle): void {
    <RenderText session={State.session} props={{key: u64(State.KEY_BASE) + key, bounds: bounds, text: text, size: s32(16)}}/>;
}

export function Picture(index: s32, bounds: Rectangle, preview: boolean = false): boolean {
    let entry = &State.listing.entries[index];
    CopyCString(State.Indexed((preview ? "thumb:" : "asset:"), index), entry.path[:]);
    let props: Image.Props = {key: u64((State.KEY_BASE + s32(5000) + index)), bounds: bounds, asset_path: TextUntilNul(entry.path[:]), alt_text: TextUntilNul(entry.name[:]), fit: Image.ImageFit.ImageFitContain, smooth: true};
    if (props.asset_path === "") {
        Label(u64((s32(7000) + index)), "Image unavailable", bounds);
        return false;
    }
    let state = Showing.ImageShowingOf(State.session, props);
    if (state === Image.ImageShowing.ImageShowingUnavailable) {
        Label(u64((s32(7000) + index)), "Image unavailable", bounds);
        return false;
    }
    if (state === Image.ImageShowing.ImageShowingNone) {
        Label(u64((s32(7000) + index)), "Loading image...", bounds);
    }
    <RenderImage session={State.session} props={props}/>;
    return true;
}

export function AlbumCover(index: s32, bounds: Rectangle): void {
    let count = Model.Index(State.Indexed("album-count:", index));
    if (count <= s32(0)) {
        <RenderButton session={State.session} props={{key: u64((State.KEY_BASE + s32(9000) + index)), bounds: bounds, icon_shape: Folder.Shape, icon_only: true, disabled: true, tone: ButtonTone.ButtonToneNeutral, emphasis: ButtonEmphasis.ButtonEmphasisSoft}}/>;
        return;
    }
    if (count > Model.ALBUM_PREVIEWS) {
        count = s32(Model.ALBUM_PREVIEWS);
    }
    let gap: float32 = float32(4.0);
    let half = (bounds.width - gap) / float32(2.0);
    let half_height = (bounds.height - gap) / float32(2.0);
    for (let slot = s32(s32(0)); slot <= count - s32(1); slot += s32(1)) {
        let cell = bounds;
        if (count === s32(2)) {
            cell.x = cell.x + (float32(slot) * (half + gap));
            cell.width = half;
        }
        else if (count === s32(3)) {
            cell.width = half;
            if (slot > s32(0)) {
                cell.x = cell.x + (half + gap);
                cell.y = cell.y + (float32((slot - s32(1))) * (half_height + gap));
                cell.height = half_height;
            }
        }
        else if (count === s32(4)) {
            cell.x = cell.x + (float32((slot % s32(2))) * (half + gap));
            cell.y = cell.y + (float32((slot / s32(2))) * (half_height + gap));
            cell.width = half;
            cell.height = half_height;
        }
        let path = State.EmptyModelPATH_CAPACITYu8();
        CopyCString(State.Indexed("album-thumb:", index * s32(Model.ALBUM_PREVIEWS) + slot), path[:]);
        if (path[s32(0)] !== u8(s32(0))) {
            <RenderImage session={State.session} props={{key: u64((State.KEY_BASE + s32(10000) + index * s32(4) + slot)), bounds: cell, asset_path: TextUntilNul(path[:]), alt_text: TextUntilNul(State.listing.entries[index].name[:]), fit: Image.ImageFit.ImageFitCover, radius: float32(8.0), smooth: true}}/>;
        }
    }
    <RenderButton session={State.session} props={{key: u64((State.KEY_BASE + s32(14000) + index)), bounds: {x: bounds.x + bounds.width - float32(30.0), y: bounds.y + bounds.height - float32(30.0), width: float32(28.0), height: float32(28.0)}, icon_shape: Folder.Shape, icon_only: true, disabled: true, tone: ButtonTone.ButtonToneNeutral, emphasis: ButtonEmphasis.ButtonEmphasisSoft}}/>;
}

export function DrawViewer(area: Rectangle): void {
    let width = (area.width - float32(32.0)) / float32(3.0);
    if (Action(s32(30), "Albums", {x: area.x, y: area.y, width: width, height: float32(42.0)}, false)) {
        State.viewer.selected = -s32(1);
        return;
    }
    let previous = State.viewer;
    Model.Move(&previous, &State.listing, -s32(1));
    let next = State.viewer;
    Model.Move(&next, &State.listing, s32(1));
    if (Action(s32(31), "Previous", {x: area.x + width + float32(8.0), y: area.y, width: width, height: float32(42.0)}, previous.selected === State.viewer.selected)) {
        State.viewer = previous;
        State.zoom_x = s32(0);
        State.zoom_y = s32(0);
    }
    if (Action(s32(32), "Next", {x: area.x + (width + float32(8.0)) * float32(2.0), y: area.y, width: width, height: float32(42.0)}, next.selected === State.viewer.selected)) {
        State.viewer = next;
        State.zoom_x = s32(0);
        State.zoom_y = s32(0);
    }
    if (AppKey() === s32(263)) {
        Model.Move(&State.viewer, &State.listing, -s32(1));
        State.zoom_x = s32(0);
        State.zoom_y = s32(0);
    }
    if (AppKey() === s32(262)) {
        Model.Move(&State.viewer, &State.listing, s32(1));
        State.zoom_x = s32(0);
        State.zoom_y = s32(0);
    }
    if (AppKey() === s32(256)) {
        State.viewer.selected = -s32(1);
        return;
    }
    Label(u64(40), TextUntilNul(State.listing.entries[State.viewer.selected].name[:]), {x: area.x, y: area.y + float32(50.0), width: area.width, height: float32(28.0)});
    let viewport: Rectangle = {x: area.x, y: area.y + float32(84.0), width: area.width - float32(8.0), height: area.height - float32(194.0)};
    if (viewport.height < float32(40.0)) {
        viewport.height = float32(40.0);
    }
    let scale = float32(State.viewer.zoom);
    let horizontal = <RenderScroll session={State.session} props={{key: u64(State.KEY_BASE + s32(50)), bounds: viewport, horizontal: true, content_width: s32((viewport.width * scale)), scroll_offset: State.zoom_x, manual_scroll: true}}/>;
    State.zoom_x = horizontal.scroll_offset;
    let vertical = <RenderScroll session={State.session} props={{key: u64(State.KEY_BASE + s32(51)), bounds: viewport, content_height: s32((viewport.height * scale)), scroll_offset: State.zoom_y, manual_scroll: true}}/>;
    State.zoom_y = vertical.scroll_offset;
    let available = Picture(State.viewer.selected, {x: horizontal.content.x, y: vertical.content.y, width: viewport.width * scale, height: viewport.height * scale});
    if (vertical.opened) {
        End(State.session);
    }
    if (horizontal.opened) {
        End(State.session);
    }
    if (!available) {
        let problem = State.Empty256u8();
        CopyCString(State.Indexed("asset-error:", State.viewer.selected), problem[:]);
        if (problem[s32(0)] === u8(s32(0))) {
            CopyCString(Model.ImageError(Model.IMAGE_FORMAT_ERROR), problem[:]);
        }
        Label(u64(54), TextUntilNul(problem[:]), {x: viewport.x + float32(8.0), y: viewport.y + float32(36.0), width: viewport.width - float32(16.0), height: float32(80.0)});
        if (Action(s32(55), "Retry image", {x: viewport.x + float32(8.0), y: viewport.y + float32(122.0), width: float32(140.0), height: float32(40.0)}, false)) {
            State.Indexed("retry:", State.viewer.selected);
        }
    }
    let pan_width = (area.width - float32(24.0)) / float32(4.0);
    let pan_y = area.y + area.height - float32(94.0);
    let step_x = s32((viewport.width / float32(4.0)));
    let step_y = s32((viewport.height / float32(4.0)));
    let max_x = s32((viewport.width * float32((State.viewer.zoom - s32(1)))));
    let max_y = s32((viewport.height * float32((State.viewer.zoom - s32(1)))));
    if (Action(s32(60), "Pan left", {x: area.x, y: pan_y, width: pan_width, height: float32(38.0)}, !available || State.zoom_x <= s32(0))) {
        State.zoom_x = State.zoom_x - (step_x);
    }
    if (Action(s32(61), "Pan right", {x: area.x + pan_width + float32(8.0), y: pan_y, width: pan_width, height: float32(38.0)}, !available || State.zoom_x >= max_x)) {
        State.zoom_x = State.zoom_x + (step_x);
    }
    if (Action(s32(62), "Pan up", {x: area.x + (pan_width + float32(8.0)) * float32(2.0), y: pan_y, width: pan_width, height: float32(38.0)}, !available || State.zoom_y <= s32(0))) {
        State.zoom_y = State.zoom_y - (step_y);
    }
    if (Action(s32(63), "Pan down", {x: area.x + (pan_width + float32(8.0)) * float32(3.0), y: pan_y, width: pan_width, height: float32(38.0)}, !available || State.zoom_y >= max_y)) {
        State.zoom_y = State.zoom_y + (step_y);
    }
    if (State.zoom_x < s32(0)) {
        State.zoom_x = s32(0);
    }
    if (State.zoom_x > max_x) {
        State.zoom_x = max_x;
    }
    if (State.zoom_y < s32(0)) {
        State.zoom_y = s32(0);
    }
    if (State.zoom_y > max_y) {
        State.zoom_y = max_y;
    }
    let y = area.y + area.height - float32(48.0);
    if (Action(s32(33), "Zoom out", {x: area.x, y: y, width: width, height: float32(42.0)}, !available || State.viewer.zoom === s32(1))) {
        Model.Zoom(&State.viewer, -s32(1));
        State.zoom_x = s32((viewport.width * float32((State.viewer.zoom - s32(1))) * float32(0.5)));
        State.zoom_y = s32((viewport.height * float32((State.viewer.zoom - s32(1))) * float32(0.5)));
    }
    if (Action(s32(34), "Fit", {x: area.x + width + float32(8.0), y: y, width: width, height: float32(42.0)}, false)) {
        State.viewer.zoom = s32(1);
        State.zoom_x = s32(0);
        State.zoom_y = s32(0);
    }
    if (Action(s32(35), "Zoom in", {x: area.x + (width + float32(8.0)) * float32(2.0), y: y, width: width, height: float32(42.0)}, !available || State.viewer.zoom === s32(4))) {
        Model.Zoom(&State.viewer, s32(1));
        State.zoom_x = s32((viewport.width * float32((State.viewer.zoom - s32(1))) * float32(0.5)));
        State.zoom_y = s32((viewport.height * float32((State.viewer.zoom - s32(1))) * float32(0.5)));
    }
}

export function DrawGrid(area: Rectangle): void {
    let pending = TextUntilNul(State.status[:]) === "pending";
    if (Action(s32(10), "Choose folder", {x: area.x, y: area.y, width: float32(148.0), height: float32(44.0)}, pending)) {
        CopyCString(State.Call("choose"), State.status[:]);
        pending = TextUntilNul(State.status[:]) === "pending";
    }
    if (Action(s32(11), "Refresh", {x: area.x + float32(156.0), y: area.y, width: float32(92.0), height: float32(44.0)}, pending)) {
        State.Call("refresh");
        State.Reload();
    }
    if (State.can_up && Action(s32(12), "Up", {x: area.x + float32(256.0), y: area.y, width: float32(54.0), height: float32(44.0)}, pending)) {
        State.Call("up");
        State.Reload();
    }
    Label(u64(13), TextUntilNul(State.location[:]), {x: area.x, y: area.y + float32(52.0), width: area.width, height: float32(26.0)});
    let current = TextUntilNul(State.status[:]);
    let message = "Name order - folders first";
    if (current === "pending") {
        message = "Choose a local folder in the system window";
    }
    else
    if (current === "empty") {
        message = "Choose a folder to browse photos on this device";
    }
    else
    if (current === "cancelled") {
        message = "Selection cancelled - your folder is unchanged";
    }
    else
    if (current === "error") {
        message = "Cannot read this folder. Choose it again or refresh.";
    }
    else
    if (current === "save-error") {
        message = "Could not save this selection. Your previous folder is unchanged. Try again.";
    }
    else
    if (current === "chooser-missing") {
        message = "Folder chooser unavailable. Install Zenity, then choose the folder again.";
    }
    else
    if (current === "unavailable") {
        message = "Local folders are available in the Android and desktop apps";
    }
    else
    if (current === "limited") {
        message = "Showing first 512 items by name. Open a smaller folder.";
    }
    else
    if (State.listing.count === s32(0)) {
        message = "No supported photos or albums in this folder";
    }
    Label(u64(14), message, {x: area.x, y: area.y + float32(82.0), width: area.width, height: float32(46.0)});
    let columns = s32((area.width / float32(150.0)));
    if (columns < s32(2)) {
        columns = s32(2);
    }
    let tile = (area.width - float32((columns - s32(1))) * float32(8.0)) / float32(columns);
    let height = tile + float32(38.0);
    let rows = (State.listing.count + columns - s32(1)) / columns;
    let viewport: Rectangle = {x: area.x, y: area.y + float32(134.0), width: area.width, height: area.height - float32(134.0)};
    let grid = <RenderScroll session={State.session} props={{key: u64(State.KEY_BASE + s32(20)), bounds: viewport, content_height: s32((float32(rows) * (height + float32(8.0)))), scroll_offset: State.grid_offset}}/>;
    State.grid_offset = grid.scroll_offset;
    for (let index = s32(0); index <= State.listing.count - s32(1); index += s32(1)) {
        let x = grid.content.x + float32((index % columns)) * (tile + float32(8.0));
        let y = grid.content.y + float32((index / columns)) * (height + float32(8.0));
        if (y + height >= viewport.y && y < viewport.y + viewport.height) {
            let entry = &State.listing.entries[index];
            if (!entry.folder) {
                Picture(s32(index), {x: x + float32(4.0), y: y + float32(4.0), width: tile - float32(8.0), height: tile - float32(8.0)}, true);
            }
            else
            {
                AlbumCover(s32(index), {x: x + float32(4.0), y: y + float32(4.0), width: tile - float32(8.0), height: tile - float32(8.0)});
            }
            Label(u64((s32(6000) + index)), TextUntilNul(entry.name[:]), {x: x + float32(8.0), y: y + tile, width: tile - float32(16.0), height: float32(34.0)});
            if (<RenderButton session={State.session} props={{key: u64((State.KEY_BASE + s32(100) + index)), id: s32((State.KEY_BASE + s32(100) + index)), bounds: {x: x, y: y, width: tile, height: height}, label: TextUntilNul(entry.name[:]), invisible: true, disabled: pending}}/> !== s32(0)) {
                if (entry.folder) {
                    State.Indexed("enter:", s32(index));
                    State.loaded = false;
                    break;
                }
                else
                {
                    State.viewer = {selected: s32(index), zoom: s32(1)};
                    State.zoom_x = s32(0);
                    State.zoom_y = s32(0);
                }
            }
        }
    }
    if (grid.opened) {
        End(State.session);
    }
}

interface RenderTextProps { session: Session; props: Text.Props; }
function RenderText(widget: RenderTextProps): void { Text.Draw(widget.session, widget.props); }

interface RenderButtonProps { session: Session; props: Button.Props; }
function RenderButton(widget: RenderButtonProps): s32 { return Button.Draw(widget.session, widget.props); }

interface RenderImageProps { session: Session; props: Image.Props; }
function RenderImage(widget: RenderImageProps): void { Image.Draw(widget.session, widget.props); }

interface RenderScrollProps { session: Session; props: Scroll.Props; }
function RenderScroll(widget: RenderScrollProps): Scroll.ScrollResult { return Scroll.Draw(widget.session, widget.props); }
