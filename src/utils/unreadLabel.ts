/** Accessible name for a link: the name, plus the unread count when it is above zero. */
export function unreadLabel(name: string, count: number | undefined): string {
  return count && count > 0 ? `${name}, ${count} unread` : name;
}
