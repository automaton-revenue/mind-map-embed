import { setIcon } from "obsidian";
import { countNodes, type MapNode } from "./parse";
import { GAP_X, GAP_Y, layout, LINE, PAD_X, PAD_Y, type Box, type Layout } from "./layout";
import { svgEl, toSvgFile, type Picture } from "./picture";

const FONT_SIZE = 14;
export const MARGIN = 16;
/** Smaller than this a map is not shown by itself: text of 10 pixels and fold areas of 26 stay usable. */
const MIN_SCALE = 0.7;
/** A map opens with fewer levels when more boxes than this would be drawn. */
const MAX_FIRST = 400;
let names = 0;

export interface CanvasOptions {
	/** In a note: the wheel scrolls the note and the height follows the content. */
	embedded: boolean;
	maxLabelWidth: number;
	maxHeight: number;
	onOpen: (line: number, event: MouseEvent | KeyboardEvent) => void;
	onExport: (event: MouseEvent) => void;
}

/** Draws one tree, with folding, moving and zooming. */
export class MapCanvas {
	private readonly toolbar: HTMLElement;
	private readonly frame: HTMLElement;
	private readonly message: HTMLElement;
	private readonly svg: SVGSVGElement;
	private readonly scene: SVGGElement;
	private readonly observer: ResizeObserver;
	private readonly foldedByUser = new Map<string, boolean>();
	private readonly elements = new Map<string, SVGGElement>();
	private tree: MapNode | null = null;
	private current: Layout | null = null;
	private levels = 3;
	private view = { x: 0, y: 0, scale: 1 };
	private movedByUser = false;
	private selected = "";
	private size = { width: 0, height: 0 };

	constructor(host: HTMLElement, private readonly options: CanvasOptions) {
		host.addClass("mind-map-embed");
		host.toggleClass("is-embedded", options.embedded);
		this.toolbar = host.createDiv({ cls: "mind-map-embed-toolbar" });
		this.frame = host.createDiv({ cls: "mind-map-embed-frame" });
		this.message = host.createDiv({ cls: "mind-map-embed-message" });
		// On a phone a swipe opens the sidebar of the app, except on an element with this mark.
		this.frame.setAttribute("data-ignore-swipe", "true");
		// No aria-label inside the drawing: the app shows a tooltip for each one, and that code fails on SVG elements.
		const name = this.frame.createSpan({ text: "Mind map. Arrow keys move, space folds, enter opens the line in the note.", attr: { id: `mind-map-embed-name-${++names}`, hidden: "" } });
		this.svg = svgEl(this.frame, "svg", { tabindex: 0, role: "tree", "aria-labelledby": name.id });
		this.scene = svgEl(this.svg, "g", {});
		this.addButton("zoom-out", "Zoom out", () => this.zoom(1 / 1.25));
		this.addButton("zoom-in", "Zoom in", () => this.zoom(1.25));
		this.addButton("maximize", "Show the whole map", () => {
			this.movedByUser = false;
			this.fit();
		});
		this.addButton("chevrons-down-up", "Fold or unfold all", () => this.toggleAll());
		this.addButton("download", "Save as picture", (e) => options.onExport(e));
		this.listen();
		this.observer = new ResizeObserver(() => this.resized());
		this.observer.observe(this.frame);
	}

	addButton(icon: string, label: string, run: (event: MouseEvent) => void): HTMLElement {
		const b = this.toolbar.createEl("button", { cls: "clickable-icon", attr: { "aria-label": label, type: "button" } });
		setIcon(b, icon);
		b.addEventListener("click", (e) => {
			e.preventDefault();
			e.stopPropagation();
			run(e);
		});
		return b;
	}

	destroy(): void {
		this.observer.disconnect();
	}

	/** After a change of theme or font: the colours follow by themselves, but the texts have other widths. */
	redraw(): void {
		this.draw();
	}

	showMessage(text: string): void {
		this.tree = null;
		this.current = null;
		this.scene.replaceChildren();
		this.message.setText(text);
		this.frame.hide();
		this.toolbar.hide();
		this.message.show();
	}

