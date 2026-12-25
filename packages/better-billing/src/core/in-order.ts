/** Une chose après l'autre : une transaction et un moteur d'envoi n'aiment pas les rafales. */
export const inOrder = async <Item>(
  items: Iterable<Item>,
  act: (item: Item) => Promise<unknown>,
): Promise<void> => {
  await [...items].reduce<Promise<unknown>>(async (done, item) => {
    await done
    return await act(item)
  }, Promise.resolve())
}
