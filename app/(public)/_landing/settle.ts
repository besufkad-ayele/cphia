/* The scroll scenes (how it works, the phone, the map) play once per page load.
 * When one has scrolled fully above the screen, `settle` swaps it for its short,
 * still version, and the scroll position moves by however much the page got
 * shorter, so the reader sees nothing jump and scrolling back up is quick.
 * `settle` must change the DOM synchronously (a class, or React's flushSync). */

export function settleAfterPass(el: HTMLElement, settle: () => void) {
  let done = false;
  const check = () => {
    if (done || el.getBoundingClientRect().bottom > 0) return;
    done = true;
    window.removeEventListener('scroll', check);
    const y = window.scrollY;
    const before = el.offsetHeight;
    settle();
    const shrink = before - el.offsetHeight;
    /* set the position outright: Chrome's scroll anchoring may have made up part of
       the difference already (it did, wrongly, for the map), and Safari has none */
    if (shrink > 0) window.scrollTo(0, y - shrink);
  };
  window.addEventListener('scroll', check, { passive: true });
  return () => window.removeEventListener('scroll', check);
}