	setTree(tree: MapNode, levels: number, isNewNote: boolean): void {
		this.tree = tree;
		if (isNewNote) {
			this.foldedByUser.clear();
			this.movedByUser = false;
			this.selected = "";
		}
		this.levels = levels;
		const atDepth: number[] = [];
		const count = (n: MapNode, d: number): void => {
			atDepth[d] = (atDepth[d] ?? 0) + 1;
			for (const c of n.children) count(c, d + 1);
		};
		count(tree, 0);
		let sum = 0;
		atDepth.forEach((n, d) => {
			sum += n;
			if (sum > MAX_FIRST && d > 1) this.levels = Math.min(this.levels, d - 1);
		});
		this.message.hide();
		this.frame.show();
		this.toolbar.show();
		this.draw();
	}

	/** The map as it is folded now, as a file that looks the same in any program. */
	toPicture(): Picture | null {
		if (!this.current) return null;
		const selected = this.selected;
		this.selected = "";
		this.markSelected();
		const picture = toSvgFile(this.svg, this.scene, this.current.width, this.current.height, MARGIN);
		this.selected = selected;
		this.markSelected();
		return picture;
	}

	private resized(): void {
		const width = this.frame.clientWidth;
		const height = this.frame.clientHeight;
		if (width === 0 || (width === this.size.width && height === this.size.height)) return;
		const first = this.size.width === 0;
		const sameWidth = width === this.size.width;
		this.size = { width, height };
		if (first) this.draw();
		else if (!this.movedByUser) this.fit(sameWidth);
	}

	private draw(): void {
		// Before the block is on the page there is no font to measure with. The observer calls again.
		if (!this.tree || this.frame.clientWidth === 0) return;
		this.size = { width: this.frame.clientWidth, height: this.frame.clientHeight };
		const pen = this.frame.ownerDocument.createElement("canvas").getContext("2d");
		const family = getComputedStyle(this.svg).fontFamily;
		const widths = new Map<string, number>();
		const measure = (text: string, bold: boolean): number => {
			const key = `${bold ? "b" : "n"}${text}`;
			let w = widths.get(key);
			if (w === undefined) {
				if (pen) pen.font = `${bold ? 600 : 400} ${FONT_SIZE}px ${family}`;
				w = pen ? pen.measureText(text).width : text.length * 8;
				widths.set(key, w);
			}
			return w;
		};
		this.current = layout(this.tree, (key, _node, depth) => depth > 0 && (this.foldedByUser.get(key) ?? depth >= this.levels), measure, this.options.maxLabelWidth);
		this.scene.replaceChildren();
		this.elements.clear();
		const links = svgEl(this.scene, "g", {});
		for (const box of this.current.boxes) this.drawBox(box, links);
		if (!this.elements.has(this.selected)) this.selected = "";
		this.markSelected();
		if (this.movedByUser) this.place();
		else this.fit();
	}

	private drawBox(box: Box, links: SVGGElement): void {
		const colour = box.depth === 0 ? "is-root" : `is-branch-${box.branch % 6}`;
		if (box.parent) {
			const x1 = box.parent.x + box.parent.width;
			const y1 = box.parent.y + box.parent.height / 2;
			const y2 = box.y + box.height / 2;
			const half = (x1 + box.x) / 2;
			svgEl(links, "path", { class: `mind-map-embed-link ${colour}`, d: `M${x1} ${y1}C${half} ${y1} ${half} ${y2} ${box.x} ${y2}` });
		}
		const g = svgEl(this.scene, "g", { class: `mind-map-embed-node ${colour}`, role: "treeitem", "data-label": box.lines.join(" "), "aria-level": box.depth + 1 });
		if (box.depth < 2) g.classList.add("is-bold");
		if (box.node.task !== undefined && box.node.task !== " ") g.classList.add("is-done");
		svgEl(g, "rect", { x: box.x, y: box.y, width: box.width, height: box.height, rx: 6 });
		const text = svgEl(g, "text", { "font-size": FONT_SIZE });
		box.lines.forEach((line, i) => {
			svgEl(text, "tspan", { x: box.x + PAD_X, y: box.y + PAD_Y + i * LINE + 15 }).textContent = line;
		});
		g.addEventListener("click", (e) => {
			this.select(box.key);
			this.options.onOpen(Math.max(0, box.node.line), e);
		});
		if (box.node.children.length > 0 && box.depth > 0) {
			g.setAttribute("aria-expanded", String(!box.folded));
			const label = box.folded ? String(Math.min(999, countNodes(box.node) - 1)) : "−";
			const r = box.folded ? 11 : 7;
			const cx = box.x + box.width + r + 1;
			const cy = box.y + box.height / 2;
			const knob = svgEl(g, "g", { class: `mind-map-embed-knob${box.folded ? " is-folded" : ""}`, "aria-hidden": "true" });
			// The circle is small for a finger. This area around it is not seen; the style sheet makes it narrower for a mouse.
			svgEl(knob, "rect", { class: "mind-map-embed-touch", x: box.x + box.width, y: box.y - GAP_Y / 2, width: GAP_X - 4, height: box.height + GAP_Y });
			svgEl(knob, "circle", { cx, cy, r });
			svgEl(knob, "text", { x: cx, y: cy + 3.5, "font-size": 10, "text-anchor": "middle" }).textContent = label;
			knob.addEventListener("click", (e) => {
				e.stopPropagation();
				this.toggle(box);
			});
		}
		this.elements.set(box.key, g);
	}

