/**
 * Promise-ების შეზღუდული პარალელიზმი: ერთდროულად მაქსიმუმ `limit` ამოცანა.
 * შედეგი შესავლის რიგითაა. პირველივე შეცდომა მთელ გამოძახებას აგდებს.
 */
export async function mapLimit<T, R>(items: readonly T[], limit: number, fn: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const width = Math.max(1, Math.min(limit, items.length));
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i], i);
    }
  };
  await Promise.all(Array.from({ length: width }, worker));
  return out;
}
