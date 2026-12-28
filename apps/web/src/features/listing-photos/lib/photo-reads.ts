/**
 * Keeps a read of the photos from putting back what this tab has just changed. The screen
 * shows a change before the API has it, so a read answered in between is of the past: one
 * asked for while a write is under way waits for it, and one that a change overtook is
 * asked for again.
 */
export class PhotoReads {
  private changes = 0;
  private writing: Promise<unknown> = Promise.resolve();

  /** The photos on the screen are no longer what a read under way will answer. */
  changed(): void {
    this.changes += 1;
  }

  write<Result>(send: () => Promise<Result>): Promise<Result> {
    this.changed();

    const sent = send();

    this.writing = Promise.allSettled([this.writing, sent]);

    return sent;
  }

  async latest<Result>(read: () => Promise<Result>): Promise<Result> {
    for (;;) {
      // Before the wait: a write that begins during it is not among those waited for.
      const before = this.changes;

      await this.writing;

      const answer = await read();

      if (this.changes === before) return answer;
    }
  }
}