	private toggle(box: Box): void {
		if (box.node.children.length === 0 || box.depth === 0) return;
		this.foldedByUser.set(box.key, !box.folded);
		this.selected = box.key;
		// The box under the pointer stays where it is.
		this.movedByUser = true;
		this.draw();
		const after = this.current?.boxes.find((b) => b.key === box.key);
		if (after) {
			this.view.x += (box.x - after.x) * this.view.scale;
			this.view.y += (box.y - after.y) * this.view.scale;
			this.place();
		}
	}

	private toggleAll(): void {
		if (!this.current) return;
		const anyFolded = this.current.boxes.some((b) => b.folded);
		this.foldedByUser.clear();
		this.levels = anyFolded ? Number.POSITIVE_INFINITY : 1;
		this.movedByUser = false;
		this.draw();
	}

	private fit(keepHeight = false): void {
		const map = this.current;
		if (!map) return;
		const width = this.frame.clientWidth;
		const wide = map.width + 2 * MARGIN;
		const high = map.height + 2 * MARGIN;
		// Text stays readable: a map that would need less than MIN_SCALE starts at its root instead.
		const scaleX = Math.max(MIN_SCALE, Math.min(1, width / wide));
		if (this.options.embedded && !keepHeight) {
			this.frame.setCssProps({ "--mind-map-embed-height": `${Math.ceil(Math.min(this.options.maxHeight, Math.max(60, high * scaleX)))}px` });
		}
		const height = this.frame.clientHeight;
		const scale = Math.max(MIN_SCALE, Math.min(scaleX, height / high));
		const x = wide * scale <= width ? (width - map.width * scale) / 2 : MARGIN;
		const rootMiddle = (map.root.y + map.root.height / 2) * scale;
		const y = high * scale <= height + 1 ? (height - map.height * scale) / 2 : height / 2 - rootMiddle;
		this.view = { x, y, scale };
		this.size = { width, height };
		this.place();
	}

	private place(): void {
		this.scene.setAttribute("transform", `translate(${this.view.x} ${this.view.y}) scale(${this.view.scale})`);
	}

	private zoom(factor: number, cx = this.frame.clientWidth / 2, cy = this.frame.clientHeight / 2): void {
		const scale = Math.min(4, Math.max(0.1, this.view.scale * factor));
		const f = scale / this.view.scale;
		this.view = { scale, x: cx - (cx - this.view.x) * f, y: cy - (cy - this.view.y) * f };
		this.movedByUser = true;
		this.place();
	}

	private pan(dx: number, dy: number): void {
		this.view.x += dx;
		this.view.y += dy;
		this.movedByUser = true;
		this.place();
	}

