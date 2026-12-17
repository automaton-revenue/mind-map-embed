const NS = "http://www.w3.org/2000/svg";

export interface Picture {
	source: string;
	width: number;
	height: number;
}

export function svgEl<K extends keyof SVGElementTagNameMap>(parent: Element, tag: K, attrs: Record<string, string | number>): SVGElementTagNameMap[K] {
	const el = parent.ownerDocument.createElementNS(NS, tag);
	for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
	parent.appendChild(el);
	return el;
}

/** Copies the drawing with its colours written into it, because the file has no style sheet of its own. */
export function toSvgFile(svg: SVGSVGElement, scene: SVGGElement, mapWidth: number, mapHeight: number, margin: number): Picture {
	const width = Math.ceil(mapWidth + 2 * margin);
	const height = Math.ceil(mapHeight + 2 * margin);
	const out = svg.ownerDocument.createElementNS(NS, "svg");
	out.setAttribute("width", String(width));
	out.setAttribute("height", String(height));
	out.setAttribute("viewBox", `${-margin} ${-margin} ${width} ${height}`);
	const paper = getComputedStyle(svg).getPropertyValue("--background-primary").trim() || "#ffffff";
	svgEl(out, "rect", { x: -margin, y: -margin, width, height, fill: paper });
	const copy = (from: Element, to: Element): void => {
		for (const child of Array.from(from.children)) {
			// The minus signs are buttons. The numbers stay: they say how much is folded away.
			if (child.classList.contains("mind-map-embed-knob") && !child.classList.contains("is-folded")) continue;
			if (child.classList.contains("mind-map-embed-touch")) continue;
			const c = child.cloneNode(false) as Element;
			for (const name of ["class", "role", "data-label", "aria-level", "aria-expanded", "aria-hidden"]) c.removeAttribute(name);
			const style = getComputedStyle(child);
			if (child.tagName === "text") {
				c.setAttribute("fill", style.fill);
				c.setAttribute("font-family", style.fontFamily);
				c.setAttribute("font-weight", style.fontWeight);
			} else if (child.tagName !== "g" && child.tagName !== "tspan") {
				c.setAttribute("fill", style.fill);
				c.setAttribute("stroke", style.stroke);
				c.setAttribute("stroke-width", style.strokeWidth);
			}
			if (child.children.length === 0) c.textContent = child.textContent;
			to.appendChild(c);
			copy(child, c);
		}
	};
	copy(scene, out);
	return { source: new XMLSerializer().serializeToString(out), width, height };
}

export async function toPng(picture: Picture): Promise<ArrayBuffer | null> {
	// Twice the size for sharp text, but never larger than what browsers and phones can draw.
	const scale = Math.min(2, 8192 / Math.max(picture.width, picture.height), Math.sqrt(16_000_000 / (picture.width * picture.height)));
	const url = URL.createObjectURL(new Blob([picture.source], { type: "image/svg+xml" }));
	try {
		const image = new Image();
		image.src = url;
		await image.decode();
		const canvas = activeDocument.createElement("canvas");
		canvas.width = Math.ceil(picture.width * scale);
		canvas.height = Math.ceil(picture.height * scale);
		canvas.getContext("2d")?.drawImage(image, 0, 0, canvas.width, canvas.height);
		const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/png"));
		return blob ? await blob.arrayBuffer() : null;
	} finally {
		URL.revokeObjectURL(url);
	}
}
