/** Scrolls `el` into view inside its nearest scrollable `.tab-body`/`.reader` only, never the whole drawer. */
export function scrollWithin(el: HTMLElement | null | undefined, selector = ".tab-body", align: "nearest" | "start" = "nearest") {
  if (!el) return;
  const box = el.closest<HTMLElement>(selector);
  if (!box) return;
  const top = el.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
  const bottom = top + el.offsetHeight;
  if (align === "start") return box.scrollTo({ top: top - 8, behavior: "smooth" });
  if (top < box.scrollTop) box.scrollTo({ top: top - 8, behavior: "smooth" });
  else if (bottom > box.scrollTop + box.clientHeight) box.scrollTo({ top: bottom - box.clientHeight + 8, behavior: "smooth" });
}