	private listen(): void {
		const pointers = new Map<number, { x: number; y: number }>();
		let dragged = false;
		let start = { x: 0, y: 0 };
		const at = (e: MouseEvent): { x: number; y: number } => {
			const r = this.svg.getBoundingClientRect();
			return { x: e.clientX - r.left, y: e.clientY - r.top };
		};
		this.svg.addEventListener("pointerdown", (e) => {
			if (e.button !== 0) return;
			if (pointers.size === 0) {
				dragged = false;
				start = at(e);
			}
			pointers.set(e.pointerId, at(e));
		});
		this.svg.addEventListener("pointermove", (e) => {
			const old = pointers.get(e.pointerId);
			if (!old) return;
			const now = at(e);
			if (!dragged) {
				if (pointers.size === 1 && Math.hypot(now.x - start.x, now.y - start.y) < 5) return;
				dragged = true;
				// Only from here on, so that a plain click still reaches the box under the pointer.
				this.svg.setPointerCapture(e.pointerId);
				this.svg.classList.add("is-dragging");
			}
			const other = [...pointers].find(([id]) => id !== e.pointerId)?.[1];
			if (other) {
				const before = Math.hypot(old.x - other.x, old.y - other.y);
				const after = Math.hypot(now.x - other.x, now.y - other.y);
				if (before > 0) this.zoom(after / before, (now.x + other.x) / 2, (now.y + other.y) / 2);
			} else this.pan(now.x - old.x, now.y - old.y);
			pointers.set(e.pointerId, now);
		});
		const end = (e: PointerEvent): void => {
			pointers.delete(e.pointerId);
			if (pointers.size === 0) this.svg.classList.remove("is-dragging");
		};
		this.svg.addEventListener("pointerup", end);
		this.svg.addEventListener("pointercancel", end);
		this.svg.addEventListener("pointerleave", (e) => {
			if (!dragged) end(e);
		});
		this.svg.addEventListener("click", (e) => {
			if (dragged) e.stopPropagation();
			dragged = false;
		}, true);
		this.svg.addEventListener("wheel", (e) => {
			const zooming = e.ctrlKey || e.metaKey;
			if (this.options.embedded && !zooming) return;
			e.preventDefault();
			const unit = e.deltaMode === 1 ? 20 : 1;
			if (zooming) {
				const p = at(e);
				this.zoom(Math.exp(-Math.max(-60, Math.min(60, e.deltaY * unit)) / 200), p.x, p.y);
			} else if (e.shiftKey && e.deltaX === 0) this.pan(-e.deltaY * unit, 0);
			else this.pan(-e.deltaX * unit, -e.deltaY * unit);
		}, { passive: false });
		this.svg.addEventListener("keydown", (e) => this.key(e));
	}

	private key(e: KeyboardEvent): void {
		const map = this.current;
		if (!map || e.altKey) return;
		const box = map.boxes.find((b) => b.key === this.selected);
		const go = (b: Box | null | undefined): void => {
			if (b) this.select(b.key, true);
		};
		if (!box) {
			if (!e.key.startsWith("Arrow")) return;
			go(map.root);
		} else if (e.key === "ArrowRight") {
			if (box.folded) this.toggle(box);
			else go(box.children[Math.floor((box.children.length - 1) / 2)]);
		} else if (e.key === "ArrowLeft") go(box.parent);
		else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
			const level = map.boxes.filter((b) => b.depth === box.depth);
			go(level[level.indexOf(box) + (e.key === "ArrowUp" ? -1 : 1)]);
		} else if (e.key === " ") this.toggle(box);
		else if (e.key === "Enter") this.options.onOpen(Math.max(0, box.node.line), e);
		else return;
		e.preventDefault();
		e.stopPropagation();
	}

	private select(key: string, reveal = false): void {
		this.selected = key;
		this.markSelected();
		const box = this.current?.boxes.find((b) => b.key === key);
		if (!reveal || !box) return;
		const { scale, x, y } = this.view;
		const shift = (low: number, long: number, room: number): number => {
			if (low < MARGIN) return MARGIN - low;
			return low + long > room - MARGIN ? Math.max(MARGIN - low, room - MARGIN - low - long) : 0;
		};
		const dx = shift(box.x * scale + x, box.width * scale, this.frame.clientWidth);
		const dy = shift(box.y * scale + y, box.height * scale, this.frame.clientHeight);
		if (dx || dy) this.pan(dx, dy);
	}

	private markSelected(): void {
		for (const [key, el] of this.elements) el.classList.toggle("is-selected", key === this.selected);
	}
}
