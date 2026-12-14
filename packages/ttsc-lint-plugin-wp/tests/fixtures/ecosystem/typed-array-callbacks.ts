export function titles(cards: { title: string; visible: boolean }[]) {
  return cards.map((card) => {
    if (card.visible) {
      return card.title;
    }
  });
}
