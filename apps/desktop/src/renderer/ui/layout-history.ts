/**
 * Undo for pecha layout changes (drags on the leaves, the Layout Settings
 * fields, the ribbon), interleaved with the editor's text undo in the order
 * the changes were made.
 *
 * Each layout change remembers the editor's undo depth at that moment. Undo
 * steps back through text first while there is text typed after the last
 * layout change, then the layout change; redo goes the same way forward.
 */
import type { PechaLayout } from "@choekay/format";

type Layout = PechaLayout | undefined;
interface Entry { before: Layout; after: Layout; depth: number; at: number }

/** Changes this close together (typing a number into a field) are one undo step. */
const MERGE_MS = 800;

export class LayoutHistory {
  private past: Entry[] = [];
  private future: Entry[] = [];
  private mergeable = false;

  record(before: Layout, after: Layout, depth: number, now = Date.now()) {
    const top = this.past[this.past.length - 1];
    if (this.mergeable && top && top.depth === depth && now - top.at < MERGE_MS) {
      top.after = after;
      top.at = now;
    } else {
      this.past.push({ before, after, depth, at: now });
      if (this.past.length > 100) this.past.shift();
    }
    this.mergeable = true;
    this.future = [];
  }

  /** The layout to restore, or null when the step belongs to the text. */
  undo(depth: number): { layout: Layout } | null {
    const top = this.past[this.past.length - 1];
    if (!top || depth > top.depth) return null;
    this.past.pop();
    this.future.push(top);
    this.mergeable = false;
    return { layout: top.before };
  }

  redo(depth: number): { layout: Layout } | null {
    const top = this.future[this.future.length - 1];
    if (!top || depth !== top.depth) return null;
    this.future.pop();
    this.past.push(top);
    this.mergeable = false;
    return { layout: top.after };
  }

  /** New text was typed: layout changes that were undone can no longer be redone. */
  textEdited() {
    this.future = [];
    this.mergeable = false;
  }

  clear() {
    this.past = [];
    this.future = [];
    this.mergeable = false;
  }
}
