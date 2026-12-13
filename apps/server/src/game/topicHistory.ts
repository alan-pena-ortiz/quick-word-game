/**
 * Remembers the last Basta topics each player has seen, across rooms and
 * matches, so a new room does not serve the topics they just played. Kept in
 * memory and bounded: at most `perPlayer` topics for each of the
 * `maxPlayers` most recently active players.
 */
export class TopicHistory {
  private readonly byPlayer = new Map<string, string[]>();

  constructor(
    private readonly perPlayer = 50,
    private readonly maxPlayers = 5000,
  ) {}

  /** Topics this player saw most recently (oldest first). */
  recent(playerId: string): readonly string[] {
    return this.byPlayer.get(playerId) ?? [];
  }

  record(playerId: string, topic: string): void {
    const list = (this.byPlayer.get(playerId) ?? []).filter((t) => t !== topic);
    list.push(topic);
    if (list.length > this.perPlayer) list.splice(0, list.length - this.perPlayer);
    // Re-insert to mark the player as most recently active.
    this.byPlayer.delete(playerId);
    this.byPlayer.set(playerId, list);
    while (this.byPlayer.size > this.maxPlayers) {
      const oldest = this.byPlayer.keys().next().value;
      if (oldest === undefined) break;
      this.byPlayer.delete(oldest);
    }
  }
}
